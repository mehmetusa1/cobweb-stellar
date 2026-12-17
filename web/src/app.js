// Cobweb x Stellar: testnet arayuzu (THROWAWAY SPIKE). Sadece testnet.
import {
  rpc, Contract, TransactionBuilder, Networks, BASE_FEE, nativeToScVal, scValToNative, Address,
} from '@stellar/stellar-sdk';
import * as freighter from '@stellar/freighter-api';

const RPC_URL = 'https://soroban-testnet.stellar.org';
const HORIZON = 'https://horizon-testnet.stellar.org';
const EXPLORER = 'https://stellar.expert/explorer/testnet';
const REGION = 'konya';
const CROPS = [
  { id: 'patates', name: 'Patates' },
  { id: 'sogan', name: 'Soğan' },
  { id: 'domates', name: 'Domates' },
  { id: 'nohut', name: 'Nohut' },
  { id: 'mercimek', name: 'Mercimek' },
];
const CAP_BPS = 12000;
const ERRORS = {
  1: 'Kontrat zaten başlatılmış.', 2: 'Kontrat başlatılmamış.', 3: 'Bu ürün için talep tanımlı değil.',
  4: 'Kapasite doldu: bu ürün için sınır aşılıyor.', 5: 'Geçersiz miktar.',
  6: 'Kayıt bulunamadı.', 7: 'Bu kayıt zaten kapatılmış.', 8: 'Bu ürün için zaten niyet kaydettin.',
};

const $ = (id) => document.getElementById(id);
const server = new rpc.Server(RPC_URL);
let contract, readAccount;
let wallet = null; // kullanicinin public adresi
let market = {};   // crop -> { demand, supply, unitDeposit }
let selected = 'domates';
const plannedArea = () => { const v = parseInt($('area').value, 10); return v > 0 ? v : 0; };

const sym = (s) => nativeToScVal(s, { type: 'symbol' });
const i128 = (n) => nativeToScVal(BigInt(n), { type: 'i128' });
const xlm = (stroops) => (Number(stroops) / 1e7).toLocaleString('tr-TR', { maximumFractionDigits: 2 });

