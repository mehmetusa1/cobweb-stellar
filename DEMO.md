# Demo video flow (Stellar testnet)

[Türkçe](DEMO.tr.md)

The contract address is in `contract-id.testnet.txt` and `web/config.json`. Explorer: https://stellar.expert/explorer/testnet/contract/<ADDRESS>

Everything is free: test XLM comes from Friendbot, GitHub Pages and local tools cost nothing. No mainnet.

## Setup (once)

1. Install the **Freighter** extension in Chrome (freighter.app), create an account, set the network to **Test Net**.
2. Fund the account in Freighter: "Fund with Friendbot" (10,000 test XLM).
3. In the project folder start the server with `baslat.bat` (or `node serve.mjs`); http://127.0.0.1:5173/web/ opens.
   (Freighter does not work on `file://`, so a server is required.)
4. Open two terminals in the project folder: one for the **oracle** (`node scripts/oracle.mjs ...`), one spare.

## Clean start (before each take)

```
node scripts/seed.mjs      # new contract + sample data for 3 regions + 4 buyer offers (about 5 min)
node scripts/apply.mjs     # point the web app at the new contract
```
Reload the page. A farmer account can register one intention per crop and region; this script gives you a clean contract. To change the live Pages site, `git push` the updated `web/config.json`.

Seed data (Konya): potato 110%, onion 105%, tomato 70%, chickpea 40%, lentil 30%. Çukurova and Ege have sample data too (region switch, top right). The pool holds about 25.5 XLM. Offers: Konya chickpea (2 XLM/dönüm, 100 dönüm) and lentil (1.5 XLM/dönüm, 200 dönüm), Çukurova chickpea, Ege lentil.

## Suggested 3-minute narration

1. **Problem (15 s):** The Cobweb theorem. Open `sim/index.html`: the orange "without the system" line swings, the blue "with the system" line settles. Show the drought shock.
2. **Idea (15 s):** Before planting, everyone's intention is shared on-chain. Crowding is expensive, filling a gap is rewarded; buyers pay farmers in stages through escrow.
3. **Live demo (90–120 s)**, web app:
   - Show the map: potato 110% (▲ high oversupply risk), lentil 30% (▼ supply gap). The **Balance pool** holds crowding shares.
   - Switch region (top right) to show another market; flip the language with the EN/TR button.
   - "Connect with Freighter".
   - Pick **Lentil**, enter 100 dönüm. Under the deposit you see "comes back at harvest" and "up to X XLM Balance Bonus". Type a parcel in the box ("only its hash goes on-chain"). **Register intention**, approve in Freighter.
   - Scroll to **Forward purchase offers**, **Accept** the lentil offer for 100 dönüm and approve in Freighter. **20% reaches your wallet at once.**
   - **My contracts**: the stage strip shows "Accepted 20%". Press "Copy oracle command: verify planting".
   - Paste it in the oracle terminal and run it: planting verified, **40%** paid. Reload (the strip advances). Then the "verify delivery" command pays the remaining 60%.
   - **My intentions**: copy the "verify harvest" command and run it in the oracle terminal: the deposit refund plus the Balance Bonus reach your wallet and the pool shrinks.
   - Optionally run `attest_harvest` with a wrong parcel: the contract rejects it with `BadReveal` (the parcel commitment).
   - Pick **Potato**, enter 200 dönüm, register: before Freighter opens, the chain simulation returns **"Capacity reached"**. The contract, not the UI, enforces the limit.
   - Open "View the transaction on stellar.expert".
   - Optional extras (all labeled demo): the **Sign in with passkey** and **TRY ↔ XLM (SEP-24 demo)** buttons under the wallet row, the simulated NDVI chart in "My intentions", the weather panel. Say clearly that they are simulated.
4. **Honest limits (20 s):** The oracle is a script for now (production: NDVI / ÇKS / cooperative). Crop and area are public on-chain, only the parcel is hidden; this is not zero-knowledge. The weather panel and forecast model are simulated samples, not AI. Passkey, SEP-24 and satellite data are demo mocks here; real ones are on the roadmap.

## Oracle commands

```
node scripts/oracle.mjs status
node scripts/oracle.mjs plant   <offerNo> <farmerAddress>
node scripts/oracle.mjs deliver <offerNo> <farmerAddress>
node scripts/oracle.mjs fail    <offerNo> <farmerAddress>
node scripts/oracle.mjs harvest <farmerAddress> <crop> <revealHex>
node scripts/oracle.mjs slash   <farmerAddress> <crop>
node scripts/oracle.mjs demand  <crop> <dönüm>
# add --region=cukurova or --region=ege for the other regions (default konya)
```

`revealHex` is the opening code; the web app stores it only in this browser's `localStorage` (the button in "My intentions" gives you a ready-made command). If you clear browser data the opening code is lost and the harvest cannot be verified.

## Test identities (testnet only, worthless)

`stellar keys ls`: `cobweb-admin` (deployment / oracle change), `cobweb-oracle` (demand and verification), `cobweb-buyer` (buyer offers), `cobweb-seed` (sample farmer), `cobweb-test` (end-to-end test). Secret keys live under `~/.config/stellar`, not in the project. The scripts never read or print secret keys.
