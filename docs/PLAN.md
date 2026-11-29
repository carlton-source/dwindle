# Plan
Build window: 2026-11-05T12:00Z → 2026-12-05T20:00Z
Started: 2026-11-27T18:30Z
Deadline source: https://dorahacks.io/hackathon/reactive-omni-buildathon/detail (API `timeline_end` 1796500800; the page renders it in the viewer's timezone). Buffer: 10% of the window from `Started:` = 19.4 h. Freeze: 80% of the window or 48 h before the deadline, whichever is later.

| # | Milestone | When | Exit criteria (a stranger could check these) | Due | Status |
|---|---|---|---|---|---|
| M0 | Rigged | 10% | D-001 recorded; riskiest dependency spiked with evidence; a hello-world deployed to production; design direction locked before any UI code: the best interfaces in the category captured into `internal/design/bar/`, and `impeccable shape` run | 2026-11-28 13:51 UTC | done 2026-11-29 (late by ~21 h) |
| M1 | Walking skeleton | 40% | The deployed page places one real bid on Base Sepolia from a browser wallet and shows it decided on Lasna and settled on Base, all read from chain; the serial roll (signature component) renders real data, chosen from three variants | 2026-11-30 23:54 UTC | |
| M2 | Core claim | 65% | The thesis end to end with real data: a price that falls every second on both chains; a live burst on both chains that fills exactly the supply; every losing bid refunded on its own chain; the reclaim path shown working; the public serial audit passes | 2026-12-03 00:16 UTC | |
| M3 | UI pass | 75% | `impeccable critique` and `polish` findings fixed; motion pass done; `ui-audit.mjs` shows no FAIL lines on the deployed app; first screen scores 3 on benchmark's first-screen dimension against the best reference | 2026-12-03 19:37 UTC | |
| M4 | Proof surface | freeze | README proof section; every claim has a verified row in the claims table; latency report (single loop vs. burst, before and after batching); demo video under 3 min recorded on the finished UI; benchmark run | 2026-12-04 05:18 UTC | |
| M5 | Submitted | deadline − buffer | DoraHacks form submitted with the verbatim thesis, public repo, deployed addresses and full-loop tx hashes; preflight passed from a phone on cellular | 2026-12-05 00:39 UTC | |

## Work items (sprint profile)

### M0 · Rigged (remaining)
- [x] Build decision, research dossier, thesis + name — D-001, D-002, D-003
- [x] Riskiest dependency spiked: burst of 30 across two chains, cap 10 — E-2
- [x] Build rules, gates (frontend + contracts) green locally, CI written — D-004
- [x] GitHub repo created: https://github.com/carlton-source/dwindle (public, user's choice) and CI green on it — E-5
- [x] Hello-world deployed to production on Vercel: https://dwindle-weld.vercel.app serves the thesis h1 with JS disabled — E-6
- [x] Design bar: Legion, Echo, Zora, Art Blocks, Polymarket captured into `internal/design/bar/` (Christie's blocked automation); notes in `internal/design/bar/NOTES.md`
- [x] Design direction locked: The Uncut Sheet (D-007), direction contract in `.impeccable/surfaces/src-app-page-tsx.md`, token names in AGENTS.md; the CSS tokens land with the first M1 UI commit

### M1 · Walking skeleton
- [x] Contracts v1: `DwindleDesk` (per-second price, NFT lot per serial, escrow in a separate `DwindleVault`, reclaim after timeout, late fills voided, sale creation carried across by the book) and `DwindleBook` (one count per sale, duplicate guard, serial-numbered fills, sold-out closes both desks). 19 unit + fuzz tests and 4 invariants (256 runs × 500 calls) green; spike lint findings fixed — E-7
- [x] v1 deployed: DwindleBook 0xB03e7032bF382a7281F24Beaa48f42Ef2287ED52 (Lasna), DwindleDesk 0xC332F0D4205865ad1C5D777d3Eeb6A062df8B71B (Base Sepolia and Unichain Sepolia). Live loop: sale created on Base opened on both chains via Reactive; one bid per chain filled with serials 1 and 2, lots minted — E-8 (`docs/evidence/v1/loop-2026-11-29T10-48-45Z.md`)
- [x] Chain read layer: `src/lib/read-sale.ts` + `/api/sale/[saleId]`; home page prerendered from a real read ("Read from chain at …"), client polls every 2 s — E-9
- [x] The sheet (signature component), three variants on Sale No. 2's live data, dense press sheet chosen — D-010
- [ ] Browser-wallet bid on Base Sepolia from the deployed page. Done when a bid placed from the deployed URL shows decided → settled on screen, with links.

### M2 · Core claim
- [x] Per-second price live on both chains (contract formula, ticking on the page) — E-9
- [x] Batched settlement measured against one-per-bid: 7 callbacks instead of 30, Unichain worst case 12 s → 5 s — D-012, E-11
- [x] Sell-out closes the sale on both chains; late bids refused at the desk — E-11
- [x] Reclaim button on the page (contract path tested in E-7; UI built, not yet exercised with a real wallet)
- [ ] Reclaim demonstrated live: a bid left unsettled past its window, taken back on chain — done when a reclaim tx hash is in docs/evidence/
- [x] Public serial audit: `/audit/[saleId]` and `node contracts/script/audit.mjs <saleId>` (independent of the site) rebuild serials from Lasna's decisions and both chains' `ownerOf`; both PASS on Sale No. 4 (30/30) and Sale No. 5 — E-12
- [ ] Create-a-sale route (D-006): built (`/create` → `/sale/[saleId]`, waits while Reactive opens it); not yet exercised with a real wallet — done when a sale created from the deployed page opens on both chains
- [ ] Browser-wallet bid by a real person on the deployed page (from M1) — done when an outside wallet's bid shows decided → settled

### M3 · UI pass
- placeholder

### M4 · Proof surface
- placeholder

### M5 · Submitted
- placeholder

## Cut list
Things deliberately not being built. Each entry links the DECISIONS entry that cut it.
- (none yet)
