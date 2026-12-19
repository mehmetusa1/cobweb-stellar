// Oracle SIMULASYONU: gercekte uydu (NDVI), ÇKS veya kooperatif verisi olmalidir.
// Bu betik "cobweb-oracle" kimligiyle imzalar (yalnizca testnet, degersiz anahtar).
//
//   node scripts/oracle.mjs plant   <teklifNo> <ciftciAdresi>    ekim dogrulandi (+%20)
//   node scripts/oracle.mjs deliver <teklifNo> <ciftciAdresi>    teslim dogrulandi (kalan %60)
//   node scripts/oracle.mjs fail    <teklifNo> <ciftciAdresi>    sozlesme basarisiz, kalan aliciya doner
//   node scripts/oracle.mjs harvest <ciftciAdresi> <urun> <revealHex>   hasat dogrula, teminat + prim
//   node scripts/oracle.mjs slash   <ciftciAdresi> <urun>        sahte beyan: teminat havuza
//   node scripts/oracle.mjs demand  <urun> <donum>               talep tahminini guncelle
//   node scripts/oracle.mjs status                               havuz ve teklifler
//   Bolge: komutun sonuna --region=cukurova veya --region=ege ekle (varsayilan konya).
import { configuredContract, invoke } from './lib.mjs';
const flag = process.argv.find((x) => x.startsWith('--region='));
const REGION = flag ? flag.slice(9) : 'konya';   // --region=cukurova | ege
const { contractId: id } = configuredContract();
const [cmd, a, b, c] = process.argv.slice(2).filter((x) => !x.startsWith('--'));
const run = (fn, params) => console.log(fn, '->', invoke(id, 'cobweb-oracle', fn, params));
const need = (...v) => { if (v.some((x) => !x)) { console.log('Eksik arguman. Kullanim icin dosyanin basina bak.'); process.exit(1); } };

switch (cmd) {
  case 'plant': need(a, b); run('confirm_planting', { offer_id: a, farmer: b }); break;
  case 'deliver': need(a, b); run('confirm_delivery', { offer_id: a, farmer: b, by: invoke(id, 'cobweb-oracle', 'oracle', {}, { send: false }) }); break;
  case 'fail': need(a, b); run('fail_deal', { offer_id: a, farmer: b }); break;
  case 'harvest': need(a, b, c); run('attest_harvest', { farmer: a, crop: b, region: REGION, reveal: c }); break;
  case 'slash': need(a, b); run('slash', { farmer: a, crop: b, region: REGION }); break;
  case 'demand': need(a, b); run('set_demand', { crop: a, region: REGION, demand: b }); break;
  case 'status': {
    console.log('havuz (stroop):', invoke(id, 'cobweb-oracle', 'pool', {}, { send: false }));
    const n = Number(invoke(id, 'cobweb-oracle', 'offer_count', {}, { send: false }));
    for (let i = 0; i < n; i++) console.log('teklif', i, JSON.stringify(invoke(id, 'cobweb-oracle', 'get_offer', { offer_id: i }, { send: false })));
    break;
  }
  default: console.log('Komut: plant | deliver | fail | harvest | slash | demand | status');
}
