# Dwindle: build rules and pinned context

Never one unit too many: one supply sells on two chains at once, and every losing bid comes back on its own chain.

**Read `docs/STATE.md` first.** It is the current truth: what works, what's deployed, what's next.
Research, strategy and competitor notes live in `internal/` (gitignored). Read `docs/CONTEXT.md` before touching any chain integration.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Repo layout

```
src/                    Next.js app (App Router, Cache Components): the live auction page
contracts/              Foundry: Solidity for Reactive Lasna (the supply book) and the L2 bid desks
contracts/src/spike/    FROZEN. Exact source of the deployed spike (docs/evidence/spike/). Never edit.
contracts/script/       deploy scripts and the burst / latency harness
docs/                   STATE, PLAN, DECISIONS, EVIDENCE, CONTEXT; raw captures in docs/evidence/
scripts/ui-audit.mjs    first-screen audit
internal/               research dossier, design references, film system (gitignored, never commit)
```

Commands, from the repo root unless noted:

| Job | Command |
|---|---|
| Dev server | `npm run dev` |
| Frontend gate | `npm run lint` · `npm run typecheck` · `npm run build` |
| Contract gate (in `contracts/`) | `forge fmt --check` · `forge lint --deny warnings` · `forge build --sizes` · `forge test -vv` |
| Burst run (in `contracts/`) | `node script/spike/burst.mjs [bidsPerChain]` |
| First-screen audit | `node scripts/ui-audit.mjs <url> --phrase "<thesis words>" --signature '<selector>'` |

## Pinned versions

Looked up on 2026-11-29, never from memory. Re-check before any upgrade.

| | Pinned |
|---|---|
| Node | 26 LTS (26.13.1 newest on 2026-11-29); `engines.node >=26`. **Node 20 is end-of-life and must never appear.** |
| Next.js | 16.4.6 · React 19.3.0 · Tailwind 4.3.3 |
| TypeScript | 6.0.3. **Not 7.x:** typescript-eslint 8.74 accepts only `>=4.8.4 <6.1.0`. |
| ESLint | 9.39.5. **Not 10.x:** eslint-plugin-react 7.37.5, -import 2.32.0 and -jsx-a11y 6.10.2 accept only up to ^9. |
| Foundry | 1.8.3, local and CI (newest is 1.10.1; not adopted mid-build, see D-004) |
| solc | 0.8.39 (newest release). The spike was deployed with 0.8.30. |
| forge-std | v1.17.0 (submodule) |
| reactive-lib-omni | v0.1.0 = 3ade0dcf (submodule). SYSTEM `0x8888…8888`, `requestCallbackV_1_0`. |
| OpenZeppelin Contracts | v5.7.0 = cab19933 (submodule): `ERC721`, `ReentrancyGuardTransient` |

## Rules

1. **No mocks, no fake data, no demo mode.** Every rendered value comes from a real source: the BidDesks on Base Sepolia and Unichain Sepolia, the supply book on Reactive Lasna, read over their RPCs. The chain is authoritative for every number on screen. Seeded bids from our own wallets are allowed and must be disclosed as ours.
2. **Verify every SDK and contract call before writing it.** For Solidity, check `contracts/lib/reactive-lib-omni/src/**` and `docs/CONTEXT.md`. For TypeScript, check the installed `.d.ts`. If a call can't be verified, stop and say so.
3. **Phase-gated.** Build the current milestone only, then stop for confirmation. Milestones and their exit criteria are in `docs/PLAN.md`; the current one is in `docs/STATE.md`.
4. **Every write persists, and the UI shows the persisted on-chain state**, never an object built in memory or an optimistic guess presented as settled.
5. **Tests cover failure paths**: a cap reached, a duplicate delivery, a callback from the wrong sender, a refund to a contract that rejects ETH, a reclaim racing a late fill.
6. **No secrets in the repo.** Testnet keys live in `.env` (gitignored); `.env.example` has blank values. Never print a private key.
7. **Never cut scope silently.** Cuts are the user's decision. Present the tradeoff on technical merit (security model, attack surface, latency), and record an accepted cut in `docs/DECISIONS.md`.
8. **The claim decides the contracts.** No change may let the two chains together sell more than the supply, and every bid must end filled, refunded or reclaimable. A design that can only fail toward *fewer* units sold is acceptable; one that can fail toward more is not (D-003).
9. **Timers use timestamps, never block counts** (Base Sepolia makes a block every 200 ms; event rule). Reactive's `LogRecord` carries no timestamp, so origin contracts emit `block.timestamp` themselves.

