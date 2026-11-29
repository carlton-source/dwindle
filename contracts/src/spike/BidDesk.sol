// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AbstractCallback} from "reactive-lib-omni/base/AbstractCallback.sol";
import {IPayable} from "reactive-lib-omni/interfaces/IPayable.sol";

interface IBidDesk {
    function settle(address injectedSender, uint256 bidId, bool filled, uint256 soldAfter) external;
}

/// @title BidDesk (spike, one per L2)
/// @notice Escrows bids and settles them when SupplyBook on Reactive Lasna decides. A bid is either filled (its ETH
/// becomes proceeds) or refunded to the bidder. The desk never decides on its own: the global count lives on Lasna.
/// @dev Spike limitation: the callback proxy collects fees through `pay()` from this contract's whole balance, so the
/// owner must keep a fee reserve on top of escrow. `feeReserve()` shows it. The real build separates the two.
contract BidDesk is AbstractCallback, IBidDesk {
    enum State {
        None,
        Open,
        Filled,
        Refunded
    }

    struct Bid {
        address bidder;
        uint96 amount;
        uint64 placedAt;
        State state;
    }

    /// @notice `placedAt` is emitted because Reactive's LogRecord carries no timestamp.
    event BidPlaced(uint256 indexed bidId, address indexed bidder, uint256 amount, uint256 placedAt);
    event Settled(
        uint256 indexed bidId,
        address indexed bidder,
        bool filled,
        uint256 soldAfter,
        uint256 placedAt,
        uint256 settledAt
    );
    /// @notice A second settlement for the same bid is ignored, not reverted, so a redelivery costs no refund twice.
    event SettleIgnored(uint256 indexed bidId, State state);
    /// @notice A refund the bidder could not receive is kept for them to claim.
    event RefundCredited(uint256 indexed bidId, address indexed bidder, uint256 amount);

    error ZeroBid();
    error BidTooLarge();
    error NotOwner();
    error NothingToClaim();
    // TransferFailed() is inherited from AbstractPayer.

    address public immutable OWNER;

    mapping(uint256 => Bid) public bids;
    mapping(address => uint256) public claimable;
    uint256 public nextBidId;
    uint256 public escrowed;
    uint256 public proceeds;
    uint256 public filledCount;
    uint256 public refundedCount;

    /// @param callbackProxy_ Reactive callback proxy on this chain.
    /// @param supplyBook_ SupplyBook's address on Lasna, precomputed from the deployer's Lasna nonce.
    constructor(address callbackProxy_, address supplyBook_)
        payable
        AbstractCallback(IPayable(payable(callbackProxy_)), supplyBook_)
    {
        OWNER = msg.sender;
    }

    function bid() external payable returns (uint256 bidId) {
        if (msg.value == 0) revert ZeroBid();
        if (msg.value > type(uint96).max) revert BidTooLarge();
        bidId = ++nextBidId;
        bids[bidId] =
            Bid({bidder: msg.sender, amount: uint96(msg.value), placedAt: uint64(block.timestamp), state: State.Open});
        escrowed += msg.value;
        emit BidPlaced(bidId, msg.sender, msg.value, block.timestamp);
    }

    /// @notice Called only through the callback proxy, and only on behalf of SupplyBook.
    function settle(address injectedSender, uint256 bidId, bool filled, uint256 soldAfter)
        external
        onlyServiceProvider
        onlyCallbackSender(injectedSender)
    {
        Bid storage b = bids[bidId];
        if (b.state != State.Open) {
            emit SettleIgnored(bidId, b.state);
            return;
        }
        uint256 amount = b.amount;
        escrowed -= amount;
        if (filled) {
            b.state = State.Filled;
            proceeds += amount;
            ++filledCount;
        } else {
            b.state = State.Refunded;
            ++refundedCount;
            (bool ok,) = payable(b.bidder).call{value: amount, gas: 30_000}("");
            if (!ok) {
                claimable[b.bidder] += amount;
                emit RefundCredited(bidId, b.bidder, amount);
            }
        }
        emit Settled(bidId, b.bidder, filled, soldAfter, b.placedAt, block.timestamp);
    }

    function claim() external {
        uint256 amount = claimable[msg.sender];
        if (amount == 0) revert NothingToClaim();
        claimable[msg.sender] = 0;
        (bool ok,) = payable(msg.sender).call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    function withdrawProceeds(address payable to) external {
        if (msg.sender != OWNER) revert NotOwner();
        uint256 amount = proceeds;
        proceeds = 0;
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }

    /// @notice Balance available for callback fees: everything not owed to bidders or the seller.
    function feeReserve() external view returns (uint256) {
        uint256 owed = escrowed + proceeds;
        return address(this).balance > owed ? address(this).balance - owed : 0;
    }

    function coverDebt() external {
        _coverDebt();
    }
}
