// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {AbstractCallback} from "reactive-lib-omni/base/AbstractCallback.sol";
import {IPayable} from "reactive-lib-omni/interfaces/IPayable.sol";
import {SaleParams, DwindlePrice} from "./DwindleTypes.sol";
import {DwindleVault} from "./DwindleVault.sol";

/// @notice Callbacks the book on Reactive Lasna sends to a desk. The first argument of each is a placeholder that
/// Reactive overwrites with the book's address; the desk authenticates on it.
interface IDwindleDesk {
    function activateSale(address book, uint256 saleId, uint64 saleNo) external;
    function registerSale(address book, uint256 saleId, uint64 saleNo, address seller, SaleParams calldata p) external;
    function closeSale(address book, uint256 saleId) external;
    function settle(address book, uint256 bidId, bool filled, uint256 serial) external;
    function settleBatch(address book, uint256[] calldata bidIds, bool[] calldata filled, uint256[] calldata serials)
        external;
}

/// @title DwindleDesk (one per L2)
/// @notice Takes bids for sales whose single count lives in DwindleBook on Reactive Lasna. The desk never decides
/// whether a bid gets a unit: it escrows the bid, and the book's callback either fills it (minting "Lot #serial" on
/// this chain) or refunds it here. A bidder can reclaim a bid that stays unsettled past the sale's `reclaimAfter`;
/// a fill that arrives later is voided, so every failure ends with fewer units sold, never more.
contract DwindleDesk is AbstractCallback, ERC721, ReentrancyGuardTransient, IDwindleDesk {
    using DwindlePrice for SaleParams;

    enum SaleState {
        None,
        Pending, // created here, waiting for the book to register it
        Active,
        Closed // sold out, per the book
    }

    enum BidState {
        None,
        Open,
        Filled,
        Refunded,
        Reclaimed
    }

    struct Sale {
        SaleParams p;
        address seller;
        uint64 saleNo;
        SaleState state;
        bool origin; // created on this desk
        uint256 proceeds; // wei owed to the seller from fills on this chain
    }

    struct Bid {
        address bidder;
        uint256 saleId;
        uint256 paid;
        uint256 placedAt;
        BidState state;
    }

    /// @notice tokenId = saleNo * LOT_ID_BASE + serial, so "Lot 37 of sale 1" is token 1000037.
    uint256 public constant LOT_ID_BASE = 1_000_000;
    /// @notice Gas forwarded on a refund push; a recipient that needs more claims instead.
    uint256 public constant REFUND_GAS = 30_000;

    DwindleVault public immutable VAULT;

    mapping(uint256 saleId => Sale) internal _sales;
    mapping(uint256 bidId => Bid) public bids;
    mapping(address account => uint256) public claimable;
    uint256 public saleNonce;
    uint256 public nextBidId;

    event SaleCreated(
        uint256 indexed saleId,
        address indexed seller,
        uint256 supply,
        uint256 startPrice,
        uint256 floorPrice,
        uint256 decayPerSecond,
        uint256 startTime,
        uint256 reclaimAfter
    );
    event SaleActivated(uint256 indexed saleId, uint64 saleNo, bool origin);
    event SaleClosed(uint256 indexed saleId);
    /// @notice `placedAt` is in the data because Reactive's LogRecord carries no timestamp.
    event BidPlaced(
        uint256 indexed bidId, uint256 indexed saleId, address indexed bidder, uint256 paid, uint256 placedAt
    );
    event Settled(
        uint256 indexed bidId,
        uint256 indexed saleId,
        address indexed bidder,
        bool filled,
        uint256 serial,
        uint256 tokenId
    );
    event SettleIgnored(uint256 indexed bidId, BidState state, bool filled, uint256 serial);
    /// @notice A fill for a bid its owner already reclaimed. The serial is counted on Lasna but never minted.
    event FillVoided(uint256 indexed bidId, uint256 indexed saleId, uint256 serial);
    /// @notice A fill whose serial is outside 1..supply or already minted here. The bid stays open and reclaimable.
    event SerialRejected(uint256 indexed bidId, uint256 indexed saleId, uint256 serial);
    event Reclaimed(uint256 indexed bidId, uint256 indexed saleId, address indexed bidder, uint256 amount);
    event RefundCredited(address indexed account, uint256 amount);
    event ProceedsWithdrawn(uint256 indexed saleId, address indexed to, uint256 amount);
    /// @notice One batched settlement callback carried `count` outcomes.
    event BatchSettled(uint256 count);

    error SaleNotActive(uint256 saleId);
    error SaleNotStarted(uint256 saleId, uint256 startTime);
    error BidTooLow(uint256 sent, uint256 price);
    error NotBidder();
    error NotSeller();
    error NotOpen(BidState state);
    error TooEarly(uint256 reclaimableAt);
    error NothingToClaim();
    error ZeroAddress();
    error BatchMismatch();

    /// @param callbackProxy_ Reactive callback proxy on this chain (docs/CONTEXT.md).
    /// @param book_ DwindleBook's address on Lasna, precomputed from the deployer's Lasna nonce.
    constructor(address callbackProxy_, address book_)
        payable
        AbstractCallback(IPayable(payable(callbackProxy_)), book_)
        ERC721("Dwindle Lot", "LOT")
    {
        if (callbackProxy_ == address(0) || book_ == address(0)) revert ZeroAddress();
        VAULT = new DwindleVault();
    }

    // ---------------------------------------------------------------- sales

    /// @notice Starts a two-chain sale. It stays pending here until the book registers it, which also opens it on
    /// the other chain with the same parameters.
    function createSale(SaleParams calldata p) external returns (uint256 saleId) {
        p.validate();
        saleId = uint256(keccak256(abi.encode(block.chainid, address(this), ++saleNonce)));
        Sale storage s = _sales[saleId];
        s.p = p;
        s.seller = msg.sender;
        s.state = SaleState.Pending;
        s.origin = true;
        emit SaleCreated(
            saleId, msg.sender, p.supply, p.startPrice, p.floorPrice, p.decayPerSecond, p.startTime, p.reclaimAfter
        );
    }

    function activateSale(address book, uint256 saleId, uint64 saleNo)
        external
        onlyServiceProvider
        onlyCallbackSender(book)
    {
        Sale storage s = _sales[saleId];
        if (s.state != SaleState.Pending) return; // redelivery or unknown: nothing to do
        s.state = SaleState.Active;
        s.saleNo = saleNo;
        emit SaleActivated(saleId, saleNo, true);
    }

    function registerSale(address book, uint256 saleId, uint64 saleNo, address seller, SaleParams calldata p)
        external
        onlyServiceProvider
        onlyCallbackSender(book)
    {
        Sale storage s = _sales[saleId];
        if (s.state != SaleState.None) return;
        s.p = p;
        s.seller = seller;
        s.saleNo = saleNo;
        s.state = SaleState.Active;
        emit SaleActivated(saleId, saleNo, false);
    }

    function closeSale(address book, uint256 saleId) external onlyServiceProvider onlyCallbackSender(book) {
        Sale storage s = _sales[saleId];
        if (s.state != SaleState.Active) return;
        s.state = SaleState.Closed;
        emit SaleClosed(saleId);
    }

    // ---------------------------------------------------------------- bids

    /// @notice Bids for one unit at the price of this second. Anything sent above that price comes straight back.
    function bid(uint256 saleId) external payable nonReentrant returns (uint256 bidId) {
        Sale storage s = _sales[saleId];
        if (s.state != SaleState.Active) revert SaleNotActive(saleId);
        if (block.timestamp < s.p.startTime) revert SaleNotStarted(saleId, s.p.startTime);
        uint256 price = s.p.priceAtTime(block.timestamp);
        if (msg.value < price) revert BidTooLow(msg.value, price);

        bidId = ++nextBidId;
        bids[bidId] =
            Bid({bidder: msg.sender, saleId: saleId, paid: price, placedAt: block.timestamp, state: BidState.Open});
        emit BidPlaced(bidId, saleId, msg.sender, price, block.timestamp);

        _deposit(msg.value);
        uint256 excess = msg.value - price;
        if (excess > 0) _payOut(msg.sender, excess);
    }

    /// @notice Settlement from the book: fill with `serial`, or refund.
    function settle(address book, uint256 bidId, bool filled, uint256 serial)
        external
        nonReentrant
        onlyServiceProvider
        onlyCallbackSender(book)
    {
        (address to, uint256 amount) = _settle(bidId, filled, serial);
        if (amount > 0) _payOut(to, amount);
    }

    /// @notice Settlement of several bids in one callback. The book batches a burst so that one relayer transaction
    /// carries many outcomes instead of one transaction per bid.
    function settleBatch(address book, uint256[] calldata bidIds, bool[] calldata filled, uint256[] calldata serials)
        external
        nonReentrant
        onlyServiceProvider
        onlyCallbackSender(book)
    {
        uint256 n = bidIds.length;
        if (n != filled.length || n != serials.length) revert BatchMismatch();
        // Effects for every outcome first (states, mints, events), then the refund pushes.
        address[] memory to = new address[](n);
        uint256[] memory amount = new uint256[](n);
        for (uint256 i = 0; i < n; ++i) {
            (to[i], amount[i]) = _settle(bidIds[i], filled[i], serials[i]);
        }
        emit BatchSettled(n);
        for (uint256 i = 0; i < n; ++i) {
            if (amount[i] > 0) _payOut(to[i], amount[i]);
        }
    }

    /// @notice Takes back a bid that is still unsettled after the sale's `reclaimAfter`.
    function reclaim(uint256 bidId) external nonReentrant {
        Bid storage b = bids[bidId];
        if (b.bidder != msg.sender) revert NotBidder();
        if (b.state != BidState.Open) revert NotOpen(b.state);
        uint256 reclaimableAt = b.placedAt + _sales[b.saleId].p.reclaimAfter;
        if (block.timestamp < reclaimableAt) revert TooEarly(reclaimableAt);
        b.state = BidState.Reclaimed;
        emit Reclaimed(bidId, b.saleId, msg.sender, b.paid);
        _payOut(msg.sender, b.paid);
    }

    /// @notice Withdraws refunds a recipient could not receive automatically.
    function claim() external nonReentrant {
        uint256 amount = claimable[msg.sender];
        if (amount == 0) revert NothingToClaim();
        claimable[msg.sender] = 0;
        if (!VAULT.release(msg.sender, amount, gasleft())) revert TransferFailed();
    }

    function withdrawProceeds(uint256 saleId, address to) external nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        Sale storage s = _sales[saleId];
        if (msg.sender != s.seller) revert NotSeller();
        uint256 amount = s.proceeds;
        s.proceeds = 0;
        emit ProceedsWithdrawn(saleId, to, amount);
        if (!VAULT.release(to, amount, gasleft())) revert TransferFailed();
    }

    /// @notice Pays outstanding callback fees from this contract's own balance (the fee reserve, never escrow).
    function coverDebt() external {
        _coverDebt();
    }

    // ---------------------------------------------------------------- views

    function sale(uint256 saleId) external view returns (Sale memory) {
        return _sales[saleId];
    }

    function priceNow(uint256 saleId) external view returns (uint256) {
        return _sales[saleId].p.priceAtTime(block.timestamp);
    }

    function priceAt(uint256 saleId, uint256 t) external view returns (uint256) {
        return _sales[saleId].p.priceAtTime(t);
    }

    // ---------------------------------------------------------------- internals

    /// @dev One outcome, effects only. A bid that is no longer open is never settled twice; a fill after a reclaim
    /// is voided. Returns the refund the caller must push (zero for a fill or an ignored outcome).
    function _settle(uint256 bidId, bool filled, uint256 serial) internal returns (address refundTo, uint256 refund) {
        Bid storage b = bids[bidId];
        if (b.state != BidState.Open) {
            if (b.state == BidState.Reclaimed && filled) emit FillVoided(bidId, b.saleId, serial);
            else emit SettleIgnored(bidId, b.state, filled, serial);
            return (address(0), 0);
        }
        Sale storage s = _sales[b.saleId];
        if (filled) {
            uint256 tokenId = uint256(s.saleNo) * LOT_ID_BASE + serial;
            if (serial == 0 || serial > s.p.supply || _ownerOf(tokenId) != address(0)) {
                emit SerialRejected(bidId, b.saleId, serial);
                return (address(0), 0);
            }
            b.state = BidState.Filled;
            s.proceeds += b.paid;
            emit Settled(bidId, b.saleId, b.bidder, true, serial, tokenId);
            // Deliberately not _safeMint: a receiver hook would let a contract bidder revert or burn gas inside
            // the settlement callback and leave its own bid stuck. Every lot goes to the address that paid for it.
            // forge-lint: disable-next-line(unsafe-oz-erc721-mint)
            _mint(b.bidder, tokenId);
        } else {
            b.state = BidState.Refunded;
            emit Settled(bidId, b.saleId, b.bidder, false, 0, 0);
            return (b.bidder, b.paid);
        }
    }

    function _deposit(uint256 amount) internal {
        (bool ok,) = address(VAULT).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    /// @dev Pushes from the vault with a gas cap; a recipient that refuses gets a claimable credit instead.
    function _payOut(address to, uint256 amount) internal {
        // settleBatch calls this in a loop bounded by the book's MAX_BATCH; the push is gas-capped and a refusal
        // becomes a claimable credit, so one recipient can't block the rest.
        // forge-lint: disable-next-line(calls-loop)
        if (!VAULT.release(to, amount, REFUND_GAS)) {
            claimable[to] += amount;
            // The failure is only known after the call. Reentry is closed: every state-changing entry point is
            // nonReentrant or callback-only, and the bid's state is final before the push.
            // forge-lint: disable-next-line(reentrancy-events)
            emit RefundCredited(to, amount);
        }
    }
}