## Frontend conventions

- **`DESIGN-RULES.md` is the authority for every interface** (layout, type, spacing, colour, touch, states), above any skill or tool, impeccable included. Build mobile-first at 375 px, with sizes and colours from the tokens in `src/app/globals.css`, and screenshot 375 and 1440 before committing a UI change.
- Type sizes are `clamp()` with rem floors and ceilings; never a fraction of the viewport width.
- **Direction: The Uncut Sheet** (D-007; contract in `.impeccable/surfaces/src-app-page-tsx.md`). Token names, product-flavoured, never `gray-100`: `--paper` (security-paper ground #E8EEEA), `--paper-raised` (#F6F8F6), `--ink` (intaglio green-black #0F2A24), `--ink-muted`, `--rule` (hairline), `--serial` (numbering-machine red #C8102E, only for serials and the bid action), `--underprint-base` (#1E6FD9), `--underprint-unichain` (#D4148C), `--refund` (amber, for returned bids). Numbers use a tabular mono; UI text a workhorse sans.
- Fonts through `next/font` only. Never `<link>` tags to font CDNs.
- Every animation checks `prefers-reduced-motion`; timelines are killed on cleanup.
- Async calls wrap in `try/catch` with a shared error component; a failure must never strand a bid in an in-flight state on screen.
- **Domain rules:** amounts stay `bigint` wei end to end and are formatted only at render. Each bid shows two states, kept separate: *decided on Lasna (final)* and *settled on its chain*. Every number links to the transaction or read it came from.

## Verification before any gate

Both gates are green before any milestone closes, and CI (`.github/workflows/ci.yml`) runs the same commands on every push, plus gitleaks over the whole history.

| Stack | Gate |
|---|---|
| TypeScript (npm) | `npm run lint` (zero warnings) · `npm run typecheck` · `npm run build` |
| Solidity (Foundry, in `contracts/`) | `forge fmt --check` · `forge lint --deny warnings` · `forge build --sizes` · `forge test -vv` |

## Design rules

Read `DESIGN-RULES.md` before any UI work. It's the authority for layout, type, spacing, colour, touch and states: skills and tools, impeccable included, work inside it, and it wins any conflict. Build mobile-first at 375 px, with sizes and colours from the tokens in `src/app/globals.css`, and screenshot 375 and 1440 before committing a UI change.

## Where things live
| Concern | File |
|---|---|
| Current truth: what works, what's deployed, what's next | docs/STATE.md (read it first) |
| Time left and current phase | the clock line printed at session start (local session hook, not tracked) |
| Milestones, the build window and its checkpoints | docs/PLAN.md |
| Work items | the checklist in docs/PLAN.md (sprint profile) |
| Why we chose what we chose | docs/DECISIONS.md (append-only) |
| Proof that things work, and every public claim it backs | docs/EVIDENCE.md (raw captures in docs/evidence/) |
| Demo script, video script, submission draft | docs/RUNOFSHOW.md, docs/VIDEO.md, internal/SUBMISSION.md |
| Verified facts about dependencies, and traps | docs/CONTEXT.md. Read it before touching any integration. |
| Research, strategy | internal/ (gitignored) |

## Operating protocol
- **Start:** read docs/STATE.md and the clock line, then the open work items for the current milestone and the last 3 entries of docs/DECISIONS.md. Say the next action back before starting.
- **Work:** one item at a time. Sprint profile: a small commit to main that passes the gate, with the evidence in the message.
- **Commit messages are public from the first commit.** Say what changed and why, plainly. Keep out competitor names and strategy, remarks about judges, sponsors or other teams, keys and private URLs, and any claim the claims table hasn't verified.
- **Parallel agents** only on independent items with their own acceptance criteria, each in its own git worktree, each merged only when its gate is green. Never two agents on the demo path at once.
- **Before publishing** a post, README change, submission or video: every factual sentence in it has a `verified` row in the claims table in docs/EVIDENCE.md, re-checked against live state today.
- **Finish** (or `/foundation handoff`): append EVIDENCE and DECISIONS, update CONTEXT and the claims table, close work items with evidence, rewrite docs/STATE.md, commit.
- **Truth rule:** never write a claim into STATE, README or a commit message that wasn't verified this session. Write "unverified" instead.
- **Decisions:** never relitigate an accepted decision without new evidence; supersede it with a new entry.
