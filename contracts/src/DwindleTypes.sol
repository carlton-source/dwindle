// SPDX-License-Identifier: MIT
pragma solidity ^0.8.29;

/// @notice Parameters of one sale. Identical on both chains: the origin desk emits them and the book copies them
/// to the other desk, so both desks compute the same price for the same second.
struct SaleParams {
    uint256 supply; // units in the sale, 1..MAX_SUPPLY
    uint256 startPrice; // wei, the price at startTime
    uint256 floorPrice; // wei, the price never drops below this
    uint256 decayPerSecond; // wei the price falls each second
    uint256 startTime; // unix seconds; bids before it are refused
    uint256 reclaimAfter; // seconds after a bid before its owner may take it back if it is still unsettled
}

library DwindlePrice {
    uint256 internal constant MAX_SUPPLY = 1_000_000;
    uint256 internal constant MIN_RECLAIM = 5 minutes;
    uint256 internal constant MAX_RECLAIM = 1 days;

    error BadParams();

    /// @notice Dutch price at `t`: falls by `decayPerSecond` each second from `startPrice`, never below `floorPrice`.
    function priceAtTime(SaleParams memory p, uint256 t) internal pure returns (uint256) {
        if (t <= p.startTime) return p.startPrice;
        uint256 elapsed = t - p.startTime;
        uint256 drop = p.startPrice - p.floorPrice;
        // elapsed * decay could overflow only for absurd inputs; cap via division first.
        if (elapsed >= drop / p.decayPerSecond + 1) return p.floorPrice;
        uint256 fall = elapsed * p.decayPerSecond;
        return fall >= drop ? p.floorPrice : p.startPrice - fall;
    }

    function validate(SaleParams memory p) internal pure {
        if (
            p.supply == 0 || p.supply > MAX_SUPPLY || p.floorPrice == 0 || p.startPrice < p.floorPrice
                || p.decayPerSecond == 0 || p.reclaimAfter < MIN_RECLAIM || p.reclaimAfter > MAX_RECLAIM
        ) revert BadParams();
    }
}
