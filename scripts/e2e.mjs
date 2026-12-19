// Uctan uca kontrol (testnet): ciftci akisi + escrow + prim. Son seed.mjs kontratini kullanir.
// Kullanim: node scripts/e2e.mjs   (kimlik: cobweb-test ciftci olarak kullanilir)
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, NATIVE_SAC, ensureIdentity, invoke } from './lib.mjs';

const { contractId: id } = JSON.parse(readFileSync(join(ROOT, 'scripts', 'out', 'contract.json'), 'utf8'));
const farmer = ensureIdentity('cobweb-test');
const bal = () => BigInt(invoke(NATIVE_SAC, 'cobweb-test', 'balance', { id: farmer }, { send: false }));
const ok = (c, m) => { console.log((c ? 'OK   ' : 'HATA ') + m); if (!c) process.exitCode = 1; };
const reveal = Buffer.concat([randomBytes(16), Buffer.from('ADA-9/PARSEL-3')]);
const commit = createHash('sha256').update(reveal).digest('hex');
const crop = 'mercimek', area = 50;

console.log('kontrat', id);
const b0 = bal();
const dep = BigInt(invoke(id, 'cobweb-test', 'declare_intent', { farmer, crop, region: 'konya', area, commit }));
ok(dep === BigInt(area) * 100000n, 'niyet kaydedildi, teminat ' + dep + ' (1x, bos parsel)');
const first = BigInt(invoke(id, 'cobweb-test', 'accept_offer', { farmer, offer_id: 1, area }));
const total = BigInt(area) * 15_000_000n;
ok(first === total * 20n / 100n, 'kabulde %20 odendi: ' + first);
const plant = BigInt(invoke(id, 'cobweb-oracle', 'confirm_planting', { offer_id: 1, farmer }));
ok(plant === total * 20n / 100n, 'ekim dogrulandi, +%20: ' + plant);
try { invoke(id, 'cobweb-oracle', 'confirm_planting', { offer_id: 1, farmer }); ok(false, 'cift ekim onayi reddedilmedi'); }
catch (e) { ok(/#14/.test(e.message), 'cift ekim onayi reddedildi (#14)'); }
const last = BigInt(invoke(id, 'cobweb-oracle', 'confirm_delivery', { offer_id: 1, farmer, by: invoke(id, 'cobweb-oracle', 'oracle', {}, { send: false }) }));
ok(last === total * 60n / 100n, 'teslim, kalan %60: ' + last);
try { invoke(id, 'cobweb-oracle', 'attest_harvest', { farmer, crop, region: 'konya', reveal: randomBytes(20).toString('hex') }); ok(false, 'yanlis acilis kabul edildi'); }
catch (e) { ok(/#9/.test(e.message), 'yanlis parsel acilisi reddedildi (#9)'); }
const pool0 = BigInt(invoke(id, 'cobweb-oracle', 'pool', {}, { send: false }));
const paid = BigInt(invoke(id, 'cobweb-oracle', 'attest_harvest', { farmer, crop, region: 'konya', reveal: reveal.toString('hex') }));
const bonus = BigInt(area) * 100000n * 5000n / 10000n;
ok(paid === dep + bonus, `hasat dogrulandi: iade ${dep} + Denge Primi ${bonus}`);
const pool1 = BigInt(invoke(id, 'cobweb-oracle', 'pool', {}, { send: false }));
ok(pool0 - pool1 === bonus, 'havuz prim kadar azaldi: ' + pool0 + ' -> ' + pool1);
const b1 = bal();
const expected = first + plant + last + bonus, fee = expected - (b1 - b0);
ok(fee >= 0n && fee < 30_000_000n, 'cuzdan bakiyesi +' + (b1 - b0) + ' stroop; beklenen ' + expected + ' eksi ag ucreti ' + fee + ' (< 3 XLM)');
