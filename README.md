# Dwindle

Never one unit too many: one supply sells on two chains at once, and every losing bid comes back on its own chain.

**Status: in development for the [Reactive Omni Buildathon](https://dorahacks.io/hackathon/reactive-omni-buildathon/detail), track Every Second Counts.** This README becomes the proof surface before submission. Until then, the only result we claim is the spike below.

## What exists today

A spike that tests the core mechanism on public testnets: bid desks on Base Sepolia and Unichain Sepolia, and one reactive contract on Reactive Lasna that holds the only count.

- 30 bids sent within 4 seconds, 15 on each chain, against a supply of 10: 10 filled, 20 refunded on the chain they came from, no bid decided twice. Every transaction hash is in [`docs/evidence/spike/burst-2026-11-28T22-07-35Z.md`](docs/evidence/spike/burst-2026-11-28T22-07-35Z.md).
- Contracts: [`contracts/src/spike/`](contracts/src/spike/), deployed at `0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1` on all three chains ([Lasna](https://lasna.reactscan.net/address/0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1), [Base Sepolia](https://sepolia.basescan.org/address/0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1), [Unichain Sepolia](https://sepolia.uniscan.xyz/address/0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1)).

Not built yet: the falling price, the reclaim path, batched settlement, the public serial audit and the live page. See [`docs/PLAN.md`](docs/PLAN.md).

## Run it

```bash
npm ci && npm run dev                                  # the app (Node 26)
cd contracts && forge test -vv                         # the contracts (Foundry 1.8.3)
node script/spike/burst.mjs 15                         # re-run the burst (needs a funded .env; see .env.example)
```
