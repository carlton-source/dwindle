// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {StdInvariant} from "forge-std/StdInvariant.sol";
import {DwindleBase} from "./DwindleBase.sol";
import {DwindleDesk} from "../src/DwindleDesk.sol";
import {IReactive} from "reactive-lib-omni/interfaces/IReactive.sol";

/// @dev Drives random bids on both chains, random log delivery order, duplicate deliveries, delayed callbacks and
/// reclaims. The fuzzer calls only the functions below.
contract Handler is DwindleBase {
    uint256 public saleId;
    uint256 public constant SUPPLY = 7;
    uint256[] public baseBids;
    uint256[] public uniBids;
    uint256 public pendingCallbackCount;

    constructor() {
        vm.deal(address(this), 100 ether); // desks are deployed with a fee reserve
        setUp();
        saleId = _openSale(deskBase, SUPPLY);
    }

    function bid(bool onBase, uint8 actor, uint8 overpay) external {
        DwindleDesk desk = onBase ? deskBase : deskUni;
        DwindleDesk.Sale memory s = desk.sale(saleId);
        if (s.state != DwindleDesk.SaleState.Active) return;
        address bidder = address(uint160(0xA000 + (actor % 8)));
        uint256 price = desk.priceNow(saleId);
        vm.deal(bidder, price + overpay);
        vm.prank(bidder);
        uint256 id = desk.bid{value: price + overpay}(saleId);
        (onBase ? baseBids : uniBids).push(id);
        _capture();
    }

    function relay(uint256 pick) external {
        if (pendingLogs.length == 0) return;
        _relay(pick % pendingLogs.length);
    }

    function relayDuplicate(uint256 pick) external {
        if (pendingLogs.length == 0) return;
        IReactive.LogRecord memory r = pendingLogs[pick % pendingLogs.length];
        vm.prank(SYSTEM_ADDR);
        book.react(r); // delivered once now, and again later from pendingLogs
    }

    /// A Cron1 tick on Lasna (also advances the block, ending the fast-path window).
    function tick() external {
        _tick();
    }

    /// Delivers the oldest outstanding callbacks; skipping calls models a slow relayer.
    function deliver(uint8 count) external {
        uint256 n = sys.callbackCount();
        for (uint256 i = 0; i < count % 4 && deliveredUpTo < n; i++) {
            _deliver(deliveredUpTo++);
        }
    }

    function warpAndReclaim(bool onBase, uint256 pick) external {
        uint256[] storage ids = onBase ? baseBids : uniBids;
        if (ids.length == 0) return;
        DwindleDesk desk = onBase ? deskBase : deskUni;
        uint256 id = ids[pick % ids.length];
        (address bidder,,, uint256 placedAt, DwindleDesk.BidState st) = desk.bids(id);
        if (st != DwindleDesk.BidState.Open) return;
        vm.warp(placedAt + 10 minutes);
        vm.prank(bidder);
        desk.reclaim(id);
    }

    // ------------------------------------------------------------ views for the invariants

    function baseBidCount() external view returns (uint256) {
        return baseBids.length;
    }

    function uniBidCount() external view returns (uint256) {
        return uniBids.length;
    }

    function owner(bool onBase, uint256 tokenId) external view returns (address) {
        return _owner(onBase ? deskBase : deskUni, tokenId);
    }

    function desks() external view returns (DwindleDesk, DwindleDesk) {
        return (deskBase, deskUni);
    }

    function soldOnBook() external view returns (uint256 sold) {
        (, sold,,,) = book.books(saleId);
    }
}

contract DwindleInvariantTest is StdInvariant, DwindleBase {
    Handler h;

    function setUp() public override {
        h = new Handler();
        bytes4[] memory selectors = new bytes4[](6);
        selectors[0] = Handler.bid.selector;
        selectors[1] = Handler.relay.selector;
        selectors[2] = Handler.relayDuplicate.selector;
        selectors[3] = Handler.deliver.selector;
        selectors[4] = Handler.warpAndReclaim.selector;
        selectors[5] = Handler.tick.selector;
        targetSelector(FuzzSelector({addr: address(h), selectors: selectors}));
        targetContract(address(h));
    }

    /// Never one unit too many, on the book.
    function invariant_bookNeverSellsPastSupply() public view {
        assertLe(h.soldOnBook(), h.SUPPLY());
    }

    /// Never one unit too many, on the chains: no serial exists on both, and no serial past the supply exists.
    function invariant_eachSerialOnAtMostOneChain() public view {
        for (uint256 serial = 1; serial <= h.SUPPLY() + 2; serial++) {
            uint256 tokenId = 1_000_000 + serial;
            bool onBase = h.owner(true, tokenId) != address(0);
            bool onUni = h.owner(false, tokenId) != address(0);
            assertFalse(onBase && onUni, "serial minted on both chains");
            if (serial > h.SUPPLY()) assertFalse(onBase || onUni, "serial past supply");
        }
    }

    /// Minted lots equal filled bids, and never exceed what the book sold.
    function invariant_mintedMatchesFilled() public view {
        (DwindleDesk a, DwindleDesk b) = h.desks();
        uint256 filled = _count(a, h.baseBidCount(), DwindleDesk.BidState.Filled)
            + _count(b, h.uniBidCount(), DwindleDesk.BidState.Filled);
        uint256 minted;
        for (uint256 serial = 1; serial <= h.SUPPLY(); serial++) {
            if (h.owner(true, 1_000_000 + serial) != address(0)) minted++;
            if (h.owner(false, 1_000_000 + serial) != address(0)) minted++;
        }
        assertEq(minted, filled);
        assertLe(minted, h.soldOnBook());
    }

    /// Every wei in a vault is owed to someone: open bids, the seller's proceeds, or unclaimed refunds.
    function invariant_vaultsAreExactlySolvent() public view {
        (DwindleDesk a, DwindleDesk b) = h.desks();
        _checkVault(a, h.baseBidCount());
        _checkVault(b, h.uniBidCount());
    }

    function _checkVault(DwindleDesk d, uint256 n) internal view {
        uint256 owed = d.sale(h.saleId()).proceeds;
        for (uint256 id = 1; id <= n; id++) {
            (,, uint256 paid,, DwindleDesk.BidState st) = d.bids(id);
            if (st == DwindleDesk.BidState.Open) owed += paid;
        }
        for (uint256 actor = 0; actor < 8; actor++) {
            owed += d.claimable(address(uint160(0xA000 + actor)));
        }
        assertEq(address(d.VAULT()).balance, owed);
    }

    function _count(DwindleDesk d, uint256 n, DwindleDesk.BidState want) internal view returns (uint256 c) {
        for (uint256 id = 1; id <= n; id++) {
            (,,,, DwindleDesk.BidState st) = d.bids(id);
            if (st == want) c++;
        }
    }
}
