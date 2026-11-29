// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AbstractReactive} from "reactive-lib-omni/base/AbstractReactive.sol";
import {ISystemContract} from "reactive-lib-omni/interfaces/ISystemContract.sol";
import {IDwindleDesk} from "./DwindleDesk.sol";
import {SaleParams} from "./DwindleTypes.sol";

/// @title DwindleBook (Reactive Lasna)
/// @notice The only count. Watches two DwindleDesks: registers each sale created on either chain and opens it on
/// the other with identical parameters, then decides every bid against one supply per sale. Lasna executes react()
/// calls one after another in a single state, so `sold` can never pass `supply`, whatever order bids arrive in from
/// the two chains. Each fill carries its serial (1..supply), which the desks mint as the lot's token id.
///
/// Delivery (v2): a bid decided when nothing has gone to its chain this Lasna block settles at once. Further bids for
/// that chain in the same block wait in a queue, and the book subscribes to Reactive's per-block Cron1 tick while any
/// queue is non-empty. Each tick sends one batched callback per chain and unsubscribes once the queues are empty, so
/// a burst costs a few relayer transactions instead of one per bid, and an idle book pays for no ticks. Decisions and
/// serials are final when made; only their delivery is batched.
contract DwindleBook is AbstractReactive {
    uint256 public constant SALE_TOPIC =
        uint256(keccak256("SaleCreated(uint256,address,uint256,uint256,uint256,uint256,uint256,uint256)"));
    uint256 public constant BID_TOPIC = uint256(keccak256("BidPlaced(uint256,uint256,address,uint256,uint256)"));
    /// @dev Reactive's per-block cron, emitted on Reactive by the legacy system contract (dev.reactive.network,
    /// "Subscribing To CRON Events"; observed every block on Lasna 2026-11-29).
    address public constant CRON_SOURCE = 0x0000000000000000000000000000000000fffFfF;
    uint256 public constant CRON1_TOPIC = 0xf02d6ea5c22a71cffe930a4523fcb4f129be6c804db50e4202fb4e0b07ccb514;
    /// @dev The relayer's whole transaction gas; the Omni callback proxy keeps ~176.5k of it (docs/CONTEXT.md).
    uint64 public constant CALLBACK_GAS = 700_000;
    uint64 public constant BATCH_BASE_GAS = 400_000;
    uint64 public constant BATCH_GAS_PER_BID = 110_000;
    uint256 public constant MAX_BATCH = 12;

    struct Book {
        uint256 supply;
        uint256 sold;
        uint64 saleNo;
        uint256 originChainId;
        bool closed;
    }

    struct Outcome {
        uint256 bidId;
        bool filled;
        uint256 serial;
    }

    uint256 public immutable CHAIN_A;
    address public immutable DESK_A;
    uint256 public immutable CHAIN_B;
    address public immutable DESK_B;

    mapping(uint256 saleId => Book) public books;
    mapping(bytes32 logKey => bool) public processed;
    uint64 public saleCount;
    uint256 public decided;
    uint256 public duplicates;

    mapping(uint256 chainId => Outcome[]) internal _queue;
    mapping(uint256 chainId => uint256) internal _queueHead;
    mapping(uint256 chainId => uint256) public lastSentBlock;
    bool public cronOn;

    event SaleRegistered(uint256 indexed saleId, uint64 saleNo, uint256 originChainId, uint256 supply);
    event Decision(
        uint256 indexed chainId,
        uint256 indexed saleId,
        uint256 indexed bidId,
        bool filled,
        uint256 serial,
        uint256 originBlock,
        uint256 originTxHash
    );
    event SoldOut(uint256 indexed saleId, uint256 supply);
    event DuplicateLog(uint256 indexed chainId, uint256 indexed topic0, uint256 originTxHash, uint256 logIndex);
    /// @notice One callback to `chainId` now carries `count` outcomes (1 on the fast path).
    event Dispatched(uint256 indexed chainId, uint256 count, bool batched);
    event CronSwitched(bool on);

    error UnexpectedLog(uint256 chainId, address emitter, uint256 topic0);
    error BadConfig();

    constructor(uint256 chainA_, address deskA_, uint256 chainB_, address deskB_) payable {
        if (deskA_ == address(0) || deskB_ == address(0) || chainA_ == chainB_) revert BadConfig();
        CHAIN_A = chainA_;
        DESK_A = deskA_;
        CHAIN_B = chainB_;
        DESK_B = deskB_;
        SYSTEM.subscribe(chainA_, deskA_, SALE_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(chainA_, deskA_, BID_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(chainB_, deskB_, SALE_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(chainB_, deskB_, BID_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    function react(LogRecord calldata log_) external onlySystem {
        if (log_.chainId == block.chainid && log_.contractAddress == CRON_SOURCE && log_.topic0 == CRON1_TOPIC) {
            _onTick();
            return;
        }
        bool fromA = log_.chainId == CHAIN_A && log_.contractAddress == DESK_A;
        bool fromB = log_.chainId == CHAIN_B && log_.contractAddress == DESK_B;
        if ((!fromA && !fromB) || (log_.topic0 != SALE_TOPIC && log_.topic0 != BID_TOPIC)) {
            revert UnexpectedLog(log_.chainId, log_.contractAddress, log_.topic0);
        }

        bytes32 key = keccak256(abi.encode(log_.chainId, log_.txHash, log_.logIndex));
        if (processed[key]) {
            ++duplicates;
            emit DuplicateLog(log_.chainId, log_.topic0, log_.txHash, log_.logIndex);
            return;
        }
        processed[key] = true;

        if (log_.topic0 == SALE_TOPIC) {
            _registerSale(log_, fromA);
        } else {
            _decideBid(log_);
        }
    }

    function coverDebt() external {
        _coverDebt();
    }

    function queued(uint256 chainId) external view returns (uint256) {
        return _queue[chainId].length - _queueHead[chainId];
    }

    // ---------------------------------------------------------------- internals

    function _registerSale(LogRecord calldata log_, bool fromA) internal {
        uint256 saleId = log_.topic1;
        if (books[saleId].saleNo != 0) return; // a sale id is unique per desk; a second registration is a no-op
        // Topics hold an address left-padded to 32 bytes; the low 160 bits are the address.
        // forge-lint: disable-next-line(unsafe-typecast)
        address seller = address(uint160(log_.topic2));
        SaleParams memory p = abi.decode(log_.data, (SaleParams));

        uint64 saleNo = ++saleCount;
        books[saleId] = Book({supply: p.supply, sold: 0, saleNo: saleNo, originChainId: log_.chainId, closed: false});
        emit SaleRegistered(saleId, saleNo, log_.chainId, p.supply);

        Outbox memory out;
        _push(out, log_.chainId, CALLBACK_GAS, abi.encodeCall(IDwindleDesk.activateSale, (address(0), saleId, saleNo)));
        _push(
            out,
            fromA ? CHAIN_B : CHAIN_A,
            CALLBACK_GAS,
            abi.encodeCall(IDwindleDesk.registerSale, (address(0), saleId, saleNo, seller, p))
        );
        _send(out);
    }

    /// @dev An outbound callback, collected during a reaction and sent after every state change and event.
    struct Call {
        uint256 chainId;
        address desk;
        uint64 gas;
        bytes payload;
    }

    /// @dev Effects first, then interactions: everything a reaction sends is collected here and dispatched last.
    struct Outbox {
        Call[4] calls;
        uint256 n;
        int8 cron; // +1 subscribe to Cron1, -1 unsubscribe, 0 no change
    }

    function _decideBid(LogRecord calldata log_) internal {
        Outbox memory out;
        uint256 bidId = log_.topic1;
        uint256 saleId = log_.topic2;
        Book storage b = books[saleId];
        ++decided;

        bool filled = b.saleNo != 0 && b.sold < b.supply;
        uint256 serial = filled ? ++b.sold : 0;
        emit Decision(log_.chainId, saleId, bidId, filled, serial, log_.blockNumber, log_.txHash);
        bool soldOut = filled && b.sold == b.supply && !b.closed;
        if (soldOut) {
            b.closed = true;
            emit SoldOut(saleId, b.supply);
        }

        uint256 chainId = log_.chainId;
        if (lastSentBlock[chainId] < block.number && _queue[chainId].length == _queueHead[chainId]) {
            // Fast path: nothing pending for this chain and nothing sent to it this block.
            lastSentBlock[chainId] = block.number;
            emit Dispatched(chainId, 1, false);
            _push(out, chainId, CALLBACK_GAS, abi.encodeCall(IDwindleDesk.settle, (address(0), bidId, filled, serial)));
        } else {
            _queue[chainId].push(Outcome({bidId: bidId, filled: filled, serial: serial}));
            // A later bid also carries the queue, so delivery never depends on the tick alone.
            if (lastSentBlock[chainId] < block.number) _prepareBatch(out, chainId);
        }
        if (!cronOn && _anyQueued()) {
            cronOn = true;
            out.cron = 1;
            emit CronSwitched(true);
        }

        if (soldOut) {
            _push(out, CHAIN_A, CALLBACK_GAS, abi.encodeCall(IDwindleDesk.closeSale, (address(0), saleId)));
            _push(out, CHAIN_B, CALLBACK_GAS, abi.encodeCall(IDwindleDesk.closeSale, (address(0), saleId)));
        }
        _send(out);
    }

    function _onTick() internal {
        Outbox memory out;
        if (_queue[CHAIN_A].length > _queueHead[CHAIN_A]) _prepareBatch(out, CHAIN_A);
        if (_queue[CHAIN_B].length > _queueHead[CHAIN_B]) _prepareBatch(out, CHAIN_B);
        if (cronOn && !_anyQueued()) {
            cronOn = false;
            out.cron = -1;
            emit CronSwitched(false);
        }
        _send(out);
    }

    /// @dev Takes up to MAX_BATCH queued outcomes for `chainId` off the queue and adds one batched callback.
    function _prepareBatch(Outbox memory out, uint256 chainId) internal {
        Outcome[] storage q = _queue[chainId];
        uint256 head = _queueHead[chainId];
        uint256 n = q.length - head;
        if (n == 0) return;
        if (n > MAX_BATCH) n = MAX_BATCH;
        uint256[] memory ids = new uint256[](n);
        bool[] memory filled = new bool[](n);
        uint256[] memory serials = new uint256[](n);
        for (uint256 i = 0; i < n; ++i) {
            Outcome storage o = q[head + i];
            ids[i] = o.bidId;
            filled[i] = o.filled;
            serials[i] = o.serial;
            delete q[head + i];
        }
        head += n;
        if (head == q.length) {
            // Queue drained: reset it so storage doesn't grow without bound.
            delete _queue[chainId];
            head = 0;
        }
        _queueHead[chainId] = head;
        lastSentBlock[chainId] = block.number;
        emit Dispatched(chainId, n, true);
        // n <= MAX_BATCH, so this fits in uint64.
        // forge-lint: disable-next-line(unsafe-typecast)
        uint64 gas = BATCH_BASE_GAS + BATCH_GAS_PER_BID * uint64(n);
        _push(out, chainId, gas, abi.encodeCall(IDwindleDesk.settleBatch, (address(0), ids, filled, serials)));
    }

    function _push(Outbox memory out, uint256 chainId, uint64 gas, bytes memory payload) internal view {
        out.calls[out.n++] = Call({chainId: chainId, desk: _deskOf(chainId), gas: gas, payload: payload});
    }

    /// @dev The only place this contract calls out (to Reactive's system contract), after all effects.
    function _send(Outbox memory out) internal {
        if (out.cron == 1) {
            SYSTEM.subscribe(block.chainid, CRON_SOURCE, CRON1_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        } else if (out.cron == -1) {
            SYSTEM.unsubscribe(
                block.chainid, CRON_SOURCE, CRON1_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE
            );
        }
        for (uint256 i = 0; i < out.n; ++i) {
            Call memory c = out.calls[i];
            // Bounded: at most four calls per reaction, all to the system contract.
            // forge-lint: disable-start(calls-loop)
            SYSTEM.requestCallbackV_1_0(
                ISystemContract.CallbackConfiguration_V_1_0({
                    chainId: c.chainId, recipient: c.desk, gasLimit: c.gas, payload: c.payload
                })
            );
            // forge-lint: disable-end(calls-loop)
        }
    }

    function _anyQueued() internal view returns (bool) {
        return _queue[CHAIN_A].length > _queueHead[CHAIN_A] || _queue[CHAIN_B].length > _queueHead[CHAIN_B];
    }

    function _deskOf(uint256 chainId) internal view returns (address) {
        return chainId == CHAIN_A ? DESK_A : DESK_B;
    }
}
