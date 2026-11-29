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

## D-008 · One light theme · 2026-11-29 · accepted
**Decision:** The app ships one light theme (security paper), no dark variant. The starter's `prefers-color-scheme: dark` token set was removed.
**Why:** The world is printed matter, read at a desk or on a phone in daylight. A second theme would need its own contrast pass for the guilloche, the underprints and the serial red, with no user need behind it. DESIGN-RULES §8 defines how a dark theme must be built if one is added; it doesn't require one.

## D-009 · Exception: sheet notes below 44 px on touch screens · 2026-11-29 · accepted
**Decision:** On phones and tablets the sheet shows 10 notes per row, so each sold-note link is about 31 × 40 px, under DESIGN-RULES §13's 44 px. All notes are above WCAG 2.2's 24 px minimum and not crowded (ui-audit: "0 under 24px and crowded").
**Why:** Showing the whole supply at once is the signature component's job (the claim is visible as one contiguous run of serials). Larger notes would push most of the sheet below the fold. Every sold note is also reachable at full size through the bids table, whose links are 44 × 44 px.

## D-010 · The sheet: dense press-sheet variant · 2026-11-29 · accepted
**Decision:** Of three variants rendered on Sale No. 2's live data (grid 10 × 10, dense 20 × 5, wide notes 5 across), the dense one ships: the whole supply in one view, each sold note carrying its chain letter (B/U) as well as its underprint, so chain is never colour-only.
**Evidence:** `internal/design/sheet-variants/` (all three, with the screenshot).

## D-011 · Read path · 2026-11-29 · accepted
**Decision:** Logs are read from publicnode for Base Sepolia and Unichain Sepolia (45k-block pages), and from Lasna's RPC in 9k pages. The home page server-renders the featured sale from a read cached for one minute and labelled with its read time; the client then polls `/api/sale/[saleId]` every 2 s.
**Why:** sepolia.base.org caps `eth_getLogs` at 200 blocks and sepolia.unichain.org at 1,000 (measured 2026-11-29). All three hosts send CORS headers.

## D-012 · Batched delivery on Reactive's Cron1, switched on only while needed · 2026-11-29 · accepted
**Context:** Under a burst, Reactive delivers callbacks to one chain one after another, about one per destination block. The spike's 15 Unichain settlements took up to 12 s (E-2).
**Decision:** v2 book: a bid settles immediately when nothing has gone to its chain in the current Lasna block (fast path). Otherwise its outcome is queued, the book subscribes to Cron1 (every Lasna block), and each tick sends one `settleBatch` callback per chain (up to 12 outcomes), then unsubscribes when the queues are empty. A later bid also carries the queue. Decisions and serials are final when made; only delivery is batched. Both contracts collect their external calls and make them after all state changes and events.
**Alternatives:** One callback per bid (v1: simple, slow under burst). A permanent Cron subscription (billed every block whether or not anything is queued; the docs advise switching it off).
**Consequences:** Single bids still settle in ~1–3 s. A 30-bid burst takes 7 callbacks, and Unichain's worst case drops from 12 s to 5 s (E-11). If ticks ever stopped, a later bid still carries the queue, and an undelivered bid stays reclaimable (fails toward fewer units sold).
**Evidence:** E-10, E-11. v1 (de7b19f) stays deployed as recorded in E-8.

## D-013 · Burst harness: sell-out closes the sale, so late bids are refused, not lost · 2026-11-29 · accepted
**Context:** The first two v2 bursts reported "missing" bids. Diagnosis: the book closes both desks at sell-out, so bids that land afterwards revert at the desk with `SaleNotActive` (correct behaviour: no ETH taken, gas only). It was first misread as Base dropping out-of-order nonces, and the harness was briefly changed to send per bidder in nonce order; that was reverted.
**Decision:** The harness reads every sent transaction's receipt and checks that each one either placed a bid or was refused after that chain's `SaleClosed`.

## D-014 · Read path v2: Lasna decisions + contract state, L2 logs only for a recent window · 2026-11-29 · accepted · supersedes D-011
**Context:** On 2026-11-29 publicnode's Unichain Sepolia RPC began returning "pruned history unavailable" for logs only ~11k blocks old (about 3 hours), so every page for a non-featured sale failed with "RPC Request failed". sepolia.unichain.org keeps history but caps getLogs at 1,000 blocks; thirdweb caps response size; ankr needs a key (E-14).
**Decision:** The read layer takes every bid of a sale from Reactive Lasna's `Decision` log (complete history: chain, bid id, serial, and the original bid tx hash). Each bid's current state comes from the desks' `bids()` via Multicall3 (no history needed). L2 logs are read only for a recent window (Base: 15k blocks on publicnode; Unichain: 3k blocks in 1,000-block pages on sepolia.unichain.org), for settlement hashes and timings. Older settled lots link to the lot's NFT page on the explorer instead of the settlement tx.
**Consequences:** Reads stay bounded as sales age. "Settled in N s" is shown only for recent bids.


## D-015 · Sale page: two columns, the price inside the buy panel · 2026-11-29 · accepted · amends D-007's layout
**Context:** The direction contract (D-007) drew three columns at desktop: sheet, price, buy. In the UI pass the price column was a narrow chart beside a panel that already showed the current price, and at 1024–1280 px the three columns squeezed the sheet below its 20-note row.
**Decision:** Two columns. Left: the sale (count, sheet, audit line, latest bids). Right, sticky: the buy panel with the live price, its decay and a "price so far" chart. The sold-out state replaces the buy panel with a closing summary and keeps any bid tracker below it.
**Why:** The sheet is the signature component and gets the width. Price and the bid action are read together, so they sit together. A critic pass suggested three columns again; not adopted for the reasons above.

## D-016 · The sheet: framed banknotes, ten to a row at every width · 2026-11-29 · accepted · supersedes D-010
**Context:** A critic pass on the D-010 dense sheet (20 × 5 on desktop) found it read as a spreadsheet or calendar: near-square grey cells, a sold note told from an unsold one only by a pale hatch, one letter and an 11 px serial. The create preview used a different scale again.
**Decision:** One `Sheet` component everywhere (live, sold out, opening, create preview), ten notes to a row at every width, so each note is landscape on desktop (about 78 × 44 px at 1440). Each note has a hairline frame (double once sold), its serial bottom-right, a fine-line guilloche underprint per chain (Base parallel waves, Unichain crossed waves, so chain is never colour-only), crop marks at the sheet corners, and a short last row left as trimmed paper. The connected bidder's own lot is outlined in ink.
**Consequences:** A 100-lot sale is 10 rows (about 450 px on desktop) instead of 5; the whole sheet still fits the first screen at 1440 × 900. D-009's phone exception (notes under 44 px, reachable full-size through the bids table) still applies.

## D-017 · Official chain marks, brand colours with jobs, no wallpaper · 2026-11-29 · accepted · amends D-007
**Context:** User review: the tiled guilloche background didn't look good, colour was underused, chains were shown as letters in boxes, and the site had the starter favicon.
**Decision:** Base and Unichain appear as their official marks (Base "The Square", Unichain icon; sources in CONTEXT.md) in the chain picker, chain counts, bid rows and opening lines; sheet notes keep letter + underprint (a logo at note size is noise). The chain tokens are the brand colours (#0000FF, #F50DB4), each with a job: the selected chain in the picker, a supply bar showing each chain's share of the one supply, sold-note underprints and chart ticks. Unichain pink is never used for small text (3.5:1 on paper). The tiled rosette background is removed; the rosette stays only as the seal on a passing audit. Favicon, SVG icon and Apple icon are a banknote on intaglio ink with a red serial block.
