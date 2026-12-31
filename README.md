# KOSASIH/orion-parity-core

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
| `web/` & `src/` | UI (V3.0) | React + TypeScript + Tailwind CSS dashboard with 12 tabs, `EN/ID`, `USD/IDR`, `AUDITOR` lock, and lossless `v1`/`v2` → `v3` persistence |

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
pnpm run sandbox:simulate -- --amount-micro-pi=1000000 --transition=CB_TO_NCB --currency=IDR
pnpm run web:build
```

## Maintainer & License

Maintained by **KOSASIH (kosasihg88@gmail.com) — Kuningan, West Java, Indonesia**.  
Licensed under the [Apache License, Version 2.0](./LICENSE).
