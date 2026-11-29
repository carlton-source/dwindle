#!/usr/bin/env bash
# Deploys Dwindle (VERSION, default v2): DwindleDesk on Base Sepolia and Unichain Sepolia, DwindleBook on Reactive Lasna.
# Usage (from contracts/): bash script/deploy.sh
# The book's address is predicted from the deployer's Lasna nonce and baked into both desks, so nothing may send a
# Lasna transaction from DEPLOYER while this runs.
set -euo pipefail
cd "$(dirname "$0")/.."
set -a; . ../.env; set +a

BASE_PROXY=0x476F44b11F5C942c58f4c8E3d0300E5710743585
UNI_PROXY=0x775c9B990ADe401060B78D0e98684eEf8d2466C1
DESK_FEE_RESERVE=${DESK_FEE_RESERVE:-0.02ether}
BOOK_LREACT=${BOOK_LREACT:-10ether}
VERSION=${VERSION:-v2}
OUT=../docs/evidence/$VERSION
mkdir -p "$OUT"

create() { # <rpc> <contract> <value> <args...>
  local rpc=$1 c=$2 v=$3; shift 3
  forge create "$c" --rpc-url "$rpc" --private-key "$DEPLOYER_PRIVATE_KEY" --value "$v" --broadcast --json \
    --constructor-args "$@" | jq -r '"\(.deployedTo) \(.transactionHash)"'
}

LASNA_NONCE=$(cast nonce "$DEPLOYER_ADDRESS" --rpc-url "$LASNA_RPC")
BOOK_PREDICTED=$(cast compute-address "$DEPLOYER_ADDRESS" --nonce "$LASNA_NONCE" | awk '{print $NF}')
echo "DwindleBook predicted on Lasna: $BOOK_PREDICTED (nonce $LASNA_NONCE)"

read -r DESK_BASE TX_BASE < <(create "$BASE_SEPOLIA_RPC" src/DwindleDesk.sol:DwindleDesk "$DESK_FEE_RESERVE" "$BASE_PROXY" "$BOOK_PREDICTED")
echo "DwindleDesk Base Sepolia:     $DESK_BASE ($TX_BASE)"
read -r DESK_UNI TX_UNI < <(create "$UNICHAIN_SEPOLIA_RPC" src/DwindleDesk.sol:DwindleDesk "$DESK_FEE_RESERVE" "$UNI_PROXY" "$BOOK_PREDICTED")
echo "DwindleDesk Unichain Sepolia: $DESK_UNI ($TX_UNI)"

NOW_NONCE=$(cast nonce "$DEPLOYER_ADDRESS" --rpc-url "$LASNA_RPC")
[ "$NOW_NONCE" = "$LASNA_NONCE" ] || { echo "Lasna nonce moved ($LASNA_NONCE -> $NOW_NONCE); desks point at the wrong book" >&2; exit 1; }

read -r BOOK TX_BOOK < <(create "$LASNA_RPC" src/DwindleBook.sol:DwindleBook "$BOOK_LREACT" 84532 "$DESK_BASE" 1301 "$DESK_UNI")
echo "DwindleBook Lasna:            $BOOK ($TX_BOOK)"
[ "$(echo "$BOOK" | tr A-F a-f)" = "$(echo "$BOOK_PREDICTED" | tr A-F a-f)" ] || { echo "address mismatch" >&2; exit 1; }

VAULT_BASE=$(cast call "$DESK_BASE" "VAULT()(address)" --rpc-url "$BASE_SEPOLIA_RPC")
VAULT_UNI=$(cast call "$DESK_UNI" "VAULT()(address)" --rpc-url "$UNICHAIN_SEPOLIA_RPC")

jq -n --arg at "$(date -u +%Y-%m-%dT%H:%M:%SZ)" --arg commit "$(git rev-parse --short HEAD)" \
  --arg book "$BOOK" --arg txBook "$TX_BOOK" \
  --arg base "$DESK_BASE" --arg txBase "$TX_BASE" --arg vBase "$VAULT_BASE" \
  --arg uni "$DESK_UNI" --arg txUni "$TX_UNI" --arg vUni "$VAULT_UNI" \
  '{deployedAt:$at, commit:$commit,
    book:{chainId:5318007, address:$book, tx:$txBook},
    deskBase:{chainId:84532, address:$base, vault:$vBase, tx:$txBase},
    deskUnichain:{chainId:1301, address:$uni, vault:$vUni, tx:$txUni}}' > "$OUT/deployment.json"
echo "wrote $OUT/deployment.json"
