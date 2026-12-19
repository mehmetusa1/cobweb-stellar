# Cobweb × Stellar: HasatAğı (Testnet MVP)

[Türkçe README](README.tr.md) · The web app and the simulator have a **TR / EN** switch in the top right (English is the default for non-Turkish browsers).

**Live demo:** https://mehmetusa1.github.io/cobweb-stellar/web/ (farmer planning, Stellar testnet)
**Simulator:** https://mehmetusa1.github.io/cobweb-stellar/sim/

You do not need a wallet to explore: fill levels, the Balance pool and the purchase offers are read straight from the testnet contract. To register an intention or accept an offer you need Freighter set to Test Net.

A design for breaking the **Cobweb cycle** in agriculture before it starts. Farmers plant by last year's price, supply overshoots, prices crash, and the next year everyone swings the other way. HasatAğı puts every farmer's planting intention in one shared, public registry, makes crowding expensive and filling a gap rewarded, and lets buyers lock money in escrow so farmers get paid in stages.

**This is a hackathon prototype (Testnet MVP), not production software.** Testnet only. No paid services are used: test XLM comes from Friendbot, hosting is GitHub Pages, tooling runs locally.

## Why Stellar?

| Problem | What this project does |
|---|---|
| False declarations, manipulation | **Deposit and slashing.** A farmer locks a deposit with their intention. If the harvest is verified it comes back; if not, it goes to the pool. |
| Everyone piles onto the same crop | **Dynamic deposit curve + Balance Bonus.** Above 75% fill the deposit multiplier rises (2× at 100%). The part above 1× is the *crowding share*: it is not refunded and goes into the **Balance pool**. A farmer who moves to an under-supplied crop (fill < 85%) earns a bonus from the pool once the harvest is verified; the right fades toward 100% fill. An entry that pushes fill past 100% in one go gets no bonus right (otherwise someone could inflate an empty crop and take their own crowding share back as "bonus"). |
| Farmer cash-flow and sales risk | **ForwardEscrow.** A buyer locks money in the contract. When a farmer accepts, **20%** is paid at once, **20%** when planting is verified, **60%** on delivery. If the farmer is slashed, the unpaid part returns to the buyer. |
| Exposure of individual parcel data | **Parcel commitment (commit-reveal).** `sha256(salt ‖ parcel)` goes on-chain; the detail is opened at harvest verification and the contract checks the match. |
| Verification | **A separate oracle role.** A script in the demo; in production satellite (NDVI), a farmer-registry (ÇKS) or cooperative data. |
| Low cost, fast finality | Stellar's ~5 s finality and very low fees; payments use the network's native asset (testnet XLM). |

## Repository

| Path | What |
|---|---|
| `sim/index.html` | Cobweb simulator, no build step, TR/EN. Shows the market without and with the system side by side. |
| `contracts/cobweb/` | Soroban contract (19 tests): intentions, deposits, Balance pool, escrow, oracle role. |
| `web/` | Testnet web app (Freighter signing), TR/EN. Region switch (Konya / Çukurova / Ege), parcel map, offers, contract stages, buyer form, forecast model, simulated weather panel, and clearly labeled demo mocks (passkey, SEP-24 TRY on/off-ramp, satellite NDVI, market price). |
| `scripts/seed.mjs` | Demo reset: deploys a fresh contract, configures it, writes sample data for three regions and buyer offers. |
| `scripts/oracle.mjs` | Oracle simulation: verify planting / delivery / harvest, slash, update demand. |
| `scripts/e2e.mjs` | End-to-end check on chain (intention → accept → planting → delivery → harvest → bonus). |
| `DEMO.md` | Video flow and commands. |

## Run it

```
cargo test                     # contract tests (19)
stellar contract build         # wasm (needs stellar-cli 30+)
node serve.mjs                 # web app: http://127.0.0.1:5173/web/  (Windows: baslat.bat)
cd web && npm i && node build.mjs   # rebuild the web bundle (local only; nothing is published to npm)

node scripts/seed.mjs          # fresh demo contract (free test XLM from Friendbot)
node scripts/apply.mjs         # point the web app at the contract just deployed (web/config.json)
node scripts/e2e.mjs           # end-to-end check on testnet
node scripts/oracle.mjs status
node scripts/oracle.mjs status --region=ege   # region: konya (default) | cukurova | ege
```

