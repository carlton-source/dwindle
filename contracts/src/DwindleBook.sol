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
contract DwindleBook is AbstractReactive {
    uint256 public constant SALE_TOPIC =
        uint256(keccak256("SaleCreated(uint256,address,uint256,uint256,uint256,uint256,uint256,uint256)"));
    uint256 public constant BID_TOPIC = uint256(keccak256("BidPlaced(uint256,uint256,address,uint256,uint256)"));
    /// @dev The relayer's whole transaction gas; the Omni callback proxy keeps ~176.5k of it (docs/CONTEXT.md).
    uint64 public constant CALLBACK_GAS = 700_000;

    struct Book {
        uint256 supply;
        uint256 sold;
        uint64 saleNo;
        uint256 originChainId;
        bool closed;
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

        (uint256 otherChain, address otherDesk) = fromA ? (CHAIN_B, DESK_B) : (CHAIN_A, DESK_A);
        _callback(
            log_.chainId, log_.contractAddress, abi.encodeCall(IDwindleDesk.activateSale, (address(0), saleId, saleNo))
        );
        _callback(
            otherChain, otherDesk, abi.encodeCall(IDwindleDesk.registerSale, (address(0), saleId, saleNo, seller, p))
        );
    }

    function _decideBid(LogRecord calldata log_) internal {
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

        _callback(
            log_.chainId, log_.contractAddress, abi.encodeCall(IDwindleDesk.settle, (address(0), bidId, filled, serial))
        );
        if (soldOut) {
            _callback(CHAIN_A, DESK_A, abi.encodeCall(IDwindleDesk.closeSale, (address(0), saleId)));
            _callback(CHAIN_B, DESK_B, abi.encodeCall(IDwindleDesk.closeSale, (address(0), saleId)));
        }
    }

    function _callback(uint256 chainId, address desk, bytes memory payload) internal {
        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: chainId, recipient: desk, gasLimit: CALLBACK_GAS, payload: payload
            })
        );
    }
}
