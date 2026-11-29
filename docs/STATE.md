# State
_Last verified: 2026-11-29 ~16:00 UTC at 4085fe6_

**Thesis:** Never one unit too many: one supply sells on two chains at once, and every losing bid comes back on its own chain.
**Milestone:** M1 · Walking skeleton (all but the real-wallet bid) → **M2 · Core claim** (checkpoint 2026-12-03 00:16 UTC) · **Deadline:** 2026-12-05 20:00 UTC (time left: the clock line)
**Next action:** M3 proof surface: README as the verification page (claims table first), then the demo video (scripted in docs/VIDEO.md). Optional evidence: capture a decided-but-unsettled note during a real batched burst. Keep the v2 book funded (check `debt(address)` before judging).
**Blocked on:** nothing.

## Works (verified this session)
| Capability | Verified by | Evidence |
|---|---|---|
| Frontend gate: lint (0 warnings), typecheck, build | ran `npm run lint`, `npm run typecheck`, `npm run build` | E-4 |
| Contract gate: fmt, lint `--deny warnings`, build, 9 tests | ran in `contracts/` | E-4 |
| First screen (starter) passes `ui-audit.mjs`, no FAIL | starter self-test on localhost | E-3 |
| Spike: one count on Lasna decides bids from two chains, no oversell under a 30-bid burst | burst harness 2026-11-28, all 7 checks | E-2 |
| v1 contracts: 29 tests incl. 4 invariants (128k random calls) | `forge test` | E-7 |
| v1 live loop: sale opens on both chains via Reactive; bids on each chain fill serials 1 and 2 | `node script/v1-loop.mjs` | E-8 |
| v2 batched delivery: 30-bid burst in 7 callbacks, Unichain max 5 s; sell-out closes both chains | `node script/burst-v2.mjs` | E-11 |
| Wallet bid through the UI (scripted EIP-1193 wallet, real txs): Lot 013 minted on Base 9.6 s after the click; refund race; create → opening → open | Playwright on the production build | E-15, E-16, E-17 |
| UI pass: independent critic, five rounds, final SHIP (8/10 on all eight areas); production ui-audit no FAIL | `internal/design/review-5/`, `node scripts/ui-audit.mjs https://dwindle-weld.vercel.app` | E-17 |

## Deployed
| What | Network | Address / URL | Last checked |
|---|---|---|---|
| Spike SupplyBook (frozen) | Reactive Lasna 5318007 | 0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1 (cap 10, sold 10 — spent) | 2026-11-28 |
| Spike BidDesk (frozen) | Base Sepolia 84532 | 0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1 | 2026-11-28 |
| Spike BidDesk (frozen) | Unichain Sepolia 1301 | 0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1 | 2026-11-28 |
| Repo | GitHub | https://github.com/carlton-source/dwindle (public) · CI green (E-5) | 2026-11-29 |
| DwindleBook v1 | Reactive Lasna 5318007 | 0xB03e7032bF382a7281F24Beaa48f42Ef2287ED52 | 2026-11-29 |
| DwindleDesk v1 | Base Sepolia 84532 + Unichain Sepolia 1301 | 0xC332F0D4205865ad1C5D777d3Eeb6A062df8B71B | 2026-11-29 |
| Web app: live sale page (Sale No. 5 on v2), read layer, wallet bid, reclaim button | Vercel production, auto-deploys from main | https://dwindle-weld.vercel.app · ui-audit no FAIL (E-9) | 2026-11-29 |
| Featured Sale No. 5 (v2) | both v2 desks + book | saleId 0xc07679ca5063f0d4a82a47aeb1b615729a661a87bca205fa39fabbc59b26225e · 6/100 sold (seeded, ours) | 2026-11-29 |
| DwindleBook v2 | Reactive Lasna | 0x9074B3BBfBF845f1Bd8083abaAdf3620B9292482 | 2026-11-29 |
| DwindleDesk v2 | Base Sepolia + Unichain Sepolia | 0x723eD1731767F151cF83d1fd090CbCA18d03DDc3 | 2026-11-29 |

Funding (2026-11-29): v2 book 17.3 lREACT, debt 0; v2 desks 0.02 ETH fee reserve each. A book in debt drops bids silently (E-13). Earlier balances (2026-11-28, deployer): ~47.4 lREACT on Lasna, ~0.24 ETH on each of Base / Unichain Sepolia, ~0.2 ETH on Sepolia.

## Broken or unverified
- Bid, create and refund verified with a scripted wallet holding a project key (E-15–E-17); not yet with MetaMask in a human's browser.
- Reclaim button: the reclaim itself is verified on chain (E-13), the button through the UI is not.

## Claims not yet verified
- C-1 (the thesis) — needs the real contracts' reclaim path and public serial audit (D-003), then a live burst. The repo is public by the user's choice; the README frames the thesis as the goal and claims only the spike (C-3). Don't promote the site until C-1 is verified.

## Open questions
- Can one build enter two tracks? (organizers; not blocking)
- Does Omni have a per-block Cron event to trigger batched settlement? (read the docs at M2)