## Contract summary

- `init(admin, oracle, token, base_deposit, cap_bps)`; `set_oracle` (admin); `set_demand` (oracle).
- `declare_intent(farmer, crop, region, area, commit)`: the deposit is pulled; over capacity returns `CapReached`. `bonus_bps` and `premium` are stored at registration time.
- `attest_harvest(farmer, crop, region, reveal)` (oracle): `BadReveal` unless `sha256(reveal) == commit`. The base deposit is refunded, the crowding share goes to the pool, and the bonus is paid as `min(pool, entitlement)`, so the pool can never go negative.
- `slash` (oracle): the whole deposit goes to the pool; the unpaid part of any contracts linked to the intention returns to the buyers.
- `create_offer` (buyer), `cancel_offer`, `accept_offer` (farmer, bound to their own intention, at most 8 contracts per intention), `confirm_planting` (oracle), `confirm_delivery` (buyer or oracle), `fail_deal` (oracle).
- Reads: `quote_deposit`, `fill_ratio_bps`, `supply`, `demand`, `pool`, `get_intent`, `get_offer`, `get_deal`, `offer_count`, `bonus_bps_now`.
- Integer math only (basis points, `i128`). The lifetime of every entry is extended on each call (about 180 days on testnet, measured).
- Tests include: a single entry that pushes fill past 100% gets no bonus right, the pool never goes negative, `released ≤ locked`, double payment is refused, wrong roles are refused, slashing refunds the buyer, and the invariant *contract balance = open deposits + pool + unreleased escrow*.

## Known limits (stated openly)

- **Oracle trust.** Demand and verification belong to one oracle address; a malicious oracle could steer the pool. In production this needs satellite/ÇKS/cooperative data, multi-sig or several oracles. In the demo the oracle is a script.
- **Privacy is limited.** Crop, region and area are public on-chain (total fill is computed from them). Only the parcel / registry ID is hidden. This is **not a zero-knowledge proof**; the farmer's address is visible. Full privacy would need ZK or an off-chain aggregator.
- **The crowding share is a penalty.** Someone who plants a crowded crop loses the part of the deposit above 1×. That is a deliberate design choice (it funds the Balance Bonus) but it is not tuned to real farm economics; multipliers and bonus rates are fixed.
- **The bonus is capped by the pool balance** and goes to whoever is verified first; when the pool is empty the bonus is 0.
- The payment unit is testnet XLM. In production a stablecoin (USDC / TRYB) could be used; there is deliberately no dependency on a third-party testnet stablecoin.
- **The forecast model and the weather panel are samples.** The price model is a simple linear model (`P = A − B·Q`) with example parameters. The weather data is **simulated** (not real, no external service is called) and the risk is rule-based (frost, heat, dry / excessive rain). **Neither is AI**, and no real TÜİK / market / meteorological data is connected.
- **Demo mocks, no real services:** the passkey button only creates a browser WebAuthn credential that is not linked to any Stellar account (transactions are still signed with Freighter); the SEP-24 TRY ↔ XLM dialog is a scripted animation with a made-up rate, no anchor, no bank or identity fields, no money movement; the NDVI series is generated from the parcel commitment hash; the market price sparkline is sample data. All are labeled demo / simulated in the UI. Real passkey smart wallets, a real SEP-24 anchor, satellite NDVI and wholesale-market price feeds are roadmap items.
- The Freighter signing step could not be automated in tests; the same contract calls were tested with a key-signed script (`e2e.mjs`) and with SDK simulations.
- `@stellar/freighter-api` carries a moderate `semver` ReDoS advisory (`npm audit`); accepted for the demo.
- Deployed to testnet only (contract ID in `contract-id.testnet.txt` and `web/config.json`). No mainnet.

## Roadmap

1. Oracle: a price oracle such as Reflector, NDVI / ÇKS verification, several oracles.
2. Passkey smart wallets and SEP-24 for TRY in and out, so farmers never see a seed phrase.
3. Represent the future harvest as a Stellar asset and let farmers turn part of it into cash on the SDEX.
4. Zero-knowledge or an off-chain aggregator for crop and area privacy.
5. Hackathon: Stellar Hacks: Full Orbit, deadline 29 December 2026.
