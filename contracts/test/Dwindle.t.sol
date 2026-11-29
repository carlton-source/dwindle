// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {DwindleBase, RejectingBidder} from "./DwindleBase.sol";
import {DwindleDesk} from "../src/DwindleDesk.sol";
import {DwindleBook} from "../src/DwindleBook.sol";
import {DwindleVault} from "../src/DwindleVault.sol";
import {SaleParams, DwindlePrice} from "../src/DwindleTypes.sol";
import {AbstractPayer} from "reactive-lib-omni/base/AbstractPayer.sol";
import {AbstractCallback} from "reactive-lib-omni/base/AbstractCallback.sol";
import {IReactive} from "reactive-lib-omni/interfaces/IReactive.sol";

contract PriceHarness {
    function price(SaleParams memory p, uint256 t) external pure returns (uint256) {
        return DwindlePrice.priceAtTime(p, t);
    }

    function check(SaleParams memory p) external pure {
        DwindlePrice.validate(p);
    }
}

contract DwindleTest is DwindleBase {
    address alice = makeAddr("alice");
    address bob = makeAddr("bob");

    function setUp() public override {
        super.setUp();
        vm.deal(alice, 10 ether);
        vm.deal(bob, 10 ether);
    }

    // ------------------------------------------------------------ sale creation travels through Reactive

    function test_subscribesToSalesAndBidsOnBothDesks() public view {
        assertEq(sys.subCount(), 4);
    }

    function test_saleCreatedOnBaseOpensOnBothChainsWithSameParams() public {
        vm.prank(seller);
        uint256 saleId = deskBase.createSale(_params(10));
        assertEq(uint256(deskBase.sale(saleId).state), uint256(DwindleDesk.SaleState.Pending));
        vm.expectRevert(abi.encodeWithSelector(DwindleDesk.SaleNotActive.selector, saleId));
        vm.prank(alice);
        deskBase.bid{value: 0.01 ether}(saleId);

        _relayAll();
        _deliverAll();

        DwindleDesk.Sale memory a = deskBase.sale(saleId);
        DwindleDesk.Sale memory b = deskUni.sale(saleId);
        assertEq(uint256(a.state), uint256(DwindleDesk.SaleState.Active));
        assertEq(uint256(b.state), uint256(DwindleDesk.SaleState.Active));
        assertTrue(a.origin);
        assertFalse(b.origin);
        assertEq(a.saleNo, 1);
        assertEq(b.saleNo, 1);
        assertEq(b.seller, seller);
        assertEq(keccak256(abi.encode(a.p)), keccak256(abi.encode(b.p)));
        assertEq(deskBase.priceNow(saleId), deskUni.priceNow(saleId));
        (uint256 supply,, uint64 saleNo, uint256 origin,) = book.books(saleId);
        assertEq(supply, 10);
        assertEq(saleNo, 1);
        assertEq(origin, BASE);
    }

    function test_badParamsRevert() public {
        SaleParams memory p = _params(10);
        p.floorPrice = p.startPrice + 1;
        vm.expectRevert(DwindlePrice.BadParams.selector);
        deskBase.createSale(p);
        p = _params(0);
        vm.expectRevert(DwindlePrice.BadParams.selector);
        deskBase.createSale(p);
        p = _params(10);
        p.reclaimAfter = 1 minutes;
        vm.expectRevert(DwindlePrice.BadParams.selector);
        deskBase.createSale(p);
    }

    // ------------------------------------------------------------ price

    function test_priceFallsEverySecondToTheFloor() public {
        PriceHarness h = new PriceHarness();
        SaleParams memory p = _params(1);
        uint256 t0 = p.startTime;
        assertEq(h.price(p, t0), 0.01 ether);
        assertEq(h.price(p, t0 + 1), 0.01 ether - 0.00001 ether);
        assertEq(h.price(p, t0 + 100), 0.01 ether - 0.001 ether);
        assertEq(h.price(p, t0 + 900), 0.001 ether);
        assertEq(h.price(p, t0 + 10 ** 30), 0.001 ether);
    }

    function testFuzz_priceNeverRisesAndNeverPassesTheFloor(uint64 a, uint64 b, uint128 decay) public {
        vm.assume(decay > 0);
        PriceHarness h = new PriceHarness();
        SaleParams memory p = _params(1);
        p.decayPerSecond = decay;
        (uint256 t1, uint256 t2) = a < b ? (uint256(a), uint256(b)) : (uint256(b), uint256(a));
        uint256 p1 = h.price(p, p.startTime + t1);
        uint256 p2 = h.price(p, p.startTime + t2);
        assertLe(p2, p1);
        assertGe(p2, p.floorPrice);
        assertLe(p1, p.startPrice);
    }

    // ------------------------------------------------------------ bids

    function test_bidFillsWithSerialAndMintsTheLotOnItsOwnChain() public {
        uint256 saleId = _openSale(deskBase, 10);
        vm.warp(block.timestamp + 30);
        uint256 price = deskUni.priceNow(saleId);
        vm.prank(alice);
        uint256 bidId = deskUni.bid{value: price}(saleId);
        assertEq(address(deskUni.VAULT()).balance, price);

        _relayAll();
        _deliverAll();

        assertEq(deskUni.ownerOf(_lot(1, 1)), alice);
        assertEq(_owner(deskBase, _lot(1, 1)), address(0));
        (,,,, DwindleDesk.BidState st) = deskUni.bids(bidId);
        assertEq(uint256(st), uint256(DwindleDesk.BidState.Filled));
        assertEq(deskUni.sale(saleId).proceeds, price);
    }

    function test_excessAboveThisSecondsPriceComesStraightBack() public {
        uint256 saleId = _openSale(deskBase, 10);
        uint256 price = deskBase.priceNow(saleId);
        uint256 before = alice.balance;
        vm.prank(alice);
        uint256 bidId = deskBase.bid{value: 1 ether}(saleId);
        assertEq(alice.balance, before - price);
        (,, uint256 paid,,) = deskBase.bids(bidId);
        assertEq(paid, price);
    }

    function test_bidBelowPriceOrBeforeStartReverts() public {
        uint256 saleId = _openSale(deskBase, 10);
        uint256 price = deskBase.priceNow(saleId);
        vm.expectRevert(abi.encodeWithSelector(DwindleDesk.BidTooLow.selector, price - 1, price));
        vm.prank(alice);
        deskBase.bid{value: price - 1}(saleId);

        SaleParams memory p = _params(5);
        p.startTime = block.timestamp + 1 hours;
        vm.prank(seller);
        uint256 later = deskBase.createSale(p);
        _relayAll();
        _deliverAll();
        vm.expectRevert(abi.encodeWithSelector(DwindleDesk.SaleNotStarted.selector, later, p.startTime));
        vm.prank(alice);
        deskBase.bid{value: 1 ether}(later);
    }

    /// The claim: 15 bids on each chain, delivered interleaved, against a supply of 10.
    function test_burstAcrossBothChainsNeverSellsOneUnitTooMany() public {
        uint256 saleId = _openSale(deskBase, 10);
        uint256 price = deskBase.priceNow(saleId);
        for (uint256 i = 0; i < 15; i++) {
            address bidder = address(uint160(0x1000 + i));
            vm.deal(bidder, 1 ether);
            vm.prank(bidder);
            deskBase.bid{value: price}(saleId);
            vm.prank(bidder);
            deskUni.bid{value: price}(saleId);
        }
        _capture();
        // deliver in an order that alternates chains from the back
        while (pendingLogs.length > 0) _relay(pendingLogs.length - 1);
        _drain();

        uint256 minted;
        for (uint256 serial = 1; serial <= 10; serial++) {
            address onBase = _owner(deskBase, _lot(1, serial));
            address onUni = _owner(deskUni, _lot(1, serial));
            assertTrue((onBase == address(0)) != (onUni == address(0)), "each serial minted on exactly one chain");
            minted++;
        }
        assertEq(minted, 10);
        assertEq(_owner(deskBase, _lot(1, 11)), address(0));
        assertEq(_owner(deskUni, _lot(1, 11)), address(0));
        (, uint256 sold,,, bool closed) = book.books(saleId);
        assertEq(sold, 10);
        assertTrue(closed);
        assertEq(book.decided(), 30);
        // sold-out closed both desks
        vm.expectRevert(abi.encodeWithSelector(DwindleDesk.SaleNotActive.selector, saleId));
        vm.prank(alice);
        deskUni.bid{value: price}(saleId);
        // escrow holds exactly the proceeds; every losing bid was refunded
        assertEq(
            address(deskBase.VAULT()).balance + address(deskUni.VAULT()).balance,
            deskBase.sale(saleId).proceeds + deskUni.sale(saleId).proceeds
        );
        assertEq(deskBase.sale(saleId).proceeds + deskUni.sale(saleId).proceeds, 10 * price);
    }

    function test_duplicateDeliveryIsCountedNotSold() public {
        uint256 saleId = _openSale(deskBase, 10);
        uint256 price = deskBase.priceNow(saleId);
        vm.prank(alice);
        deskBase.bid{value: price}(saleId);
        _capture();
        IReactive.LogRecord memory r = pendingLogs[0];
        _relay(0);
        vm.prank(SYSTEM_ADDR);
        book.react(r);
        (, uint256 sold,,,) = book.books(saleId);
        assertEq(sold, 1);
        assertEq(book.duplicates(), 1);
    }

    function test_bidForUnknownSaleOnBookIsRefunded() public {
        // a desk can't accept such a bid, but the book must still answer safely if it ever sees one
        IReactive.LogRecord memory r;
        r.chainId = BASE;
        r.contractAddress = address(deskBase);
        r.topic0 = BID_TOPIC;
        r.topic1 = 7;
        r.topic2 = 12345;
        r.txHash = 999;
        vm.prank(SYSTEM_ADDR);
        book.react(r);
        assertEq(book.decided(), 1);
    }

    // ------------------------------------------------------------ the losing bid comes back

    function test_refundToContractThatRejectsEthIsCreditedNotLost() public {
        uint256 saleId = _openSale(deskBase, 1);
        uint256 price = deskBase.priceNow(saleId);
        vm.prank(alice);
        deskBase.bid{value: price}(saleId);
        RejectingBidder rej = new RejectingBidder();
        rej.bid{value: price}(deskBase, saleId);
        _drain();
        assertEq(deskBase.claimable(address(rej)), price);
        assertEq(address(deskBase.VAULT()).balance, 2 * price);
    }

    function test_reclaimAfterTimeoutThenLateFillIsVoided() public {
        uint256 saleId = _openSale(deskBase, 10);
        uint256 price = deskBase.priceNow(saleId);
        uint256 before = alice.balance;
        vm.prank(alice);
        uint256 bidId = deskBase.bid{value: price}(saleId);
        _capture(); // the bid log is in flight; Reactive is slow

        vm.expectRevert();
        vm.prank(alice);
        deskBase.reclaim(bidId);

        vm.warp(block.timestamp + 10 minutes);
        vm.expectRevert(DwindleDesk.NotBidder.selector);
        vm.prank(bob);
        deskBase.reclaim(bidId);
        vm.prank(alice);
        deskBase.reclaim(bidId);
        assertEq(alice.balance, before);

        // the late fill arrives: counted on Lasna, never minted (fewer units sold, never more)
        while (pendingLogs.length > 0) _relay(0);
        vm.expectEmit(true, true, false, true, address(deskBase));
        emit DwindleDesk.FillVoided(bidId, saleId, 1);
        _drain();
        assertEq(_owner(deskBase, _lot(1, 1)), address(0));
        assertEq(address(deskBase.VAULT()).balance, 0);
    }

    // ------------------------------------------------------------ authentication and the cap at the desk

    function test_settleRejectsWrongCallerAndWrongSender() public {
        uint256 saleId = _openSale(deskBase, 10);
        uint256 price = deskBase.priceNow(saleId);
        vm.prank(alice);
        uint256 bidId = deskBase.bid{value: price}(saleId);

        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, alice, PROXY_BASE));
        vm.prank(alice);
        deskBase.settle(address(book), bidId, true, 1);

        vm.expectRevert(abi.encodeWithSelector(AbstractCallback.CallbackNotAuthorized.selector, alice, address(book)));
        vm.prank(PROXY_BASE);
        deskBase.settle(alice, bidId, true, 1);

        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, PROXY_UNI, PROXY_BASE));
        vm.prank(PROXY_UNI);
        deskBase.settle(address(book), bidId, true, 1);
    }

    function test_deskRejectsSerialAboveSupplyAndKeepsTheBidReclaimable() public {
        uint256 saleId = _openSale(deskBase, 3);
        uint256 price = deskBase.priceNow(saleId);
        vm.prank(alice);
        uint256 bidId = deskBase.bid{value: price}(saleId);
        vm.expectEmit(true, true, false, true, address(deskBase));
        emit DwindleDesk.SerialRejected(bidId, saleId, 4);
        vm.prank(PROXY_BASE);
        deskBase.settle(address(book), bidId, true, 4);
        (,,,, DwindleDesk.BidState st) = deskBase.bids(bidId);
        assertEq(uint256(st), uint256(DwindleDesk.BidState.Open));
    }

    function test_reactRejectsForeignLogsAndCallers() public {
        IReactive.LogRecord memory r;
        r.chainId = UNI;
        r.contractAddress = address(deskBase); // right desk address, wrong chain
        r.topic0 = BID_TOPIC;
        vm.expectRevert();
        vm.prank(SYSTEM_ADDR);
        book.react(r);
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), SYSTEM_ADDR));
        book.react(r);
    }

    // ------------------------------------------------------------ batched delivery (v2)

    /// A burst of 15 bids per chain in one Lasna block: one fast callback per chain, then batches of at most 12
    /// on Cron1 ticks, instead of 30 callbacks. The tick subscription exists only while something is queued.
    function test_burstIsDeliveredInBatchesOnCronTicks() public {
        uint256 saleId = _openSale(deskBase, 100);
        uint256 before = sys.callbackCount();
        uint256 price = deskBase.priceNow(saleId);
        for (uint256 i = 0; i < 15; i++) {
            address bidder = address(uint160(0x2000 + i));
            vm.deal(bidder, 1 ether);
            vm.startPrank(bidder);
            deskBase.bid{value: price}(saleId);
            deskUni.bid{value: price}(saleId);
            vm.stopPrank();
        }
        _relayAll();
        assertEq(sys.callbackCount() - before, 2, "one fast-path callback per chain");
        assertEq(book.queued(BASE), 14);
        assertEq(book.queued(UNI), 14);
        assertTrue(book.cronOn());
        assertEq(sys.cronSubscribed(), 1);

        _deliverAll();
        _tick(); // 12 + 12
        assertEq(book.queued(BASE), 2);
        _tick(); // 2 + 2, then the tick unsubscribes
        assertEq(book.queued(BASE) + book.queued(UNI), 0);
        assertFalse(book.cronOn());
        assertEq(sys.cronSubscribed(), 0);
        _deliverAll();

        assertEq(sys.callbackCount() - before, 6, "30 outcomes in 6 callbacks");
        for (uint256 serial = 1; serial <= 30; serial++) {
            bool onBase = _owner(deskBase, _lot(1, serial)) != address(0);
            bool onUni = _owner(deskUni, _lot(1, serial)) != address(0);
            assertTrue(onBase != onUni, "each serial minted on exactly one chain");
        }
    }

    function test_quietBidsTakeTheFastPathAndNeverStartTheTick() public {
        uint256 saleId = _openSale(deskBase, 10);
        uint256 price = deskBase.priceNow(saleId);
        for (uint256 i = 0; i < 3; i++) {
            vm.roll(vm.getBlockNumber() + 1);
            vm.prank(alice);
            deskBase.bid{value: price}(saleId);
            _relayAll();
            _deliverAll();
        }
        assertFalse(book.cronOn());
        assertEq(sys.cronSubscribed(), 0);
        assertEq(deskBase.balanceOf(alice), 3);
    }

    function test_aLaterBidCarriesTheQueueWithoutATick() public {
        uint256 saleId = _openSale(deskBase, 10);
        uint256 price = deskBase.priceNow(saleId);
        vm.startPrank(alice);
        deskUni.bid{value: price}(saleId);
        deskUni.bid{value: price}(saleId);
        vm.stopPrank();
        _relayAll(); // 1 fast, 1 queued
        assertEq(book.queued(UNI), 1);
        vm.roll(vm.getBlockNumber() + 1);
        vm.prank(bob);
        deskUni.bid{value: price}(saleId);
        _relayAll(); // next block: carries the queue, including itself
        assertEq(book.queued(UNI), 0);
        _deliverAll();
        assertEq(deskUni.balanceOf(alice) + deskUni.balanceOf(bob), 3);
    }

    function test_batchRejectsMismatchedArraysAndWrongSender() public {
        uint256[] memory ids = new uint256[](2);
        bool[] memory filled = new bool[](1);
        uint256[] memory serials = new uint256[](2);
        vm.expectRevert(DwindleDesk.BatchMismatch.selector);
        vm.prank(PROXY_BASE);
        deskBase.settleBatch(address(book), ids, filled, serials);
        vm.expectRevert(abi.encodeWithSelector(AbstractCallback.CallbackNotAuthorized.selector, alice, address(book)));
        vm.prank(PROXY_BASE);
        deskBase.settleBatch(alice, ids, filled, serials);
    }

    // ------------------------------------------------------------ money

    function test_callbackFeesCannotBePaidFromEscrow() public {
        uint256 saleId = _openSale(deskBase, 10);
        vm.prank(alice);
        deskBase.bid{value: 1 ether}(saleId); // escrow now far exceeds the 0.01 ether fee reserve
        uint256 reserve = address(deskBase).balance;
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.InsufficientFunds.selector, reserve + 1, reserve));
        vm.prank(PROXY_BASE);
        deskBase.pay(reserve + 1);
    }

    function test_onlySellerWithdrawsProceeds() public {
        uint256 saleId = _openSale(deskBase, 10);
        uint256 price = deskBase.priceNow(saleId);
        vm.prank(alice);
        deskBase.bid{value: price}(saleId);
        _relayAll();
        _deliverAll();
        vm.expectRevert(DwindleDesk.NotSeller.selector);
        vm.prank(alice);
        deskBase.withdrawProceeds(saleId, alice);
        vm.expectRevert(DwindleDesk.ZeroAddress.selector);
        vm.prank(seller);
        deskBase.withdrawProceeds(saleId, address(0));
        vm.prank(seller);
        deskBase.withdrawProceeds(saleId, seller);
        assertEq(seller.balance, price);
        assertEq(address(deskBase.VAULT()).balance, 0);
    }

    function test_vaultOnlyObeysItsDesk() public {
        uint256 saleId = _openSale(deskBase, 10);
        vm.prank(alice);
        deskBase.bid{value: 0.01 ether}(saleId);
        DwindleVault vault = deskBase.VAULT();
        vm.expectRevert(DwindleVault.NotDesk.selector);
        vault.release(alice, 1, 30_000);
        vm.expectRevert(DwindleVault.NotDesk.selector);
        vm.prank(alice);
        (bool ok,) = address(vault).call{value: 1}("");
        ok; // the revert is what's asserted
    }
}
