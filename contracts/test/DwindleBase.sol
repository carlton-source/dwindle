// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {Test, Vm} from "forge-std/Test.sol";
import {IReactive} from "reactive-lib-omni/interfaces/IReactive.sol";
import {ISystemContract} from "reactive-lib-omni/interfaces/ISystemContract.sol";
import {DwindleBook} from "../src/DwindleBook.sol";
import {DwindleDesk} from "../src/DwindleDesk.sol";
import {SaleParams} from "../src/DwindleTypes.sol";

/// @dev Stands in for Reactive's system contract at 0x8888…8888: records subscriptions and callback requests.
contract MockSystem {
    struct Sub {
        uint256 chainId;
        address emitter;
        uint256 topic0;
    }

    Sub[] public subs;
    ISystemContract.CallbackConfiguration_V_1_0[] internal _callbacks;

    uint256 public unsubCount;
    uint256 public cronSubscribed; // live Cron1 subscriptions (subscribe minus unsubscribe)

    function subscribe(uint256 chainId_, address contract_, uint256 topic0_, uint256, uint256, uint256) external {
        subs.push(Sub(chainId_, contract_, topic0_));
        if (contract_ == 0x0000000000000000000000000000000000fffFfF) cronSubscribed++;
    }

    function unsubscribe(uint256, address contract_, uint256, uint256, uint256, uint256) external {
        unsubCount++;
        if (contract_ == 0x0000000000000000000000000000000000fffFfF) cronSubscribed--;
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

/// @dev A bidder that refuses ETH, to exercise the refund credit path.
contract RejectingBidder {
    function bid(DwindleDesk desk, uint256 saleId) external payable returns (uint256) {
        return desk.bid{value: msg.value}(saleId);
    }
}

/// @dev Deploys two desks and the book, and plays Reactive's part: desk logs become LogRecords for the book,
/// and the book's callback requests are delivered through each chain's proxy with the book's address injected.
abstract contract DwindleBase is Test {
    address internal constant SYSTEM_ADDR = 0x8888888888888888888888888888888888888888;
    uint256 internal constant BASE = 84532;
    uint256 internal constant UNI = 1301;
    address internal constant PROXY_BASE = address(0xB0B0);
    address internal constant PROXY_UNI = address(0x0C0C);

    MockSystem internal sys;
    DwindleBook internal book;
    DwindleDesk internal deskBase;
    DwindleDesk internal deskUni;

    uint256 internal SALE_TOPIC;
    uint256 internal BID_TOPIC;

    /// @dev Logs captured from the desks that the book subscribes to, not yet delivered to the book.
    IReactive.LogRecord[] internal pendingLogs;
    /// @dev Index of the next callback request not yet delivered.
    uint256 internal deliveredUpTo;
    uint256 internal fakeTxHash = 1;

    address internal seller = makeAddr("seller");

    function setUp() public virtual {
        vm.etch(SYSTEM_ADDR, type(MockSystem).runtimeCode);
        sys = MockSystem(payable(SYSTEM_ADDR));
        vm.mockCall(PROXY_BASE, abi.encodeWithSignature("debt(address)"), abi.encode(uint256(0)));
        vm.mockCall(PROXY_UNI, abi.encodeWithSignature("debt(address)"), abi.encode(uint256(0)));

        uint256 n = vm.getNonce(address(this));
        address predictedBook = vm.computeCreateAddress(address(this), n + 2);
        deskBase = new DwindleDesk{value: 0.01 ether}(PROXY_BASE, predictedBook);
        deskUni = new DwindleDesk{value: 0.01 ether}(PROXY_UNI, predictedBook);
        book = new DwindleBook(BASE, address(deskBase), UNI, address(deskUni));
        assertEq(address(book), predictedBook, "book address prediction");

        SALE_TOPIC = book.SALE_TOPIC();
        BID_TOPIC = book.BID_TOPIC();
        vm.recordLogs();
        vm.warp(1_800_000_000);
    }

    // ------------------------------------------------------------ params

    function _params(uint256 supply) internal view returns (SaleParams memory p) {
        p = SaleParams({
            supply: supply,
            startPrice: 0.01 ether,
            floorPrice: 0.001 ether,
            decayPerSecond: 0.00001 ether,
            startTime: block.timestamp,
            reclaimAfter: 10 minutes
        });
    }

    /// @dev Creates a sale on `origin` and runs it through the book until it is active on both desks.
    function _openSale(DwindleDesk origin, uint256 supply) internal returns (uint256 saleId) {
        vm.prank(seller);
        saleId = origin.createSale(_params(supply));
        _relayAll();
        _deliverAll();
    }

    // ------------------------------------------------------------ the Reactive stand-in

    function _chainOf(address desk) internal view returns (uint256) {
        if (desk == address(deskBase)) return BASE;
        if (desk == address(deskUni)) return UNI;
        return 0;
    }

    /// @dev Moves newly recorded desk logs the book subscribes to into `pendingLogs`.
    function _capture() internal {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        for (uint256 i = 0; i < logs.length; i++) {
            uint256 chainId = _chainOf(logs[i].emitter);
            if (chainId == 0 || logs[i].topics.length == 0) continue;
            uint256 t0 = uint256(logs[i].topics[0]);
            if (t0 != SALE_TOPIC && t0 != BID_TOPIC) continue;
            IReactive.LogRecord memory r;
            r.chainId = chainId;
            r.contractAddress = logs[i].emitter;
            r.topic0 = t0;
            if (logs[i].topics.length > 1) r.topic1 = uint256(logs[i].topics[1]);
            if (logs[i].topics.length > 2) r.topic2 = uint256(logs[i].topics[2]);
            if (logs[i].topics.length > 3) r.topic3 = uint256(logs[i].topics[3]);
            r.data = logs[i].data;
            r.blockNumber = vm.getBlockNumber();
            r.txHash = fakeTxHash++;
            r.logIndex = i;
            pendingLogs.push(r);
        }
    }

    function _relay(uint256 idx) internal {
        IReactive.LogRecord memory r = pendingLogs[idx];
        pendingLogs[idx] = pendingLogs[pendingLogs.length - 1];
        pendingLogs.pop();
        vm.prank(SYSTEM_ADDR);
        book.react(r);
    }

    function _relayAll() internal {
        _capture();
        while (pendingLogs.length > 0) _relay(0);
    }

    function _deliver(uint256 i) internal {
        ISystemContract.CallbackConfiguration_V_1_0 memory cb = sys.callbackAt(i);
        bytes memory payload = cb.payload;
        address injected = address(book);
        assembly {
            mstore(add(payload, 36), injected) // Reactive overwrites the first argument with the requester
        }
        address proxy = cb.chainId == BASE ? PROXY_BASE : PROXY_UNI;
        assertEq(
            cb.recipient, cb.chainId == BASE ? address(deskBase) : address(deskUni), "callback routed to its chain"
        );
        vm.prank(proxy);
        (bool ok, bytes memory ret) = cb.recipient.call{gas: cb.gasLimit}(payload);
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
    }

    function _deliverAll() internal {
        uint256 n = sys.callbackCount();
        while (deliveredUpTo < n) _deliver(deliveredUpTo++);
    }

    /// @dev One Reactive Cron1 tick on Lasna, in a new block.
    function _tick() internal {
        vm.roll(vm.getBlockNumber() + 1);
        IReactive.LogRecord memory r;
        r.chainId = block.chainid;
        r.contractAddress = book.CRON_SOURCE();
        r.topic0 = book.CRON1_TOPIC();
        r.blockNumber = vm.getBlockNumber();
        vm.prank(SYSTEM_ADDR);
        book.react(r);
    }

    /// @dev Relays everything, delivers everything, and ticks until both queues are empty.
    function _drain() internal {
        _relayAll();
        _deliverAll();
        for (uint256 i = 0; i < 50 && (book.queued(BASE) > 0 || book.queued(UNI) > 0); i++) {
            _tick();
            _deliverAll();
        }
        assertEq(book.queued(BASE) + book.queued(UNI), 0, "queues drained");
    }

    function _lot(uint256 saleNo, uint256 serial) internal pure returns (uint256) {
        return saleNo * 1_000_000 + serial;
    }

    function _owner(DwindleDesk desk, uint256 tokenId) internal view returns (address) {
        try desk.ownerOf(tokenId) returns (address o) {
            return o;
        } catch {
            return address(0);
        }
    }
}
