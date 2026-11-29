// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test} from "forge-std/Test.sol";
import {IReactive} from "reactive-lib-omni/interfaces/IReactive.sol";
import {ISystemContract} from "reactive-lib-omni/interfaces/ISystemContract.sol";
import {SupplyBook} from "../../src/spike/SupplyBook.sol";
import {BidDesk} from "../../src/spike/BidDesk.sol";
import {AbstractCallback} from "reactive-lib-omni/base/AbstractCallback.sol";
import {AbstractPayer} from "reactive-lib-omni/base/AbstractPayer.sol";

/// @dev Stands in for Reactive's system contract at 0x8888…8888: records subscriptions and callback requests.
contract MockSystem {
    struct Sub {
        uint256 chainId;
        address emitter;
        uint256 topic0;
    }

    Sub[] public subs;
    ISystemContract.CallbackConfiguration_V_1_0[] internal _callbacks;

    function subscribe(uint256 chainId_, address contract_, uint256 topic0_, uint256, uint256, uint256) external {
        subs.push(Sub(chainId_, contract_, topic0_));
    }

    function requestCallbackV_1_0(ISystemContract.CallbackConfiguration_V_1_0 memory config_) external {
        _callbacks.push(config_);
    }

    function debt(address) external pure returns (uint256) {
        return 0;
    }

    function subCount() external view returns (uint256) {
        return subs.length;
    }

    function callbackCount() external view returns (uint256) {
        return _callbacks.length;
    }

    function callbackAt(uint256 i) external view returns (ISystemContract.CallbackConfiguration_V_1_0 memory) {
        return _callbacks[i];
    }

    receive() external payable {}
}

contract SupplyBookTest is Test {
    address constant SYSTEM = 0x8888888888888888888888888888888888888888;
    uint256 constant BASE = 84532;
    uint256 constant UNI = 1301;
    address constant DESK_BASE = address(0xBA5E);
    address constant DESK_UNI = address(0x0111);

    SupplyBook book;
    MockSystem sys;

    function setUp() public {
        vm.etch(SYSTEM, type(MockSystem).runtimeCode);
        sys = MockSystem(payable(SYSTEM));
        book = new SupplyBook(10, BASE, DESK_BASE, UNI, DESK_UNI);
    }

    function _log(uint256 chainId, address desk, uint256 bidId, uint256 txHash)
        internal
        pure
        returns (IReactive.LogRecord memory l)
    {
        l.chainId = chainId;
        l.contractAddress = desk;
        l.topic0 = uint256(keccak256("BidPlaced(uint256,address,uint256,uint256)"));
        l.topic1 = bidId;
        l.blockNumber = 1;
        l.txHash = txHash;
    }

    function test_subscribesToBothDesks() public view {
        assertEq(sys.subCount(), 2);
        (uint256 c0, address e0, uint256 t0) = sys.subs(0);
        (uint256 c1, address e1,) = sys.subs(1);
        assertEq(c0, BASE);
        assertEq(e0, DESK_BASE);
        assertEq(t0, book.BID_TOPIC());
        assertEq(c1, UNI);
        assertEq(e1, DESK_UNI);
    }

    /// 15 bids per chain, interleaved, against a cap of 10: exactly 10 fill, 20 refund, each answered on its own chain.
    function test_burstNeverOversells() public {
        vm.startPrank(SYSTEM);
        for (uint256 i = 1; i <= 15; i++) {
            book.react(_log(BASE, DESK_BASE, i, 1000 + i));
            book.react(_log(UNI, DESK_UNI, i, 2000 + i));
        }
        vm.stopPrank();
        assertEq(book.sold(), 10);
        assertEq(book.decided(), 30);
        assertEq(sys.callbackCount(), 30);
        uint256 filled;
        for (uint256 i = 0; i < 30; i++) {
            ISystemContract.CallbackConfiguration_V_1_0 memory cb = sys.callbackAt(i);
            assertEq(cb.recipient, cb.chainId == BASE ? DESK_BASE : DESK_UNI);
            (,, bool f,) = abi.decode(_args(cb.payload), (address, uint256, bool, uint256));
            if (f) filled++;
        }
        assertEq(filled, 10);
    }

    function test_duplicateDeliveryIsCountedNotSold() public {
        vm.startPrank(SYSTEM);
        book.react(_log(BASE, DESK_BASE, 1, 77));
        book.react(_log(BASE, DESK_BASE, 1, 77));
        vm.stopPrank();
        assertEq(book.sold(), 1);
        assertEq(book.duplicates(), 1);
        assertEq(sys.callbackCount(), 1);
    }

    function test_rejectsForeignLogs() public {
        vm.prank(SYSTEM);
        vm.expectRevert();
        book.react(_log(BASE, DESK_UNI, 1, 5)); // right desk address, wrong chain
    }

    function test_onlySystemCanReact() public {
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, address(this), SYSTEM));
        book.react(_log(BASE, DESK_BASE, 1, 5));
    }

    function _args(bytes memory payload) internal pure returns (bytes memory out) {
        out = new bytes(payload.length - 4);
        for (uint256 i = 0; i < out.length; i++) {
            out[i] = payload[i + 4];
        }
    }
}

contract BidDeskTest is Test {
    address constant PROXY = address(0x9999);
    address constant BOOK = address(0xB00C);
    BidDesk desk;
    address alice = makeAddr("alice");

    function setUp() public {
        vm.mockCall(PROXY, abi.encodeWithSignature("debt(address)"), abi.encode(uint256(0)));
        desk = new BidDesk{value: 0.01 ether}(PROXY, BOOK);
        vm.deal(alice, 1 ether);
    }

    function test_bidEscrowsAndEmitsTimestamp() public {
        vm.warp(1_800_000_000);
        vm.expectEmit(true, true, false, true);
        emit BidDesk.BidPlaced(1, alice, 0.1 ether, 1_800_000_000);
        vm.prank(alice);
        desk.bid{value: 0.1 ether}();
        assertEq(desk.escrowed(), 0.1 ether);
        assertEq(desk.feeReserve(), 0.01 ether);
    }

    function test_refundReturnsEth() public {
        vm.prank(alice);
        desk.bid{value: 0.1 ether}();
        vm.prank(PROXY);
        desk.settle(BOOK, 1, false, 10);
        assertEq(alice.balance, 1 ether);
        assertEq(desk.escrowed(), 0);
        assertEq(desk.refundedCount(), 1);
    }

    function test_fillKeepsProceedsAndIgnoresSecondSettle() public {
        vm.prank(alice);
        desk.bid{value: 0.1 ether}();
        vm.startPrank(PROXY);
        desk.settle(BOOK, 1, true, 1);
        desk.settle(BOOK, 1, false, 1); // redelivery: must not refund a filled bid
        vm.stopPrank();
        assertEq(desk.proceeds(), 0.1 ether);
        assertEq(desk.filledCount(), 1);
        assertEq(desk.refundedCount(), 0);
        assertEq(alice.balance, 0.9 ether);
    }

    function test_rejectsWrongCallerOrSender() public {
        vm.prank(alice);
        desk.bid{value: 0.1 ether}();
        vm.expectRevert(abi.encodeWithSelector(AbstractPayer.NotAuthorized.selector, alice, PROXY));
        vm.prank(alice);
        desk.settle(BOOK, 1, false, 0);
        vm.expectRevert(abi.encodeWithSelector(AbstractCallback.CallbackNotAuthorized.selector, alice, BOOK));
        vm.prank(PROXY);
        desk.settle(alice, 1, false, 0);
    }
}
