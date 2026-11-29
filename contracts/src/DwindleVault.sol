// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @title DwindleVault
/// @notice Holds every wei that belongs to bidders or sellers, apart from the desk. The Reactive callback proxy
/// collects callback fees from the desk's own balance through `pay()`; keeping escrow here means a fee can never
/// be paid out of a bidder's money, whatever the desk's fee reserve does.
contract DwindleVault {
    address public immutable DESK;

    error NotDesk();

    constructor() {
        DESK = msg.sender;
    }

    receive() external payable {
        if (msg.sender != DESK) revert NotDesk();
    }

    /// @notice Sends `amount` to `to` with a gas cap and without copying return data (no return-data bomb).
    /// @return ok False when the recipient refused the transfer; the funds then stay here.
    function release(address to, uint256 amount, uint256 gasLimit) external returns (bool ok) {
        if (msg.sender != DESK) revert NotDesk();
        assembly ("memory-safe") {
            ok := call(gasLimit, to, amount, 0, 0, 0, 0)
        }
    }
}
