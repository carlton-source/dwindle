# State
_Last verified: 2026-11-29 ~10:30 UTC at the foundation commit_

**Thesis:** Never one unit too many: one supply sells on two chains at once, and every losing bid comes back on its own chain.
**Milestone:** M0 · Rigged, done 2026-11-29 → **M1 · Walking skeleton** (checkpoint 2026-11-30 23:54 UTC) · **Deadline:** 2026-12-05 20:00 UTC (time left: the clock line)
**Next action:** M1 contracts v1 (high effort): DwindleDesk (per-second price, NFT lot per serial, reclaim after timeout, the six spike lint fixes) and DwindleBook (global count, duplicate guard, serial-numbered fills, sale creation carried across by Reactive), per `docs/PLAN.md` M1.
**Blocked on:** nothing.

## Works (verified this session)
| Capability | Verified by | Evidence |
|---|---|---|
| Frontend gate: lint (0 warnings), typecheck, build | ran `npm run lint`, `npm run typecheck`, `npm run build` | E-4 |
| Contract gate: fmt, lint `--deny warnings`, build, 9 tests | ran in `contracts/` | E-4 |
| First screen (starter) passes `ui-audit.mjs`, no FAIL | starter self-test on localhost | E-3 |
| Spike: one count on Lasna decides bids from two chains, no oversell under a 30-bid burst | burst harness 2026-11-28, all 7 checks | E-2 |

## Deployed
| What | Network | Address / URL | Last checked |
|---|---|---|---|
| Spike SupplyBook (frozen) | Reactive Lasna 5318007 | 0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1 (cap 10, sold 10 — spent) | 2026-11-28 |
| Spike BidDesk (frozen) | Base Sepolia 84532 | 0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1 | 2026-11-28 |
| Spike BidDesk (frozen) | Unichain Sepolia 1301 | 0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1 | 2026-11-28 |
| Repo | GitHub | https://github.com/carlton-source/dwindle (public) · CI green (E-5) | 2026-11-29 |
| Web app (starter floor, placeholder signature) | Vercel production, auto-deploys from main | https://dwindle-weld.vercel.app | 2026-11-29 |

Balances (2026-11-28, deployer): ~47.4 lREACT on Lasna, ~0.24 ETH on each of Base / Unichain Sepolia, ~0.2 ETH on Sepolia.

## Broken or unverified
- The thesis wraps to 6 lines at 375 px (ui-audit WARN); fix in the UI pass.

## Claims not yet verified
- C-1 (the thesis) — needs the real contracts' reclaim path and public serial audit (D-003), then a live burst. The repo is public by the user's choice; the README frames the thesis as the goal and claims only the spike (C-3). Don't promote the site until C-1 is verified.

## Open questions
- Can one build enter two tracks? (organizers; not blocking)
- Does Omni have a per-block Cron event to trigger batched settlement? (read the docs at M2)
