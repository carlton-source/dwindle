# State
_Last verified: 2026-11-29 ~11:10 UTC at 656cdbc_

**Thesis:** Never one unit too many: one supply sells on two chains at once, and every losing bid comes back on its own chain.
**Milestone:** M0 · Rigged, done 2026-11-29 → **M1 · Walking skeleton** (checkpoint 2026-11-30 23:54 UTC) · **Deadline:** 2026-12-05 20:00 UTC (time left: the clock line)
**Next action:** a real browser-wallet bid on https://dwindle-weld.vercel.app (last M1 item; needs a person with a wallet holding Base Sepolia or Unichain Sepolia ETH), then M2: reclaim button, batched settlement, public serial audit page, create-a-sale route.
**Blocked on:** the user, for the wallet bid (no browser wallet in automation).

## Works (verified this session)
| Capability | Verified by | Evidence |
|---|---|---|
| Frontend gate: lint (0 warnings), typecheck, build | ran `npm run lint`, `npm run typecheck`, `npm run build` | E-4 |
| Contract gate: fmt, lint `--deny warnings`, build, 9 tests | ran in `contracts/` | E-4 |
| First screen (starter) passes `ui-audit.mjs`, no FAIL | starter self-test on localhost | E-3 |
| Spike: one count on Lasna decides bids from two chains, no oversell under a 30-bid burst | burst harness 2026-11-28, all 7 checks | E-2 |
| v1 contracts: 29 tests incl. 4 invariants (128k random calls) | `forge test` | E-7 |
| v1 live loop: sale opens on both chains via Reactive; bids on each chain fill serials 1 and 2 | `node script/v1-loop.mjs` | E-8 |

## Deployed
| What | Network | Address / URL | Last checked |
|---|---|---|---|
| Spike SupplyBook (frozen) | Reactive Lasna 5318007 | 0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1 (cap 10, sold 10 — spent) | 2026-11-28 |
| Spike BidDesk (frozen) | Base Sepolia 84532 | 0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1 | 2026-11-28 |
| Spike BidDesk (frozen) | Unichain Sepolia 1301 | 0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1 | 2026-11-28 |
| Repo | GitHub | https://github.com/carlton-source/dwindle (public) · CI green (E-5) | 2026-11-29 |
| DwindleBook v1 | Reactive Lasna 5318007 | 0xB03e7032bF382a7281F24Beaa48f42Ef2287ED52 | 2026-11-29 |
| DwindleDesk v1 | Base Sepolia 84532 + Unichain Sepolia 1301 | 0xC332F0D4205865ad1C5D777d3Eeb6A062df8B71B | 2026-11-29 |
| Web app: live sale page (Sale No. 2), read layer, wallet bid | Vercel production, auto-deploys from main | https://dwindle-weld.vercel.app · ui-audit no FAIL (E-9) | 2026-11-29 |
| Featured Sale No. 2 | both desks + book | saleId 0x24a4882a95d53b61a8aaf75e93ea7ae3a23c9a7cf0843b43917b08c83ce3862b · 8/100 sold (seeded, ours) | 2026-11-29 |

Balances (2026-11-28, deployer): ~47.4 lREACT on Lasna, ~0.24 ETH on each of Base / Unichain Sepolia, ~0.2 ETH on Sepolia.

## Broken or unverified
- Browser-wallet bid path: built (src/lib/wallet.ts), never exercised with a real wallet — unverified.
- No reclaim button yet: the bid panel says a bidder can take an unsettled bid back, and the contract supports it, but the page offers no button (M2).

## Claims not yet verified
- C-1 (the thesis) — needs the real contracts' reclaim path and public serial audit (D-003), then a live burst. The repo is public by the user's choice; the README frames the thesis as the goal and claims only the spike (C-3). Don't promote the site until C-1 is verified.

## Open questions
- Can one build enter two tracks? (organizers; not blocking)
- Does Omni have a per-block Cron event to trigger batched settlement? (read the docs at M2)
