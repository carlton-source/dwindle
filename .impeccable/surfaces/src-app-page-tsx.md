---
version: 1
slug: "src-app-page-tsx"
primary_target: "src/app/page.tsx"
related_targets: ["src/components/signature.tsx"]
---

# Live sale page

**Mode:** Operate. The visitor's job is to watch one two-chain sale, bid from Base Sepolia or Unichain Sepolia, and verify the result. Evaluators arrive cold and must see the claim and the on-chain loop within seconds.

**Audience and task:** bidders (connect wallet → pick chain → bid → see decided → settled with serial, or refunded); launch teams (create a sale on its own route); evaluators (read the sheet, open a tx, run the serial audit).

**Proof on the page:** the sheet's serials, each linked to its fill tx; per-bid "decided on Lasna" and "settled on chain" seconds; the audit line "serials 001–N: no gaps, no repeats".

**Constraints:** every value read from chain (no mocks); server-rendered last state labelled "as of"; mobile-first at 375 px; DESIGN-RULES.md wins conflicts; amounts as bigint wei.

**Open decisions:** how many notes the sheet shows when supply exceeds ~100 (paging vs. scaled sheet); create-a-sale lives on its own route in the same world.

## Direction contract

THESIS: The supply is one uncut sheet of numbered notes, and a serial is never printed twice. Refuses the launchpad default of a progress bar plus a card grid; progress is the sheet filling from both chains.

OWN-WORLD: Security-paper green-grey ground (#E8EEEA) with a fine guilloche underprint tint, intaglio green-black ink (#0F2A24) for text and shell, numbering-machine red (#C8102E) only for serials and the bid action, chain identity as fine-line underprint tints on sold notes (Base blue #1E6FD9, Unichain magenta #D4148C). Workhorse sans for UI, a tabular mono for every number. Hairline-ruled modules, no shadows.

STORY: The visitor sees the price falling this second, the sheet already part-filled from two chains, and one red action. They bid, watch their bid be decided on Lasna, then see their note stamped with its serial on their own chain, or their ETH come back. They believe the cap because the serials are contiguous and each links to its transaction.

FIRST VIEWPORT: Desktop: green-black top bar (Dwindle, Live sale / Create a sale / Serial audit, Lasna block, Connect wallet). Three columns: left, price now in large tabular mono with its per-second drop, a price line with the current point marked, sale facts; centre, the uncut sheet of notes (10 per row) with sold/remaining count, legend, audit line and the latest fills table (serial, chain, result, decided s, settled s, tx); right, the bid panel (chain segmented control, price of this second, red "Bid for 1 lot", refund and reclaim terms) and "your last bid" with its two moments. Phone: price, bid action, then the sheet at 5 per row, then the table.

FORM: Banknote security printing (the uncut press sheet and numbering machine), position 3 on the ordered list of seven. Raises: hairline-ruled dense modules (from high-density web); tabular column-aligned numerals as the page's spine (from datamatics); one exact sheet scale across pre-sale, live, sold-out and settled (from botanical folio); whole-note reflow (from character roster). seed:b3350169c5f717b1

Signature move: a note is "stamped" when its fill settles: the red serial is inked in with a short numbering-machine press (scale + ink spread, reduced-motion: instant), and the note takes its chain's underprint tint. Decided-but-not-settled notes show the serial in outline until the stamp lands.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
