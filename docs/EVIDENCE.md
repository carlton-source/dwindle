# Evidence
Every public claim, and the proof behind it. Proofs are append-only. Claims are re-checked
against live state before anything is published.

## Claims
| # | Claim (verbatim) | Appears in | Proof | Status | Checked |
|---|---|---|---|---|---|
| C-1 | Never one unit too many: one supply sells on two chains at once, and every losing bid comes back on its own chain. | site h1 (`src/lib/site.json`), AGENTS.md; later README h1, repo description, form, video close | E-2 shows the count and refunds in the spike. Missing for the full claim: the reclaim path and the public serial audit (D-003), and the per-second price in the real build. | unverified | 2026-11-29 |
| C-2 | Bids arrive on Base Sepolia and Unichain Sepolia. One reactive contract on Reactive Lasna counts every unit, so each bid is filled with the next serial number or refunded on the chain it came from. | site lede (`src/lib/site.json`) | E-2: 30 bids, 10 filled with soldAfter 1..10, 20 refunded on their own chains | verified (spike) | 2026-11-29 |
| C-3 | 30 bids sent within 4 seconds, 15 on each chain, against a supply of 10: 10 filled, 20 refunded on the chain they came from, no bid decided twice. | README "What exists today" | E-2 | verified | 2026-11-29 |

## Proofs
| # | Date | Claim | Proof | Commit |
|---|---|---|---|---|
| E-1 | 2026-11-28 | Spike deployed: SupplyBook on Reactive Lasna, BidDesk on Base Sepolia and Unichain Sepolia, all at 0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1 (deployer nonce 0 on each chain) | [Lasna](https://lasna.reactscan.net/address/0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1) · [Base Sepolia](https://sepolia.basescan.org/address/0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1) · [Unichain Sepolia](https://sepolia.uniscan.xyz/address/0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1) · `docs/evidence/spike/deployment.json` | first commit |
| E-2 | 2026-11-28 | Burst: 30 bids fired within 4 s (15 per chain) against cap 10 → 30 decided exactly once, 0 duplicates, 10 filled (Base 2, Unichain 8), 20 refunded on their own chains, 0 ignored settlements, escrow empty. Latency p50 4 s, max 12 s (Unichain callbacks arrive one per block under burst); a single Base loop 1 s. | `docs/evidence/spike/burst-2026-11-28T22-07-35Z.md` (every origin / Lasna / settlement tx hash) and `.json` | first commit |
| E-3 | 2026-11-29 | Frontend starter passes the first-screen audit with no FAIL lines (one WARN: the thesis wraps to 6 lines at 375 px) | `internal/design/audit/rig/` screenshots (gitignored); re-run `node scripts/ui-audit.mjs` | first commit |
| E-4 | 2026-11-29 | Gates green locally: `npm run lint` (0 warnings) · `npm run typecheck` · `npm run build`; `forge fmt --check` · `forge lint --deny warnings` · `forge build --sizes` · `forge test` (9 passed) | command output, this session | first commit |
| E-5 | 2026-11-29 | CI green on the first push: frontend gate + gitleaks over full history, and the contract gate (fmt, lint --deny warnings, build, test) | [run 46250656244](https://github.com/carlton-source/dwindle/actions/runs/46250656244) | 7f19973 |
| E-6 | 2026-11-29 | Production deploy on Vercel (Carlton's account, Git-connected): the HTML without JS carries the thesis h1, meta description and og/twitter tags; og:image returns 200 image/png; unknown paths return 404; `ui-audit.mjs` on production shows no FAIL lines (WARN: thesis wraps to 6 lines at 375 px) | https://dwindle-weld.vercel.app · screenshots in `internal/design/audit/m0-prod/` (gitignored) | ed15f9a |