function explain(err) {
  const m = String(err && err.message ? err.message : err).match(/Error\(Contract, #(\d+)\)/);
  if (m && ERRORS[m[1]]) return ERRORS[m[1]];
  return String(err && err.message ? err.message : err).slice(0, 300);
}

async function read(method, ...args) {
  const acc = await server.getAccount(readAccount);
  const tx = new TransactionBuilder(acc, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(contract.call(method, ...args)).setTimeout(30).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  return scValToNative(sim.result.retval);
}

async function send(method, ...args) {
  const acc = await server.getAccount(wallet);
  let tx = new TransactionBuilder(acc, { fee: BASE_FEE, networkPassphrase: Networks.TESTNET })
    .addOperation(contract.call(method, ...args)).setTimeout(60).build();
  tx = await server.prepareTransaction(tx); // benzetim + yetkilendirme + ucret
  const signed = await freighter.signTransaction(tx.toXDR(), { networkPassphrase: Networks.TESTNET, address: wallet });
  if (signed.error) throw new Error(signed.error.message || 'Freighter imzayı reddetti.');
  const signedTx = TransactionBuilder.fromXDR(signed.signedTxXdr, Networks.TESTNET);
  const res = await server.sendTransaction(signedTx);
  if (res.status === 'ERROR') throw new Error('İşlem reddedildi.');
  let r = await server.getTransaction(res.hash);
  for (let i = 0; i < 30 && r.status === 'NOT_FOUND'; i++) {
    await new Promise((ok) => setTimeout(ok, 1000));
    r = await server.getTransaction(res.hash);
  }
  if (r.status !== 'SUCCESS') throw new Error('İşlem başarısız: ' + r.status);
  return { hash: res.hash, value: r.returnValue ? scValToNative(r.returnValue) : null };
}

function status(ratio) {
  if (ratio > 1.05) return { text: 'Yüksek arz fazlası riski', cls: 'bad', icon: '▲' };
  if (ratio >= 0.85) return { text: 'Dengeli', cls: 'ok', icon: '●' };
  return { text: 'Arz açığı potansiyeli', cls: 'low', icon: '▼' };
}
const multiplier = (r) => 1 + Math.max(0, r - 0.75) * 4;

async function refreshMarket() {
  const rows = await Promise.all(CROPS.map(async (c) => {
    const [demand, supply, unit] = await Promise.all([
      read('demand', sym(c.id), sym(REGION)),
      read('supply', sym(c.id), sym(REGION)),
      read('quote_deposit', sym(c.id), sym(REGION), i128(1)),
    ]);
    return [c.id, { demand: Number(demand), supply: Number(supply), unit: Number(unit) }];
  }));
  market = Object.fromEntries(rows);
  renderQuote();
}

const COLORS = { patates:'#86684a', sogan:'#94507f', domates:'#c4452d', nohut:'#d9bd62', mercimek:'#6f8a3c' };

function renderMarket() {
  const map = $('map'); map.replaceChildren();
  const capR = CAP_BPS / 10000;
  for (const c of CROPS) {
    const m = market[c.id]; if (!m) continue;
    const ratioNow = m.demand ? m.supply / m.demand : 0;
    const add = c.id === selected ? plannedArea() : 0;
    const ratio = m.demand ? (m.supply + add) / m.demand : 0;
    const st = status(ratio);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'parcel' + (c.id === selected ? ' sel' : '');
    b.style.gridArea = c.id;
    b.style.setProperty('--crop', COLORS[c.id]);
    b.setAttribute('aria-pressed', String(c.id === selected));
    b.setAttribute('aria-label', c.name + ': doluluk yüzde ' + Math.round(ratio * 100) + ', ' + st.text);
    const fillH = Math.min(ratioNow / capR, 1) * 100, dH = 100 / capR;
    const planH = Math.min(ratio / capR, 1) * 100;
    const mk = (cls) => { const s = document.createElement('span'); s.className = cls; b.appendChild(s); return s; };
    mk('fill').style.height = fillH + '%';
    if (planH > fillH) { const p = mk('plan'); p.style.bottom = fillH + '%'; p.style.height = (planH - fillH) + '%'; }
    const over = mk('over'); over.style.bottom = dH + '%'; over.style.height = Math.max(0, fillH - dH) + '%';
    mk('dline').style.bottom = dH + '%';
    const tag = mk('tag');
    const nm = document.createElement('b'); nm.textContent = c.name;
    const pc = document.createElement('span'); pc.textContent = st.icon + ' %' + Math.round(ratio * 100);
    tag.append(nm, pc);
    b.addEventListener('click', () => { selected = c.id; renderQuote(); });
    map.appendChild(b);
  }
}

let quoteSeq = 0;
async function renderQuote() {
  const seq = ++quoteSeq;
  const m = market[selected]; if (!m) return;
  const crop = CROPS.find((c) => c.id === selected);
  const add = plannedArea();
  const ratioNow = m.demand ? m.supply / m.demand : 0;
  const ratioAfter = m.demand ? (m.supply + add) / m.demand : 0, st = status(ratioAfter);
  const pct = (r) => '%' + Math.round(r * 100);
  $('selName').textContent = crop.name;
  $('selStatus').textContent = st.icon + ' ' + st.text + ', doluluk ' +
    (add ? pct(ratioNow) + ' → ' + pct(ratioAfter) : pct(ratioNow));
  $('selStatus').className = 'selstatus ' + st.cls;
  $('selMeta').textContent = m.supply + ' dönüm kayıtlı' + (add ? ', seninle ' + (m.supply + add) : '') +
    ', talep ' + m.demand + ' dönüm. Depozito çarpanı ' + multiplier(ratioAfter).toFixed(2).replace('.', ',') + '×.';
  renderMarket();
  const area = parseInt($('area').value, 10);
  const room = Math.floor(m.demand * CAP_BPS / 10000) - m.supply;
  $('room').textContent = 'Kapasitede ' + Math.max(0, room) + ' dönüm yer var.' +
    (area > room ? ' Bu miktar sınırı aşıyor, kontrat reddeder.' : '');
  if (!(area > 0)) { $('quote').textContent = '—'; return; }
  try {
    const q = await read('quote_deposit', sym(selected), sym(REGION), i128(area));
    if (seq !== quoteSeq) return;
    $('quote').textContent = xlm(q) + ' XLM depozito yatırırsın';
    $('go').disabled = !wallet;
  } catch (e) { if (seq === quoteSeq) $('quote').textContent = explain(e); }
}

async function refreshMine() {
  const box = $('mine'); box.replaceChildren();
  if (!wallet) { box.textContent = 'Cüzdan bağlı değil.'; return; }
  let any = false;
  for (const c of CROPS) {
    const it = await read('get_intent', new Address(wallet).toScVal(), sym(c.id), sym(REGION));
    if (!it) continue;
    any = true;
    const li = document.createElement('div'); li.className = 'mine';
    li.textContent = `${c.name}: ${it.area} dönüm · depozito ${xlm(it.deposit)} XLM · ` +
      (it.settled ? 'kapatıldı' : 'hasat onayı bekliyor');
    box.appendChild(li);
  }
  if (!any) box.textContent = 'Henüz niyet kaydın yok.';
}

function note(msg, kind = '') {
  const n = $('msg'); n.className = 'msg ' + kind; n.replaceChildren();
  if (typeof msg === 'string') n.textContent = msg; else n.appendChild(msg);
}

async function connect() {
  try {
    const conn = await freighter.isConnected();
    if (!conn.isConnected) { note('Freighter eklentisi bulunamadı. freighter.app adresinden kurup sayfayı yenile.', 'err'); return; }
    const acc = await freighter.requestAccess();
    if (acc.error) { note('Bağlantı reddedildi: ' + (acc.error.message || ''), 'err'); return; }
    const net = await freighter.getNetworkDetails();
    if (net.networkPassphrase !== Networks.TESTNET) {
      note('Freighter şu an testnet\'te değil. Freighter ayarlarından ağı "Test Net" yap, sonra tekrar bağlan.', 'err'); return;
    }
    await setWallet(acc.address);
    note('Cüzdan bağlandı (testnet).', 'ok');
  } catch (e) { note(explain(e), 'err'); }
}

async function setWallet(address) {
  wallet = address;
  $('wallet').textContent = wallet.slice(0, 6) + '…' + wallet.slice(-6);
  $('connect').textContent = 'Bağlandı';
  $('connect').disabled = true;
  await refreshBalance(); await refreshMine(); renderQuote();
}

async function autoConnect() {
  try {
    const allowed = await freighter.isAllowed();
    if (!allowed.isAllowed) return;
    const net = await freighter.getNetworkDetails();
    if (net.networkPassphrase !== Networks.TESTNET) return;
    const a = await freighter.getAddress();
    if (a.address) { await setWallet(a.address); note('Cüzdan otomatik bağlandı (testnet).', 'ok'); }
  } catch { /* sessizce gec: kullanici dugmeyle baglanir */ }
}

async function refreshBalance() {
  try {
    const r = await fetch(HORIZON + '/accounts/' + wallet);
    if (r.status === 404) {
      $('balance').textContent = 'Hesap testnet\'te fonlanmamış. Freighter\'da "Fund with Friendbot" ile 10.000 XLM al.';
      return;
    }
    const j = await r.json();
    const n = j.balances.find((b) => b.asset_type === 'native');
    $('balance').textContent = n ? Number(n.balance).toLocaleString('tr-TR') + ' XLM (testnet)' : '';
  } catch { $('balance').textContent = ''; }
}

async function declare() {
  const area = parseInt($('area').value, 10);
  $('go').disabled = true;
  note('Freighter\'da imzalamanı bekliyorum…');
  try {
    const out = await send('declare_intent', new Address(wallet).toScVal(), sym(selected), sym(REGION), i128(area));
    const a = document.createElement('a');
    a.href = EXPLORER + '/tx/' + out.hash; a.target = '_blank'; a.rel = 'noopener';
    a.textContent = 'İşlemi stellar.expert\'te gör';
    const wrap = document.createElement('span');
    wrap.append('Niyet kaydedildi, ' + xlm(out.value) + ' XLM depozito yatırıldı. ', a);
    note(wrap, 'ok');
    await refreshMarket(); await refreshMine(); await refreshBalance();
  } catch (e) { note(explain(e), 'err'); }
  $('go').disabled = !wallet;
}

async function boot() {
  const cfg = await (await fetch('config.json')).json();
  contract = new Contract(cfg.contractId);
  readAccount = cfg.readAccount;
  $('cid').textContent = cfg.contractId;
  $('cid').href = EXPLORER + '/contract/' + cfg.contractId;
  $('connect').addEventListener('click', connect);
  $('go').addEventListener('click', declare);
  $('area').addEventListener('input', renderQuote);
  try { await refreshMarket(); } catch (e) { note('Piyasa verisi okunamadı: ' + explain(e), 'err'); }
  autoConnect();
  setInterval(() => refreshMarket().catch(() => {}), 15000);
}
boot();
