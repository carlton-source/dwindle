# Plan
Build window: 2026-11-05T12:00Z → 2026-12-05T20:00Z
Started: 2026-11-27T18:30Z
Deadline source: https://dorahacks.io/hackathon/reactive-omni-buildathon/detail (API `timeline_end` 1796500800; the page renders it in the viewer's timezone). Buffer: 10% of the window from `Started:` = 19.4 h. Freeze: 80% of the window or 48 h before the deadline, whichever is later.

| # | Milestone | When | Exit criteria (a stranger could check these) | Due | Status |
|---|---|---|---|---|---|
| M0 | Rigged | 10% | D-001 recorded; riskiest dependency spiked with evidence; a hello-world deployed to production; design direction locked before any UI code: the best interfaces in the category captured into `internal/design/bar/`, and `impeccable shape` run | 2026-11-28 13:51 UTC | **late**: decision, thesis, spike, rules, gates done; production deploy and design direction open |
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
- [ ] GitHub repo created (visibility per the user) and CI green on it — done when the Actions run for the first commit is green
- [ ] Hello-world deployed to production on Vercel — done when the production URL serves the thesis h1 with JS disabled
- [ ] Design bar: 3–5 best-in-class auction / launch / settlement interfaces captured into `internal/design/bar/` with `ui-audit.mjs` — done when the screenshots exist
- [ ] Design direction locked: `impeccable shape`, tokens named in `globals.css` and listed in AGENTS.md — done when tokens are committed

### M1 · Walking skeleton
- [ ] Contracts v1 (high effort): `DwindleDesk` (L2) with a per-second price curve computed from `block.timestamp`, excess refunded at bid time, settlement carrying the unit serial, a reclaim after timeout, and the six lint findings from the spike fixed; `DwindleBook` (Lasna) with the global count, duplicate guard, and serial-numbered fills. Done when `forge test` covers every failure path in AGENTS.md rule 5 and the contract gate is green.
- [ ] Deploy v1 to Lasna + Base Sepolia + Unichain Sepolia; addresses in `docs/evidence/` and CONTEXT. Done when one scripted bid on each chain completes the loop with hashes captured.
- [ ] Chain read layer for the app (server-rendered last state + live updates), every value linked to its tx or read. Done when the page renders the book's `sold`/cap from Lasna with JS disabled.
- [ ] Serial roll, three variants on real data; keep the strongest. Done when the chosen variant is committed and the other two are in `internal/design/`.
- [ ] Browser-wallet bid on Base Sepolia from the deployed page. Done when a bid placed from the deployed URL shows decided → settled on screen, with links.

### M2 · Core claim
- placeholder: per-second price live on both chains · batched settlement measured vs. one-per-bid · public serial audit (script + page) · reclaim demonstrated · live burst from the page

### M3 · UI pass
- placeholder

### M4 · Proof surface
- placeholder

### M5 · Submitted
- placeholder

## Cut list
Things deliberately not being built. Each entry links the DECISIONS entry that cut it.
- (none yet)
