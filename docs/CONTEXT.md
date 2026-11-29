# Context
Verified facts about everything this project depends on. Each entry says how it was
verified, so no session has to re-derive it or trust training data. Read before
touching an integration.

## Platforms and environments
| Name | Kind | ID | Endpoint (env var) | Explorer | Verified |
|---|---|---|---|---|---|
| Reactive Lasna | Reactive testnet (CometBFT, ~1 s blocks, instant finality) | 5318007 (0x512577) | `LASNA_RPC` = https://lasna-rpc.rnk.dev/ | https://lasna.reactscan.net | eth_chainId + 100-block average 1.08 s, 2026-11-27. Note: a Reactive blog post gives `lasna-omni-rpc.rnk.dev`; that host refused connections. Use the docs URL. |
| Reactive Mainnet | Reactive mainnet | 1597 | https://mainnet-rpc.rnk.dev/ | https://reactscan.net | eth_chainId, 2026-11-27 (not used) |
| Base Sepolia | OP-stack L2 testnet, 200 ms blocks | 84532 | `BASE_SEPOLIA_RPC` = https://sepolia.base.org | https://sepolia.basescan.org | 500-block average 0.2 s, 2026-11-27 |
| Unichain Sepolia | OP-stack L2 testnet, 1 s blocks | 1301 | `UNICHAIN_SEPOLIA_RPC` = https://sepolia.unichain.org | https://sepolia.uniscan.xyz | 500-block average 1.0 s, 2026-11-27 |
| Ethereum Sepolia | L1 testnet (funding source only) | 11155111 | `SEPOLIA_RPC` = https://ethereum-sepolia-rpc.publicnode.com | https://sepolia.etherscan.io | eth_chainId, 2026-11-27 |

## SDKs and APIs
| Package / API | Pinned version | Calls we use (exact signatures) | Verified in |
|---|---|---|---|
| reactive-lib-omni | v0.1.0 (3ade0dcf) | `AbstractReactive` (`SYSTEM`, `REACTIVE_IGNORE`, `onlySystem`); `ISystemContract.subscribe(uint256 chainId, address contract, uint256 t0, uint256 t1, uint256 t2, uint256 t3)`, `unsubscribe(...)`, `requestCallbackV_1_0(CallbackConfiguration_V_1_0{chainId, recipient, gasLimit, payload})`; `AbstractCallback(IPayable proxy, address callbackSender)` + `onlyCallbackSender(address)`; `AbstractPayer` (`pay`, `_coverDebt`, `onlyServiceProvider`); `IReactive.LogRecord{chainId, contractAddress, topic0..3, data, blockNumber, opCode, blockHash, txHash, logIndex}` | `contracts/lib/reactive-lib-omni/src/` |
| forge-std | v1.17.0 | Test, vm.etch / prank / mockCall | `contracts/lib/forge-std/src/` |

## Contracts we call
| Name | Address | Source of address | Verified how |
|---|---|---|---|
| Reactive system contract (Lasna + mainnet) | 0x8888888888888888888888888888888888888888 | dev.reactive.network, "Reactive Mainnet / Lasna Testnet" | eth_getCode non-empty, 2026-11-27; used by the spike |
| Callback proxy, Base Sepolia | 0x476F44b11F5C942c58f4c8E3d0300E5710743585 | dev.reactive.network, "Origins & Destinations" | eth_getCode non-empty; 15 spike callbacks delivered through it |
| Callback proxy, Unichain Sepolia | 0x775c9B990ADe401060B78D0e98684eEf8d2466C1 | same | eth_getCode non-empty; 15 spike callbacks delivered through it |
| Callback proxy, Ethereum Sepolia | 0xAa14d9Cd0f788Ca23d11805986C1d8bd035D23b4 | same | not checked (not used) |
| lREACT faucet, Ethereum Sepolia | 0x9b9BB25f1A81078C544C829c5EB7822d747Cf434 | dev.reactive.network | `request(address)` with 0.5 ETH paid 52.5 lREACT on Lasna, 2026-11-28 |
| lREACT faucet, Base Sepolia | 0x2afaFD298b23b62760711756088F75B7409f5967 | dev.reactive.network | not used |
| Base L1StandardBridge (Sepolia) | 0xfd0Bf71F60660E2f608ed56e1659C450eB113120 | Base docs (reported), confirmed on chain | `OTHER_BRIDGE()` = 0x4200…0010; `depositETH(200000, 0x)` 0.3 ETH arrived ~4 min, 2026-11-28 |
| Unichain L1StandardBridge (Sepolia) | 0xea58fcA6849d79EAd1f26608855c2D6407d54Ce2 | Unichain docs (reported), confirmed on chain | `OTHER_BRIDGE()` = 0x4200…0010; 0.3 ETH arrived ~2 min, 2026-11-28 |
| **DwindleBook v2 (current)** | 0x9074B3BBfBF845f1Bd8083abaAdf3620B9292482 (Lasna) | `docs/evidence/v2/deployment.json` | E-11; 10 lREACT; batched delivery on Cron1 |
| **DwindleDesk v2 (current)** | 0x723eD1731767F151cF83d1fd090CbCA18d03DDc3 (Base Sepolia and Unichain Sepolia) | same | E-11; adds `settleBatch` |
| Stall-demo set (not for use) | book 0x19D8cec25164Ced3aAb6D25bCA75435fFAe1025c; desks 0xA6149b8b054B1555dc3c478BB272750dfdCadeb0 (Base), 0x44890F9aD3CAd2f053753F9E81Ff5829FF76D8a3 (Unichain) | `docs/evidence/stall-demo/deployment.json` | E-13 |
| **DwindleBook v1** | 0xB03e7032bF382a7281F24Beaa48f42Ef2287ED52 (Lasna) | `docs/evidence/v1/deployment.json` | E-8; deployed 2026-11-29 with 10 lREACT, solc 0.8.39 |
| **DwindleDesk v1** | 0xC332F0D4205865ad1C5D777d3Eeb6A062df8B71B (Base Sepolia and Unichain Sepolia; deployer nonce 1 on both) | same | E-8; each funded with 0.02 ETH fee reserve; escrow in its own DwindleVault (`VAULT()`) |
| Spike (frozen) | 0x4ca332DA9bdE31a22e9fEBFF0e228DE27DF8a8E1 on all three chains | `docs/evidence/spike/deployment.json` | E-1; compiled with solc 0.8.30 |

