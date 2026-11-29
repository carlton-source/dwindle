# Dwindle

**Never one unit too many: one supply sells on two chains at once, and every losing bid comes back on its own chain.**

[![CI](https://github.com/carlton-source/dwindle/actions/workflows/ci.yml/badge.svg)](https://github.com/carlton-source/dwindle/actions/workflows/ci.yml)
[![Contract tests: 33, 4 invariants](https://img.shields.io/badge/contract%20tests-33%20incl.%204%20invariants-0f2a24)](contracts/test)
[![Live sale](https://img.shields.io/badge/live%20sale-dwindle--weld.vercel.app-c8102e)](https://dwindle-weld.vercel.app)
[![Reactive Lasna](https://img.shields.io/badge/Reactive%20Lasna-DwindleBook-0f2a24)](https://lasna.reactscan.net/address/0x9074B3BBfBF845f1Bd8083abaAdf3620B9292482)

[Live sale](https://dwindle-weld.vercel.app) · [Serial audit](https://dwindle-weld.vercel.app/audit/0xe260a9e4c2a075b3833d52142417d79e58850440d7a74e86dc681837b490990a) · [How it works](https://dwindle-weld.vercel.app/#how-it-works) · [Verify it yourself](#verify-without-trusting-this-readme) · [Run it](#run-it)

[![The live sale: one sheet of 100 numbered lots, sold from Base Sepolia and Unichain Sepolia](docs/media/live-sale.png)](https://dwindle-weld.vercel.app)

A limited drop sold on two chains has a counting problem. Each chain only sees its own bids, so two buyers on two chains can both take "the last one" in the same second. The usual fixes give something up: a bridge or a sequencer in the middle, a supply split per chain that leaves one side sold out while the other still has stock, or an operator who reconciles afterwards and refunds by hand.

Dwindle keeps **one count for both chains in one reactive contract on Reactive Lasna**. A Dutch auction runs on Base Sepolia and Unichain Sepolia, and its price falls every second. Bids are held on their own chain, and each bid's log is delivered to the reactive contract, which hands out serials 1, 2, 3… in the order it sees them. When the count reaches the supply, every later bid is refunded. Each answer goes back by callback to the chain the bid came from, as a minted lot (ERC-721, serial in the token id) or a refund. Nothing is bridged, and no operator decides.

## Proof: nothing here is a mockup

Everything below is on public testnets right now. The page reads every number from the chains and links each one to the transaction it came from. Bids marked *demo* come from the project's own wallets.

| What | Where |
| --- | --- |
| The live sale (Sale No. 5, 100 lots) | [dwindle-weld.vercel.app](https://dwindle-weld.vercel.app) |
| DwindleBook, the one count | [`0x9074…2482` on Reactive Lasna](https://lasna.reactscan.net/address/0x9074B3BBfBF845f1Bd8083abaAdf3620B9292482) |
| DwindleDesk, bids, mints and refunds | [`0x723e…DDc3` on Base Sepolia](https://sepolia.basescan.org/address/0x723eD1731767F151cF83d1fd090CbCA18d03DDc3) · [same address on Unichain Sepolia](https://sepolia.uniscan.xyz/address/0x723eD1731767F151cF83d1fd090CbCA18d03DDc3) |
| A sale that sold out, audited serial by serial | [Sale No. 3 audit](https://dwindle-weld.vercel.app/audit/0xe260a9e4c2a075b3833d52142417d79e58850440d7a74e86dc681837b490990a) |
| CI: frontend gate, contract gate, secret scan | [GitHub Actions](https://github.com/carlton-source/dwindle/actions/workflows/ci.yml) |

**What has been shown, with the record for each:**

- **A sell-out under a burst.** 30 bids fired at once, 15 per chain, at a 10-lot sale. Exactly 10 were filled, serials 001–010, each on one chain. 9 were refunded on the chain they came from. 11 reached a desk after the sale had sold out and were refused there, with no ETH taken. [Every transaction](docs/evidence/v2/burst-2026-11-29T11-30-01Z.md).
- **The race for the last lot,** from that burst: a Unichain bid got No. 010 in Lasna block 9,532,398 and was minted on Unichain 4 s after its bid. A Base bid was decided one Lasna block later as a refund, and its ETH was back on Base 1 s after the bid. [Drawn on the homepage](https://dwindle-weld.vercel.app/#how-it-works).
- **Batched delivery.** Under a 30-bid burst, the reactive contract settled everything in 7 callbacks instead of 30. Unichain's slowest settlement fell from 12 s to 5 s. It subscribes to Reactive's Cron1 only while a queue is waiting. [Record](docs/evidence/v2/burst-2026-11-29T11-30-58Z.md).
- **The way out if Reactive stalls.** A deliberately underfunded reactive contract stopped deciding mid-sale. A reclaim before the window reverted `TooEarly`; after it, [the bidder took the ETH back on Base Sepolia](https://sepolia.basescan.org/tx/0xe06af0135e4276cff7daec46f3e3d727b3bbad19277d06a6b303c43fa1783eba). A fill that arrives after a reclaim is voided, so the count can only fall short, never over. [Record](docs/evidence/stall-demo/reclaim-2026-11-29.md).
- **The contracts under random interleavings.** 33 tests, including four invariants over 256 runs × 500 random calls (bids on either chain, out-of-order, duplicate and late delivery, reclaims, Cron ticks):
  - the count never passes the supply;
  - no serial exists on both chains;
  - minted lots equal filled bids;
  - every vault holds exactly what it owes.

  [`contracts/test`](contracts/test).
- **The page itself.** A bid clicked on the live page, with a scripted browser wallet holding one of the project's test keys, minted Lot 013 on Base 9.6 s after the click. Real transactions; the wallet window was scripted, not a person's MetaMask.

The full log of proofs is [`docs/EVIDENCE.md`](docs/EVIDENCE.md), and the raw captures are in [`docs/evidence/`](docs/evidence/). Each claim in this README has a row in its claims table.

## Verify without trusting this README

No wallet and no keys needed. With [Foundry's `cast`](https://getfoundry.sh):

```bash
SALE=0xe260a9e4c2a075b3833d52142417d79e58850440d7a74e86dc681837b490990a   # Sale No. 3

# 1. The one count, on Reactive Lasna: supply 10, sold 10, closed.
cast call 0x9074B3BBfBF845f1Bd8083abaAdf3620B9292482 \
  "books(uint256)(uint256,uint256,uint64,uint256,bool)" $SALE --rpc-url https://lasna-rpc.rnk.dev/

# 2. Lot No. 010 of Sale No. 3 (token 3000010) exists on Unichain Sepolia, owned by its bidder...
cast call 0x723eD1731767F151cF83d1fd090CbCA18d03DDc3 "ownerOf(uint256)(address)" 3000010 --rpc-url https://sepolia.unichain.org
#    ...and does not exist on Base Sepolia (reverts), and No. 011 exists nowhere.
cast call 0x723eD1731767F151cF83d1fd090CbCA18d03DDc3 "ownerOf(uint256)(address)" 3000010 --rpc-url https://sepolia.base.org
```

The whole sale, every serial checked against both chains (about 10 s):

```bash
git clone https://github.com/carlton-source/dwindle && cd dwindle && npm ci
node contracts/script/audit.mjs 0xe260a9e4c2a075b3833d52142417d79e58850440d7a74e86dc681837b490990a
# PASS  every serial decided once, on at most one chain, owned by its bidder; nothing past the count
```

## How it works

[![The race for the last lot of Sale No. 3, as a sequence diagram across Base Sepolia, Reactive Lasna and Unichain Sepolia](docs/media/race-for-the-last-lot.png)](https://dwindle-weld.vercel.app/#how-it-works)

```text
Base Sepolia                    Reactive Lasna                    Unichain Sepolia
DwindleDesk                     DwindleBook (the one count)       DwindleDesk
  bid() holds ETH, emits  ───►  react(): next serial or refund ◄───  bid() holds ETH, emits
  BidPlaced                     (fast path, or queued and          BidPlaced
                                 batched on Cron1 ticks)
  settleBatch(): mint lot ◄───  callback to the bid's own chain ───►  settleBatch(): mint lot
  or refund; reclaim()                                               or refund; reclaim()
  after the window                                                   after the window
```

The Reactive Network is what makes this work, not a convenience:

- **One count.** [The subscriptions](https://github.com/carlton-source/dwindle/blob/654a7789ef05f69089c787aab6a04084ecb5e817/contracts/src/DwindleBook.sol#L89-L92) to both desks' events, and [the count itself](https://github.com/carlton-source/dwindle/blob/654a7789ef05f69089c787aab6a04084ecb5e817/contracts/src/DwindleBook.sol#L169-L179): `filled = sold < supply; serial = ++sold`. Without a contract that reacts to both chains' logs, the two desks would need a bridge or an off-chain sequencer to share it.
- **Callbacks home.** [Cron1 batching and the callbacks](https://github.com/carlton-source/dwindle/blob/654a7789ef05f69089c787aab6a04084ecb5e817/contracts/src/DwindleBook.sol#L255-L280) carry each answer back to its chain, where [the desk accepts a settlement only from the callback proxy on behalf of this book](https://github.com/carlton-source/dwindle/blob/654a7789ef05f69089c787aab6a04084ecb5e817/contracts/src/DwindleDesk.sol#L202-L235).
- **Every second counts.** The price is a function of the block timestamp, `startPrice − decay × seconds`, down to a floor. You pay the price of the second your bid lands, and anything sent above it comes back in the same transaction ([`bid()`](https://github.com/carlton-source/dwindle/blob/654a7789ef05f69089c787aab6a04084ecb5e817/contracts/src/DwindleDesk.sol#L185-L199)). Reclaim windows are measured in seconds too, never in blocks.

Design decisions and the reasons for them are in [`docs/DECISIONS.md`](docs/DECISIONS.md).

## Run it

```bash
git clone --recurse-submodules https://github.com/carlton-source/dwindle && cd dwindle
npm ci && npm run dev                       # the app, reading the live testnet contracts (Node 26)
cd contracts && forge test                  # 33 tests, no keys, no network (Foundry 1.8.3; the invariants take ~2 min)
```

Deploying your own set, or re-running the bursts, needs funded testnet keys in `.env` (see [`.env.example`](.env.example)) and `contracts/script/deploy.sh`.

## Limits

- **Testnet only, unaudited.** Base Sepolia, Unichain Sepolia and Reactive Lasna. No real money has touched these contracts.
- **The reactive contract must stay funded.** A contract in debt to Reactive receives no events, and events it missed are not replayed. Bids then stay undecided until their bidders reclaim them. This fails toward fewer lots sold, never more, but it's a liveness dependency.
- **Two chains, fixed at deployment.** The book is wired to one desk on each of two chains. More chains means a new deployment.
- **Wallet testing:** the bid, refund and create flows were run through the page with a scripted EIP-1193 wallet holding a project key, not by a person in MetaMask.
- **Bids on the live sale are ours.** The page labels every bid from the project's wallets as *demo*.
- **Public RPCs.** Settlement links and timings come from a recent window of L2 logs, because public RPCs prune or cap old logs. Older lots link to their NFT page instead of their settlement transaction.
