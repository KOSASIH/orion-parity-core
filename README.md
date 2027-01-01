# KOSASIH/orion-parity-core

[![ORION-PARITY CI (V17.0)](https://github.com/KOSASIH/orion-parity-core/actions/workflows/ci.yml/badge.svg)](https://github.com/KOSASIH/orion-parity-core/actions/workflows/ci.yml)

Sovereign Dual-Clearing Substrate (**SDCS-Ω / ORION-PARITY**) — deterministic TypeScript simulation monorepo and interactive web command center for exploring Pi Network Dual Value System architecture.

> **SIMULATION / SANDBOX NOTICE:** `EXECUTION_MODE = "SIMULATION / SANDBOX"` and `AI_DIRECT_SIGNING = false`. This repository does not force external exchanges, payment processors, or central banks to honor `PEG_USD_MICRO`, and blocks all fiat payout envelopes whenever verified reserve coverage drops below `MIN_RESERVE_BPS` (`10_000n` = `100.00%`).

## Canonical Constants (`packages/shared`)

- `MICRO_SCALE = 1_000_000n`
- `PEG_USD_MICRO = 314_159_000_000n` (US$314,159.000000 per CB PI)
- `DEFAULT_USD_IDR_RATE = 16_000n` (Rp16,000 per US$1)
- `MIN_RESERVE_BPS = 10_000n` (100.00% reserve coverage threshold)
- `AI_DIRECT_SIGNING = false as const`
- `EXECUTION_MODE = "SIMULATION / SANDBOX" as const`

## Monorepo Architecture

| Package | Layer | Responsibility |
| --- | --- | --- |
| `packages/shared` | Foundation | Canonical `BigInt` constants, pure integer FX/valuation math, synchronous FIPS 180-4 SHA-256 & HMAC-SHA256 |
| `packages/zk-lineage` | Layer 1 | `ZK-MLN` domain-separated SHA-256 Merkle lineage proof builder, blind commitments, tamper verifier |
| `packages/parity-diode` | Layer 2 | Irreversible taint state machine (`CB -> NCB` latched on exchange hop, `NCB -> CB` rejected with `ERR_DIODE_IRREVERSIBLE_PROMOTION`) |
| `packages/dual-ledger` | Layer 3 | Isolated `CB` and `NCB` double-entry books in `BigInt` micro-units with hash-chained integrity |
| `packages/reserve-vault` | Layer 4 | Proof-of-Reserve evaluator with automatic `CIRCUIT_BREAKER_OPEN` gate blocking USD/IDR payouts below `10_000n` bps |
| `packages/omni-rail` | Layer 5 | Deterministic serializers for ISO 20022 (`pacs.008`, `camt.053`), exchange provenance headers, decoupled `BI-FAST` & `QRIS` envelopes |
| `packages/pq-attest` | Layer 6 | `op-envelope/1.0` hybrid attestation builder with `3-of-5` human/hardware quorum verification and read-only auditor helper |
| `packages/verifier-sdk` | V2.0 SDK | Zero-dependency adapter verification (`verifyDepositTag`, `reconcileDualBooks`, `verifyEnvelopeDigest`) emitting deterministic SHA-256 verdicts |
| `packages/chaos-lab` | V2.0 Faults | Seeded fault-injection runner testing `CB + 1n μPI NCB`, Merkle replay, `9,999 bps` reserve cliff drop, quorum shortfall, and forged AI signing |
| `packages/readiness-gate` | V2.0 Gate | Six-check pre-publication readiness evaluator (`op-readiness/2.0`) validated against `schemas/op-readiness-2.0.schema.json` |
| `packages/pilot-cap` | V3.0 Pilot | Capped merchant pilot settlement controller (`perTxCapMicroPi`, `dailyCapMicroPi`, cooldown, rail separation, reserve gate) |
| `packages/cold-ceremony` | V3.0 Ceremony | Four-step offline/air-gapped `3-of-5` ceremony state machine rejecting duplicates, expired epochs, shortfalls, and AI signing |
| `packages/proof-archive` | V3.0 Archive | Append-only SHA-256 hash-chained `op-proof-bundle/3.0` builder & offline verifier validated against `schemas/op-proof-bundle-3.0.schema.json` |
| `packages/federation-mesh` | V4.0 Mesh | Multi-venue bilateral & multilateral `BigInt` netting engine enforcing isolated `CB`/`NCB` books, `0n` conservation, taint relay, and fork detection |
| `packages/conformance-suite` | V4.0 Suite | Signed-free 7-vector `op-conformance/4.0` compliance runner validated against `schemas/op-conformance-4.0.schema.json` |
| `packages/jurisdiction-router` | V4.0 Router | Policy-driven router for `pacs.008`, `camt.053`, `camt.054`, provenance webhook, `BI-FAST`, and `QRIS` with `ERR_JURISDICTION_RAIL_MIX` guard |
| `packages/bft-finality` | V5.0 BFT | Deterministic `N = 5, f = 1` (`quorum = 4`) finality kernel rejecting equivocation, quorum shortfalls, AI votes, and taint reversion |
| `packages/zk-solvency` | V5.0 Solvency | Anonymized Merkle-sum liability vs. reserve attestor (`op-solvency/5.0`) rejecting negative leaves (`ERR_NEGATIVE_LIABILITY_LEAF`) |
| `packages/shadow-gateway` | V5.0 Shadow | Zero-downtime read-only shadow replay gateway emitting deterministic parity diffs across `USD` and `IDR` rails |
| `packages/atomic-netting` | V6.0 Atomic | Deterministic 2PC (`PREPARE -> COMMIT | ABORT`) cross-epoch netting coordinator guaranteeing `0n` balance drift on abort |
| `packages/arbitrage-guard` | V6.0 Policy | DFS cycle & wash-loop detector emitting `POLICY_ALLOW`, `POLICY_FORCE_NCB_TAINT`, or `POLICY_QUARANTINE_CYCLE` (`ERR_ARBITRAGE_CYCLE_DETECTED`) |
| `packages/audit-packager` | V6.0 Audit | Portable `op-audit-pack/6.0` manifest packager linking V1.0–V6.0 digests with strict `USD` / `IDR` (`BI-FAST`, `QRIS`) separation |
| `packages/property-fuzzer` | V7.0 Fuzz | Seeded `SplitMix64` `BigInt` property-based fuzzer (`1_000` default cases) with delta-shrinking minimal counterexample JSON export |
| `packages/fx-stress` | V7.0 Stress | Integer-only `USD/IDR` rate shock (`15_000n`–`20_000n`) & redemption wave simulator tripping `CIRCUIT_BREAKER_OPEN` at `<= 9_999n` bps |
| `packages/polyglot-vectors` | V7.0 Specs | Deterministic `op-vectors/7.0` fixture & pseudocode exporter for Rust, Go, Python, and Kotlin verifiers |
| `packages/wal-recovery` | V8.0 WAL | Append-only SHA-256 WAL & crash-recovery engine quarantining truncated tails with `0n` drift and intact `TAINTED_EXCHANGE` state |
| `packages/epoch-compactor` | V8.0 Compact | Historical epoch checkpoint compactor rejecting omitted taint (`ERR_COMPACTION_TAINT_LOSS`) and `1n` μPI supply drift (`ERR_COMPACTION_SUPPLY_DRIFT`) |
| `packages/repro-attest` | V8.0 Release | Deterministic `op-release/8.0` LF-normalized lexicographical manifest verifier with side-by-side hash tree diffing |
| `packages/quarantine-registry` | V9.0 Registry | Append-only SHA-256 incident & lane-isolation ledger requiring `3-of-5` human/hardware quorum (`ERR_HEALER_QUORUM_REQUIRED`) to release locks |
| `packages/self-healer` | V9.0 Healer | Keyless deterministic fault supervisor containing WAL, reserve cliff, fork, equivocation, and wash-loop signals with `0n` drift |
| `packages/remediation-playbook` | V9.0 Playbook | Verifiable `op-incident/9.0` runbook & checklist generator with `aiDirectSigning: false` validated against `schemas/op-incident-9.0.schema.json` |
| `packages/live-feed-adapter` | V10.0 Feed | Zero-dependency read-only HTTP client (`op-live-feed/10.0`) with pure-string `parseDecimalToMicroBigInt` parsing and honest `UNAVAILABLE` states offline |
| `packages/dataset-importer` | V10.0 Import | Client-side & CLI CSV/JSON parser running `parity-diode`, `zk-lineage`, `dual-ledger`, and `arbitrage-guard` on every imported row |
| `packages/app-runtime` | V10.0 Runtime | Unified runtime boundary, formula-safe CSV exporter, and digest-verified `orion-unified-export/10.0` bundle builder (`orion-parity-state-v10`) |
| `packages/ecosystem-bridge` | V11.0 Bridge | Multi-project adapter translating `PiDualTx`, `AETHER-PI (sPI/mPI)`, `pi-stable-revoluter-core`, and `custom` payloads into isolated `CB`/`NCB` journals with irreversible promotion rejection |
| `packages/adoption-kit` | V11.0 Kit | Deterministic TypeScript SDK, REST Webhook, and Soroban Rust starter snippet generator plus `op-conformance/4.0` integer adoption checklist |
| `packages/adoption-registry` | V11.0 Registry | Hash-chained `op-ecosystem/11.0` adoption profile registry & bundle verifier validated against `schemas/op-ecosystem-11.0.schema.json` |
| `packages/conformance-passport` | V12.0 Passport | Offline `op-passport/12.0` builder & verifier binding adapter profile, conformance digest, compatibility score, epoch window, and 3-of-5 human/hardware reviewer approvals |
| `packages/merchant-catalog` | V12.0 Catalog | Pure `BigInt` dual-value merchant catalog validator comparing `CB` consensus prices vs. provenance-labeled `NCB` market equivalents with `CIRCUIT_BREAKER_OPEN` gating |
| `packages/spec-portal` | V12.0 Portal | Deterministic bilingual (`EN` / `ID`) Open-Spec compiler emitting schema index (`1.0`–`12.0`), invariant matrix, and integration checklists straight from canonical constants |
| `packages/pq-migrator` | V13.0 PQ | Simulation-only crypto-agile migrator (`ED25519_SIM` → `HYBRID_ED25519_ML_DSA_65_SIM` → `ML_DSA_65_SIM`) emitting `op-attest-v13/13.0` with non-downgrade and `3-of-5` quorum enforcement |
| `packages/transcript-replay` | V13.0 Replay | Bit-exact genesis-to-head `BigInt` state-machine replay verifier flagging any `1n` μPI or taint edit with `ERR_REPLAY_ROOT_DIVERGENCE` |
| `packages/zerotrust-verifier` | V13.0 Audit | Zero-network offline auditor scanning raw `V1.0–V13.0` JSON bytes for `aiDirectSigning === false`, zero floats, taint monotonicity, reserve gate, and quorum separation |
| `packages/wasm-kernel-adapter` | V15.0 Kernel | SHA-256 pinned, zero-float integer WebAssembly kernel (`i64`/`i32`) verified bit-for-bit against TypeScript `BigInt` (`parity-diode`, `PEG_USD_MICRO`, `MIN_RESERVE_BPS`) |
| `packages/stream-verifier` | V15.0 Stream | Bounded-memory NDJSON / `op-capsule/14.0` / WAL chunked stream auditor (`op-stream-audit/15.0`) aborting on exact offending line and chunk |
| `packages/policy-lock` | V15.0 Policy | Immutable invariant guard blocking lowered `MIN_RESERVE_BPS`, altered `PEG_USD_MICRO`, AI signing, `NCB -> CB` promotion, and `BI-FAST` / `QRIS` mixing |
| `packages/dtn-sync-relay` | V16.0 DTN | Delay-tolerant store-and-forward sync bundle builder & verifier (`op-dtn-bundle/16.0`) rejecting replay nonces, orphans, checksum tampering, and AI signing |
| `packages/epoch-clock-guard` | V16.0 Clock | Pure `BigInt` Hybrid Logical Clock (HLC) & monotonic epoch sequence guard rejecting wall-clock rollbacks and stale epochs |
| `packages/replica-merge` | V16.0 Merge | Commutative, idempotent join-semilattice merger (`op-replica-merge/16.0`) with `NCB`/`CIRCUIT_BREAKER_OPEN` dominance and `3-of-5` conflict quorum |
| `packages/proof-bridge` | V17.0 Bridge | Cross-book Merkle inclusion proof & nullifier uniqueness verifier (`op-proof-bridge/17.0`) rejecting replays, supply mismatches, promotion, and AI signing |
| `packages/freeze-governor` | V17.0 Freeze | Timelocked quorum emergency pause state machine (`RUNNING -> FROZEN_EMERGENCY -> TIMELOCK_COOLDOWN -> RUNNING`) enforcing `3-of-5`, epoch timelock, and `10_000n` bps |
| `packages/cold-archive-scrub` | V17.0 Archive | Long-horizon multi-epoch scrubber (`op-cold-archive/17.0`) across schemas `1.0`–`17.0` detecting bit-rot, broken parent links, dropped taint, and AI signing |
| `web/` & `src/` | UI (V17.0) | Responsive React + TypeScript + Tailwind CSS app with 5 collapsible domains, 51 views, provenance badges, `EN/ID`, `USD/IDR` live/fallback FX toggle, `AUDITOR` lock, and lossless `v1`–`v16` → `v17` migration |

## Commands

```bash
pnpm install
pnpm run typecheck
pnpm run test
pnpm run validate:schema
pnpm run sdk:verify
pnpm run gate:check
pnpm run pilot:dry-run
pnpm run archive:verify
pnpm run conformance:run
pnpm run federation:simulate
pnpm run solvency:prove
pnpm run shadow:replay
pnpm run netting:atomic
pnpm run audit:pack
pnpm run fuzz:run
pnpm run vectors:export
pnpm run wal:recover
pnpm run release:verify
pnpm run healer:drill
pnpm run incident:verify
pnpm run feed:check -- --mock-live
pnpm run feed:check -- --mock-offline
pnpm run data:import -- examples/sample-import.csv
pnpm run ecosystem:bridge -- --profile=pidualtx
pnpm run ecosystem:bridge -- --profile=aether-pi
pnpm run ecosystem:bridge -- --profile=stable-revoluter
pnpm run ecosystem:bridge -- --profile=custom
pnpm run adoption:audit
pnpm run passport:verify
pnpm run catalog:check
pnpm run pq:migrate
pnpm run audit:zerotrust
pnpm run kernel:parity
pnpm run stream:verify
pnpm run policy:lock
pnpm run dtn:pack
pnpm run replica:merge
pnpm run bridge:verify
pnpm run freeze:check
pnpm run archive:scrub
pnpm run sandbox:simulate -- --amount-micro-pi=1000000 --transition=CB_TO_NCB --currency=IDR
pnpm run web:build
```

## Maintainer & License

Maintained by **KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia**.  
Licensed under the [Apache License, Version 2.0](./LICENSE).