## Traps
- **No timestamp in `LogRecord`.** Origin contracts must emit `block.timestamp` in the event data. Base Sepolia packs ~5 blocks into each 1 s timestamp. (IReactive.sol)
- **Callback gas limit is the relayer's whole transaction.** The Omni callback proxy keeps ~176.5k gas for itself; a 200k limit ran out of gas in an earlier Omni project. Use ≥500k (the spike used 600k). Fees are charged on gas used.
- **The first `address` argument of a callback payload is overwritten** with the requesting reactive contract's address; destination contracts authenticate on it with `onlyCallbackSender`, plus `onlyServiceProvider` for the proxy.
- **Callback fees are taken through `pay()` from the destination contract's whole balance**, escrowed bid ETH included. Keep a fee reserve, and account escrow separately (`feeReserve()`).
- **Under a burst, callbacks to one destination are delivered one after another**, about one per destination block: 15 settled over ~12 s on Unichain, ~4 s on Base. Decisions on Lasna were all made within 2 blocks. (E-2)
- **Address prediction:** a reactive contract's address must be known before the L2 contracts that authenticate it are deployed. Predict it from the deployer's Lasna nonce, and send no other Lasna transaction from that key in between (`contracts/script/spike/deploy.sh` checks this).
- **A fresh deployer gets the same contract address on every chain** (nonce 0 everywhere). Harmless, because SupplyBook matches logs on (chainId, address), but don't assume addresses differ.
- **The lREACT faucet keeps anything above its max payout**: 5 ETH in, at most 500 lREACT out. It paid 105 lREACT per ETH on 2026-11-28, not the documented 100.
- **cast 1.8.3 `logs --json` prints an error envelope on stdout when it fails**; public RPCs cap `eth_getLogs` at 1000 blocks; macOS `seq` prints large numbers in scientific notation. (The burst harness uses raw JSON-RPC in 900-block pages.)
- **zsh does not word-split** an unquoted `$var`; `set -- $pair` doesn't split. Use arrays or separate variables in ad-hoc shell.
- **A reactive contract in debt receives nothing, and missed events are not replayed** after the debt is paid (E-13). Keep the book funded and watch `debt(address)` on the system contract; one bid's react + settle cost ~0.012 lREACT and a sale registration ~0.026 on 2026-11-29. Bids that land during debt can only come back by reclaim.
- **Reactive Cron:** Cron1 (every Lasna block) is emitted by the legacy system contract 0x0000000000000000000000000000000000fffFfF with topic0 0xf02d6ea5c22a71cffe930a4523fcb4f129be6c804db50e4202fb4e0b07ccb514; Cron10 0x04463f7c…b687. Observed every block on Lasna with empty data (the docs say a block number is in data). Subscribing and unsubscribing from inside react() works (E-11). Billed per tick, so subscribe only while needed. (dev.reactive.network, "Subscribing To CRON Events")
- **sepolia.base.org caps eth_getLogs at 200 blocks, sepolia.unichain.org at 1,000;** publicnode allows ≥50k for both; Lasna ~10k.
- **Bare `forge lint` exits 0 with findings;** the gate needs `--deny warnings`.

## Environment
| Var | Purpose | Where to get it |
|---|---|---|
| DEPLOYER_ADDRESS / DEPLOYER_PRIVATE_KEY | Deploys and funds everything; testnet only | generated 2026-11-27, in `.env` |
| BIDDER_1..4_ADDRESS / _PRIVATE_KEY | Burst-harness bidders (our own wallets; disclose as ours) | generated 2026-11-27, in `.env` |
| SEPOLIA_RPC, BASE_SEPOLIA_RPC, UNICHAIN_SEPOLIA_RPC, LASNA_RPC | RPC endpoints | public, listed above |

## Brand marks (verified 2026-11-29)
- Base: "The Square", `logo/TheSquare/Digital/Base_square_blue.svg` in github.com/base/brand-kit; brand blue `#0000FF`.
- Unichain: "Unichain Icon - Vibrant.svg" in the brand kit zip at unichain.org/brand-kit (`/assets/zip/unichain-brand-kit.zip`); primary pink `#F50DB4`.
- Both paths are inlined unchanged in `src/components/chain.tsx`. Trap: extracting `d="…"` with a loose regex matches `id="Layer_1"` in the Base file; match `<path … d="`.
