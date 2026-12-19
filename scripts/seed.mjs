// Demo sifirlama: yeni kontrat kurar, ayarlar, ornek veriyi yazar. Yalnizca TESTNET.
// Kullanim:  node scripts/seed.mjs            -> kurar ve tohumlar, web/config.json'a DOKUNMAZ
//            node scripts/apply.mjs           -> arayuzu son kurulan kontrata baglar (web/config.json)
//            (node scripts/seed.mjs --apply kurar VE baglar)
// Her calistirmada yeni bir kontrat adresi olusur (eski veri etkilenmez). Ucretsizdir:
// testnet XLM'i Friendbot'tan gelir.
import { createHash, randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, NATIVE_SAC, stellar, ensureIdentity, address, invoke } from './lib.mjs';

const apply = process.argv.includes('--apply');
const BASE_DEPOSIT = 100000;   // 0,01 XLM / donum
const CAP_BPS = 12000;         // talebin %120'si

// bolge -> urun: [talep, tohum niyeti]. Dolulugu cesitlendirilmis ornek veri.
const MARKET = {
  konya:    { patates: [1000, 1100], sogan: [800, 840],  domates: [1200, 840],  nohut: [1000, 400], mercimek: [900, 270] }, // %110 %105 %70 %40 %30
  cukurova: { patates: [900, 450],   sogan: [700, 770],  domates: [1500, 1650], nohut: [600, 300],  mercimek: [500, 200] }, // %50 %110 %110 %50 %40
  ege:      { patates: [800, 560],   sogan: [600, 300],  domates: [1800, 1530], nohut: [400, 440],  mercimek: [700, 175] }, // %70 %50 %85 %110 %25
};
// alici teklifleri: [bolge, urun, donum basi fiyat (stroop), donum]. Konya'nin ilk iki teklifi e2e.mjs'in varsayimidir.
const OFFERS = [['konya', 'nohut', 20_000_000, 100], ['konya', 'mercimek', 15_000_000, 200],
  ['cukurova', 'nohut', 18_000_000, 120], ['ege', 'mercimek', 16_000_000, 150]];
// hasat dogrulamasi yapilacak tohum niyetleri (havuzu doldurur, gizli acilimi gosterir)
const ATTEST = [['konya', 'patates'], ['konya', 'sogan']];

const log = (...a) => console.log(...a);
const adminAddr = address('cobweb-admin');
const oracleAddr = ensureIdentity('cobweb-oracle');
ensureIdentity('cobweb-buyer');
const seedAddr = address('cobweb-seed');

log('1/5 kontrat kuruluyor (testnet)...');
const wasm = join(ROOT, 'target', 'wasm32v1-none', 'release', 'cobweb.wasm');
const id = stellar(['contract', 'deploy', '--wasm', wasm, '--source', 'cobweb-admin', '--network', 'testnet']).split('\n').pop();
log('   kontrat:', id);

log('2/5 init (admin, oracle, token=yerel XLM)...');
invoke(id, 'cobweb-admin', 'init', { admin: adminAddr, oracle: oracleAddr, token: NATIVE_SAC, base_deposit: BASE_DEPOSIT, cap_bps: CAP_BPS });

log('3/5 talep tahminleri (oracle)...');
for (const [region, crops] of Object.entries(MARKET))
  for (const [crop, [demand]] of Object.entries(crops)) invoke(id, 'cobweb-oracle', 'set_demand', { crop, region, demand });

log('4/5 ornek ciftci niyetleri (parsel taahhutlu)...');
const reveals = {};
for (const [region, crops] of Object.entries(MARKET)) {
  for (const [crop, [, area]] of Object.entries(crops)) {
    const reveal = Buffer.concat([randomBytes(16), Buffer.from(`ADA-${crop.toUpperCase()}-1/PARSEL-7`)]);
    reveals[region + '/' + crop] = reveal.toString('hex');
    const commit = createHash('sha256').update(reveal).digest('hex');
    invoke(id, 'cobweb-seed', 'declare_intent', { farmer: seedAddr, crop, region, area, commit });
    log('   ', region, crop, area, 'donum');
  }
}
mkdirSync(join(ROOT, 'scripts', 'out'), { recursive: true });
writeFileSync(join(ROOT, 'scripts', 'out', 'reveals.json'), JSON.stringify({ contractId: id, farmer: seedAddr, reveals }, null, 2));
for (const [region, crop] of ATTEST) {
  const paid = invoke(id, 'cobweb-oracle', 'attest_harvest', { farmer: seedAddr, crop, region, reveal: reveals[region + '/' + crop] });
  log('    hasat dogrulandi:', region, crop, '-> odenen', paid, 'stroop (parsel taahhudu eslesti)');
}

log('5/5 alici teklifleri (escrow)...');
const buyerAddr = address('cobweb-buyer');
for (const [region, crop, price, max_area] of OFFERS) {
  const n = invoke(id, 'cobweb-buyer', 'create_offer', { buyer: buyerAddr, crop, region, price, max_area });
  log('    teklif', n, region, crop, max_area, 'donum x', price, 'stroop');
}

const readAccount = seedAddr;
const out = { contractId: id, readAccount, oracle: oracleAddr };
writeFileSync(join(ROOT, 'scripts', 'out', 'contract.json'), JSON.stringify(out, null, 2));
log('\npool:', invoke(id, 'cobweb-oracle', 'pool', {}, { send: false }), 'stroop');
if (apply) {
  writeFileSync(join(ROOT, 'web', 'config.json'), JSON.stringify(out, null, 2) + '\n');
  writeFileSync(join(ROOT, 'contract-id.testnet.txt'), id + '\n');
  log('web/config.json guncellendi.');
} else {
  log('web/config.json DEGISMEDI. Okuma kontrolunden sonra: node scripts/seed.mjs --apply (yeni kontrat kurar) ya da config.json\'u elle guncelle.');
}
