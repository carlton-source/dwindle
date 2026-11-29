#!/usr/bin/env bash
# Spike deploy: BidDesk on Base Sepolia + Unichain Sepolia, SupplyBook on Reactive Lasna.
# Usage (from contracts/): bash script/spike/deploy.sh [cap]
# SupplyBook's address is predicted from the deployer's Lasna nonce and baked into both desks, so nothing may send a
# Lasna transaction from DEPLOYER while this runs.
set -euo pipefail
cd "$(dirname "$0")/../.."
set -a; . ../.env; set +a

CAP=${1:-10}
BASE_PROXY=0x476F44b11F5C942c58f4c8E3d0300E5710743585
UNI_PROXY=0x775c9B990ADe401060B78D0e98684eEf8d2466C1
DESK_FEE_RESERVE=0.02ether
BOOK_LREACT=5ether
OUT=../docs/evidence/spike
mkdir -p "$OUT"

create() { # <rpc> <contract> <value> <args...>
  local rpc=$1 c=$2 v=$3; shift 3
  forge create "$c" --rpc-url "$rpc" --private-key "$DEPLOYER_PRIVATE_KEY" --value "$v" --broadcast --json \
    --constructor-args "$@" | jq -r '.deployedTo'
}

LASNA_NONCE=$(cast nonce "$DEPLOYER_ADDRESS" --rpc-url "$LASNA_RPC")
BOOK_PREDICTED=$(cast compute-address "$DEPLOYER_ADDRESS" --nonce "$LASNA_NONCE" | awk '{print $NF}')
echo "SupplyBook predicted on Lasna: $BOOK_PREDICTED (nonce $LASNA_NONCE)"

DESK_BASE=$(create "$BASE_SEPOLIA_RPC" src/spike/BidDesk.sol:BidDesk "$DESK_FEE_RESERVE" "$BASE_PROXY" "$BOOK_PREDICTED")
echo "BidDesk Base Sepolia:     $DESK_BASE"
DESK_UNI=$(create "$UNICHAIN_SEPOLIA_RPC" src/spike/BidDesk.sol:BidDesk "$DESK_FEE_RESERVE" "$UNI_PROXY" "$BOOK_PREDICTED")
echo "BidDesk Unichain Sepolia: $DESK_UNI"

NOW_NONCE=$(cast nonce "$DEPLOYER_ADDRESS" --rpc-url "$LASNA_RPC")
[ "$NOW_NONCE" = "$LASNA_NONCE" ] || { echo "Lasna nonce moved ($LASNA_NONCE -> $NOW_NONCE); desks point at the wrong book" >&2; exit 1; }

BOOK=$(create "$LASNA_RPC" src/spike/SupplyBook.sol:SupplyBook "$BOOK_LREACT" "$CAP" 84532 "$DESK_BASE" 1301 "$DESK_UNI")
echo "SupplyBook Lasna:         $BOOK"
[ "$(echo "$BOOK" | tr A-F a-f)" = "$(echo "$BOOK_PREDICTED" | tr A-F a-f)" ] || { echo "address mismatch" >&2; exit 1; }

jq -n --arg book "$BOOK" --arg base "$DESK_BASE" --arg uni "$DESK_UNI" --argjson cap "$CAP" \
  --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
  '{deployedAt:$at, cap:$cap, supplyBook:{chainId:5318007,address:$book},
    bidDeskBase:{chainId:84532,address:$base}, bidDeskUnichain:{chainId:1301,address:$uni}}' > "$OUT/deployment.json"
echo "wrote $OUT/deployment.json"
