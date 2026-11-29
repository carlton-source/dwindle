# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Launch teams** selling a fixed supply (an edition, an allocation, tickets) to buyers on more than one chain at once, who today either pick one chain or split the supply per chain and leave units stranded. Their job: run one sale across chains without overselling and without a bridge or an operator in the middle.
- **Bidders** on Base Sepolia or Unichain Sepolia. Their job: buy a unit at the price of the second they bid, and know quickly and verifiably whether they got one, which one, or that their money came back.
- **Evaluators** (Reactive Omni Buildathon judges, the Reactive team) arrive with a few minutes and want to see the reactive transactions and callbacks on-chain and verify the claim in one click.

## Product Purpose

Dwindle sells one supply on two chains at once as a Dutch auction whose price falls every second. One reactive contract on Reactive Lasna holds the only count: every bid placed on either chain is decided against it, then filled with the next serial number (minting "Lot #n" on the bidder's own chain) or refunded on the chain it came from. Success: the two chains together never sell one unit more than the supply, and no bid stays locked.

## Positioning

Thesis, verbatim everywhere: *Never one unit too many: one supply sells on two chains at once, and every losing bid comes back on its own chain.*

The mechanism a neighbour can't copy without Reactive Omni: a single-state reactive contract acts as a shared ledger across chains, with ~1 s blocks and instant finality making a cross-chain count fair and fast. Without it, a multichain sale needs a bridge, a sequencer, or a supply split per chain.

## Operating Context

- Testnets only: Base Sepolia (84532, 200 ms blocks), Unichain Sepolia (1301, 1 s blocks), Reactive Lasna (5318007). Bidders connect a browser wallet on one of the two L2s.
- A bid's life has two separate moments: **decided on Lasna** (final in about a second) and **settled on its own chain** (seconds later; under a burst, callbacks arrive one by one per chain).
- Every number on the page is read from chain and links to its transaction or read. Explorers: lasna.reactscan.net, sepolia.basescan.org, sepolia.uniscan.xyz.
- Evaluation happens from a demo video under three minutes, the public repo and the live page.

## Capabilities and Constraints

- **Live sale page:** the current price falling each second, the supply remaining, the serial roll (units 1..N filling from both chains, each stamped with its chain and transaction), bid from a wallet on either chain, a bid's status from placed → decided → settled (filled with serial, or refunded), and reclaim of a bid left unsettled past a timeout.
- **Create a sale:** a launch team configures and starts a two-chain sale from the page (supply, start and floor price, decay per second, start time). Open technical decision: how a sale created on one chain is registered on the other and on Lasna (candidate: Reactive itself carries the creation event across).
- **Public serial audit:** anyone can check that fills across both chains carry serials exactly 1..sold, with no gaps or repeats.
- Units are ERC-721 lots, `tokenId` = serial, minted on the buyer's chain.
- Terminology: *supply*, *unit*, *lot / serial*, *bid*, *decided*, *settled*, *filled*, *refunded*, *reclaimed*, *sale*. Never "first come, first served": within one second, order is set by arrival on Lasna.
- Limits to state honestly: testnet only, no audit, trust in Reactive's callback delivery, our own wallets seed demo bids.

## Brand Commitments

- Name: **Dwindle** (the price dwindles every second; one supply dwindles from both chains).
- The thesis sentence above is fixed and used verbatim.
- The public repository is carlton-source/dwindle; the project is presented as Carlton's.

## Evidence on Hand

- Spike burst: 30 bids within 4 s against a supply of 10 → 10 filled, 20 refunded on their own chains, no duplicate decisions; every tx hash in `docs/evidence/spike/burst-2026-11-28T22-07-35Z.md`.
- Spike contracts at `0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1` on all three chains.
- No users, customers, testimonials or volume exist; never fabricate any. Demo bids come from our own wallets and are labelled so.

## Product Principles

1. **The chain is the source.** Nothing on screen is a guess or a mock; every value says where it came from.
2. **Show both moments.** "Decided" and "settled" are different facts, and the page never blurs them.
3. **Errors fail toward fewer, never more.** Any failure ends with a unit unsold or a bid returned, never an extra sale.
4. **Verifiable without trusting us.** The serial audit and the transaction links answer the skeptic directly.
5. **Seconds are the material.** The price, the decision and the settlement are all measured in seconds, and the page shows them that way.
