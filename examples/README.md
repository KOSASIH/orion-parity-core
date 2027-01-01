# Ecosystem Bridge Fixtures (examples/)

Sample payloads in this directory let contributors test ecosystem:bridge locally across supported Pi Network Dual Value System schemas. Every fixture runs under SIMULATION / SANDBOX with aiDirectSigning: false, integer BigInt micro-unit strings (1_000_000n scale), and explicit provenance metadata (SANDBOX_DETERMINISTIC).

## Fixture Overview

```
| File | CLI Profile | What It Tests |
| :--- | :--- | :--- |
| `bridge-pidualtx.json` | `--profile=pidualtx` | Maps `Contribution Balance` to `CB`, downgrades `CB -> NCB` on external exchange hops (`TAINTED_EXCHANGE`), and verifies mixed `CB` (`1000000`) + `NCB` (`1`) inputs taint 100% to `NCB`. |
| `bridge-aether-pi.json` | `--profile=aether-pi` | Maps `sPI` to `CB` and `mPI` to `NCB`, and confirms `mPI -> sPI` promotion attempts fail with `ERR_DIODE_IRREVERSIBLE_PROMOTION`. |
| `bridge-stable-revoluter.json` | `--profile=stable-revoluter` | Checks Proof-of-Reserve ratios in integer basis points (`10000` keeps decoupled `BI-FAST` / `QRIS` lanes `OPEN`; `9999` trips `CIRCUIT_BREAKER_OPEN`). |
| `bridge-custom.json` | `--profile=custom` | Maps third-party DApp field names via `fieldMap` (`qtyMicro`, `lineageOrigin`, `touchedOrderBook`) and checks `1` micro-PI at `PEG_USD_MICRO = 314159000000` (`314159` micro-USD). |
```


## Run Locally

```bash
#!/usr/bin/env bash
set -euo pipefail

pnpm run ecosystem:bridge --profile=pidualtx
pnpm run ecosystem:bridge --profile=aether-pi
pnpm run ecosystem:bridge --profile=stable-revoluter
pnpm run ecosystem:bridge --profile=custom
pnpm run audit:prepublish

```

# Add a New DApp Profile

1. Copy examples/bridge-custom.json to examples/bridge-<your-dapp>.json using "schema": "op-ecosystem-fixture/11.0", "mode": "SIMULATION / SANDBOX", "provenance": "SANDBOX_DETERMINISTIC", and "aiDirectSigning": false.
2. Encode every amount, peg, FX rate, and reserve ratio as a base-10 integer string (BigInt micro-units, never JSON floating-point numbers).
3. Map your schema keys inside fieldMap (amountField, originField, and exchangeHopField) so any external exchange hop permanently resolves to NCB.
4. Keep digital-asset classification fields separate from domestic fiat rail envelopes (BI-FAST, QRIS), and omit private keys, .env values, or static forged signing flags.
5. Verify your fixture with pnpm run ecosystem:bridge --profile=custom and pnpm run audit:prepublish before opening a pull request.
