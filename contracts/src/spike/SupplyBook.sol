// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

import {AbstractReactive} from "reactive-lib-omni/base/AbstractReactive.sol";
import {ISystemContract} from "reactive-lib-omni/interfaces/ISystemContract.sol";
import {IBidDesk} from "./BidDesk.sol";

/// @title SupplyBook (spike, Reactive Lasna)
/// @notice One supply, two chains. Watches BidPlaced on two BidDesks and decides every bid against a single global
/// count. Lasna executes react() calls one after another, so `sold` can never pass `CAP` whatever the arrival order.
/// @dev The spike's question: under a simultaneous burst on both chains, does every bid arrive exactly once and does
/// every callback land? Duplicate deliveries are detected and counted rather than trusted.
contract SupplyBook is AbstractReactive {
    uint256 public constant BID_TOPIC = uint256(keccak256("BidPlaced(uint256,address,uint256,uint256)"));
    /// @dev Whole relayer transaction gas; the Omni callback proxy keeps ~176.5k of it for itself.
    uint64 public constant CALLBACK_GAS = 600_000;

    uint256 public immutable CAP;
    uint256 public immutable CHAIN_A;
    address public immutable DESK_A;
    uint256 public immutable CHAIN_B;
    address public immutable DESK_B;

    uint256 public sold;
    uint256 public decided;
    uint256 public duplicates;
    mapping(bytes32 => bool) public processed;

    event Decision(
        uint256 indexed chainId,
        uint256 indexed bidId,
        bool filled,
        uint256 soldAfter,
        uint256 originBlock,
        uint256 originTxHash
    );
    event DuplicateLog(uint256 indexed chainId, uint256 indexed bidId, uint256 originTxHash, uint256 logIndex);

    error UnexpectedLog(uint256 chainId, address emitter, uint256 topic0);
    error BadConfig();

    constructor(uint256 cap_, uint256 chainA_, address deskA_, uint256 chainB_, address deskB_) payable {
        if (cap_ == 0 || deskA_ == address(0) || deskB_ == address(0) || chainA_ == chainB_) revert BadConfig();
        CAP = cap_;
        CHAIN_A = chainA_;
        DESK_A = deskA_;
        CHAIN_B = chainB_;
        DESK_B = deskB_;
        SYSTEM.subscribe(chainA_, deskA_, BID_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
        SYSTEM.subscribe(chainB_, deskB_, BID_TOPIC, REACTIVE_IGNORE, REACTIVE_IGNORE, REACTIVE_IGNORE);
    }

    function react(LogRecord calldata log_) external onlySystem {
        bool fromA = log_.chainId == CHAIN_A && log_.contractAddress == DESK_A;
        bool fromB = log_.chainId == CHAIN_B && log_.contractAddress == DESK_B;
        if ((!fromA && !fromB) || log_.topic0 != BID_TOPIC) {
            revert UnexpectedLog(log_.chainId, log_.contractAddress, log_.topic0);
        }
        uint256 bidId = log_.topic1;

        bytes32 key = keccak256(abi.encode(log_.chainId, log_.txHash, log_.logIndex));
        if (processed[key]) {
            ++duplicates;
            emit DuplicateLog(log_.chainId, bidId, log_.txHash, log_.logIndex);
            return;
        }
        processed[key] = true;
        ++decided;

        bool filled = sold < CAP;
        if (filled) ++sold;
        emit Decision(log_.chainId, bidId, filled, sold, log_.blockNumber, log_.txHash);

        // First argument is a placeholder: Reactive overwrites it with this contract's address.
        bytes memory payload = abi.encodeCall(IBidDesk.settle, (address(0), bidId, filled, sold));
        SYSTEM.requestCallbackV_1_0(
            ISystemContract.CallbackConfiguration_V_1_0({
                chainId: log_.chainId, recipient: log_.contractAddress, gasLimit: CALLBACK_GAS, payload: payload
            })
        );
    }

    function coverDebt() external {
        _coverDebt();
    }
}
