# Decisions
Append-only. To change a decision, add a new entry that supersedes it.

## D-001 · Build "one supply, two chains" for Every Second Counts · 2026-11-28 · accepted
**Context:** Carlton's entry to the Reactive Omni Buildathon (deadline 2026-12-05T20:00Z). 193 entries already, clustered on stop-loss, recurring payments and AI risk sentinels.
**Decision:** A Dutch auction that sells one supply on Base Sepolia and Unichain Sepolia at once; the global count lives in one reactive contract on Reactive Lasna. Track: Every Second Counts.
**Alternatives:** Lending liquidity that follows utilisation (runner-up; neighbours in the gallery already do adjacent things, pools would be our own). A price mirror into Unichain Sepolia (useful, but a weak demo).
**Consequences:** The product depends on Reactive delivering every bid log exactly once and every callback landing; the burst spike tested exactly that. Revisit if a burst shows lost or duplicated deliveries.
**Evidence:** `internal/research/DOSSIER.md` §4–§7; spike `docs/evidence/spike/burst-2026-11-28T22-07-35Z.md` (E-2).

## D-002 · Name: Dwindle · 2026-11-29 · accepted
**Decision:** The project is called **Dwindle**: the price dwindles every second, and one supply dwindles from both chains.
**Collision search (2026-11-29):** none in this event's gallery (193 entries). GitHub uses are a tiling-window-manager layout term (Hyprland "dwindle"), a Telegram bot and a word game, all outside the category. npm `dwindle` is a geometry-simplification library. CoinGecko: no token. Web search "Dwindle" crypto / auction / DeFi: no product.
**Alternatives:** Unum (killed: "Unum xStock" tokenized stock, same category), Allot (generic), Tallis and Ebbtide (no link to the mechanic).

## D-003 · Thesis, and the scope it forces · 2026-11-29 · accepted
**Decision:** The claim, used verbatim everywhere: *Never one unit too many: one supply sells on two chains at once, and every losing bid comes back on its own chain.*
**Break test and consequences:**
1. "If a settlement callback never lands, the bid sits in escrow on a chain that can't decide alone." True of the spike. → **Required:** the bidder can reclaim an unsettled bid after a timeout. A fill that arrives after a reclaim is ignored, so the error only ever goes toward selling *fewer* units, never more.
2. "The cap is enforced on Lasna; the desks just believe the callback." True. → **Required:** every fill carries its unit serial (1..cap); a desk rejects any serial above the cap; a public audit (script + page) shows the serials across both chains are exactly 1..sold, with no gaps or repeats, so a judge can check it without trusting us. Trust in Reactive's callback delivery is stated as a limit in the README.
3. "Within one second, who bid first isn't decided by the bid: Base packs ~5 blocks per timestamp, and ties go by Lasna arrival order." True. → The claim never says "first come, first served"; the README explains the ordering.
4. "Under a burst, settlement took 12 s on Unichain." True. → The thesis makes no speed promise; latency is reported in the proof with burst vs. single-loop numbers, and batched settlement is the planned improvement.

## D-004 · Stack and pins · 2026-11-29 · accepted
**Decision:** Next.js 16.4.6 app at the repo root (from the hackathon starter), Foundry project in `contracts/`, sprint profile (one builder: work items in PLAN.md, small commits to main). Pins in AGENTS.md: Node 26 LTS, TypeScript 6.0.3, ESLint 9.39.5, solc 0.8.39, forge-std v1.17.0, reactive-lib-omni v0.1.0.
**Alternatives:** TypeScript 7.0.2 (rejected: typescript-eslint 8.74 peer range is `<6.1.0`). ESLint 10.16 (rejected: eslint-plugin-react, -import and -jsx-a11y peer ranges stop at ^9). Foundry 1.10.1 (not adopted mid-build: the spike and its gate behaviour were proven on 1.8.3; CI pins 1.8.3 so local and CI match).
**Consequences:** Revisit TypeScript and ESLint only if the lint plugins move.

## D-005 · The spike source is frozen and excluded from lint · 2026-11-29 · accepted
**Context:** `forge lint --deny warnings` finds six issues in `src/spike/BidDesk.sol` (two unsafe typecasts, two events after an external call, return-bomb on the refund call, a missing zero-address check).
**Decision:** `src/spike/` stays byte-for-byte the source of the deployed spike evidence and is excluded from lint (`[lint] ignore` in foundry.toml). The real contracts fix all six and lint with `--deny warnings`; that is an M1 acceptance item.
**Alternatives:** Editing the spike (rejected: the evidence would no longer match its source).

## D-006 · Product scope: NFT lot per serial, and a create-a-sale route · 2026-11-29 · accepted
**Decision:** Primary users are launch teams and bidders. One unit is an ERC-721 lot, `tokenId` = serial, minted on the buyer's chain. The app has a live sale page and a create-a-sale route (user's choice: "both").
**Consequences:** Creating a sale must register it on both chains and on Lasna. The candidate design is that Reactive carries the creation event across, decided in contracts v1. The serials become visible on explorers, which strengthens the public audit (D-003 §2). Recorded in PRODUCT.md.

## D-007 · Visual direction: The Uncut Sheet · 2026-11-29 · accepted
**Decision:** The live sale page is built in the banknote security-printing world: the supply is an uncut sheet of numbered notes, with numbering-machine red serials and chain underprint tints. Code-led, Operate mode. The direction contract is in `.impeccable/surfaces/src-app-page-tsx.md` (seed:b3350169c5f717b1).
**Why:** The user delegated the choice ("the one you think will win"). The sheet makes the thesis visible as the signature object (contiguous serials, each linked to its tx). It reads as a working sale for the Usefulness and Craft criteria, and it is distinct from every launchpad in `internal/design/bar/`. The latency story lives inside it as "decided" and "settled" seconds.
**Alternatives:** Flower-Auction Clock (a dial competes with the readable price), Interchange Map (shows the loop but reads as infrastructure, not a sale), Two-Column Score (needs a legend), and the category standard.

