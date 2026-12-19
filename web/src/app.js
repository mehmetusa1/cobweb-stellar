// Cobweb x Stellar v2: testnet arayuzu (ATILABILIR PROTOTIP). Sadece testnet.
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
const COLORS = { patates: '#86684a', sogan: '#94507f', domates: '#c4452d', nohut: '#d9bd62', mercimek: '#6f8a3c' };
// Bu parametreler ÖRNEKTİR, gerçek veri değildir: verim kg/dönüm, referans fiyat TL/kg, maliyet TL/dönüm.
const AGRO = {
  patates: { yield: 3500, price: 9, cost: 25000 }, sogan: { yield: 4000, price: 8, cost: 26000 },
  domates: { yield: 8000, price: 9, cost: 58000 }, nohut: { yield: 250, price: 45, cost: 9000 },
  mercimek: { yield: 220, price: 50, cost: 8800 },
};
const ERRORS = {
  1: 'Kontrat zaten başlatılmış.', 2: 'Kontrat başlatılmamış.', 3: 'Bu ürün için talep tanımlı değil.',
  4: 'Kapasite doldu: bu ürün için sınır aşılıyor.', 5: 'Geçersiz miktar.',
  6: 'Önce bu ürün için niyet kaydetmelisin.', 7: 'Bu kayıt zaten kapatılmış.', 8: 'Bu ürün için zaten niyet kaydettin.',
  9: 'Doğrulama kodu parsel taahhüdüyle eşleşmiyor.', 10: 'Teklif bulunamadı.', 11: 'Bu teklif kapanmış.',
  12: 'Teklifte bu kadar dönüm kalmadı.', 13: 'Niyetinde sözleşmeye ayrılmamış bu kadar dönüm yok.',
  14: 'Sözleşme bu aşamada değil.', 15: 'Kendi teklifini kabul edemezsin.', 16: 'Bu işlem için yetkin yok.',
  17: 'Sözleşme bulunamadı.', 18: 'Bu teklifi zaten kabul ettin.',
};

const $ = (id) => document.getElementById(id);
const server = new rpc.Server(RPC_URL);
let contract, contractId, readAccount;
let wallet = null;      // kullanicinin public adresi
let market = {};        // crop -> { demand, supply }
let baseDeposit = 100000;
let pool = 0;
let offers = [];        // [{ id, ...offer, deal }]
let selected = 'domates';
const plannedArea = () => { const v = parseInt($('area').value, 10); return v > 0 ? v : 0; };

const sym = (s) => nativeToScVal(s, { type: 'symbol' });
const i128 = (n) => nativeToScVal(BigInt(n), { type: 'i128' });
const u32 = (n) => nativeToScVal(Number(n), { type: 'u32' });
const bytes = (u8) => nativeToScVal(u8, { type: 'bytes' });
const addr = (a) => new Address(a).toScVal();
const xlm = (stroops) => (Number(stroops) / 1e7).toLocaleString('tr-TR', { maximumFractionDigits: 3 });
const short = (a) => a.slice(0, 5) + '…' + a.slice(-5);
const cropName = (id) => (CROPS.find((c) => c.id === id) || { name: id }).name;
const pct = (r) => '%' + Math.round(r * 100);

/** Güvenli DOM üretimi: veri her zaman textContent ile yazılır. */
function h(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') e.className = v; else if (k === 'style') Object.assign(e.style, v);
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else e.setAttribute(k, v);
  }
  e.append(...kids.filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}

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
  return sim.result && sim.result.retval ? scValToNative(sim.result.retval) : null;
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

// --- Modeller (kontratla aynı formüller) -----------------------------------
function status(ratio) {
  if (ratio > 1.05) return { text: 'Yüksek arz fazlası riski', cls: 'bad', icon: '▲' };
  if (ratio >= 0.85) return { text: 'Dengeli', cls: 'ok', icon: '●' };
  return { text: 'Arz açığı potansiyeli', cls: 'low', icon: '▼' };
}
const multiplier = (r) => 1 + Math.max(0, r - 0.75) * 4;
/** Kayıt anındaki doluluk -> prim hakkı (taban teminatın oranı). %85 altı 0,5; %100 üstü 0. */
function bonusRate(fillBefore) {
  if (fillBefore <= 0.85) return 0.5;
  if (fillBefore >= 1) return 0;
  return 0.5 * (1 - fillBefore) / 0.15;
}
/** Tahmin modeli: P = A − B·Q (B=1), denge fiyat endeksi 100. Örnek parametreler, yapay zekâ değil. */
function forecast(id, fill) {
  const a = AGRO[id];
  const idx = Math.max(30, Math.min(170, 100 - 100 * (fill - 1)));
  const profit = 100 * (a.yield * a.price * idx / 100 - a.cost);
  return { idx, profit };
}

// --- Veri yenileme ---------------------------------------------------------
async function refreshMarket() {
  const [rows, p] = await Promise.all([
    Promise.all(CROPS.map(async (c) => {
      const [demand, supply] = await Promise.all([read('demand', sym(c.id), sym(REGION)), read('supply', sym(c.id), sym(REGION))]);
      return [c.id, { demand: Number(demand), supply: Number(supply) }];
    })),
    read('pool'),
  ]);
  market = Object.fromEntries(rows);
  pool = Number(p);
  renderPool();
  renderQuote();
}

async function refreshOffers() {
  const n = Number(await read('offer_count'));
  const list = await Promise.all(Array.from({ length: n }, async (_, id) => {
    const o = await read('get_offer', u32(id));
    if (!o) return null;
    const deal = wallet ? await read('get_deal', u32(id), addr(wallet)) : null;
    return { id, buyer: o.buyer, crop: String(o.crop), price: Number(o.price), max: Number(o.max_area), left: Number(o.remaining), deal };
  }));
  offers = list.filter(Boolean);
  renderOffers();
  renderDeals();
}

const revealKey = (crop) => 'cobweb:reveal:' + contractId + ':' + wallet + ':' + crop;
let myIntents = {};

async function refreshMine() {
  myIntents = {};
  if (wallet) {
    await Promise.all(CROPS.map(async (c) => {
      const it = await read('get_intent', addr(wallet), sym(c.id), sym(REGION));
      if (it) myIntents[c.id] = it;
    }));
  }
  renderMine();
}

// --- Çizim -----------------------------------------------------------------
function renderPool() {
  $('pool').textContent = xlm(pool) + ' XLM';
}

function renderMarket() {
  const map = $('map'); map.replaceChildren();
  const capR = CAP_BPS / 10000;
  for (const c of CROPS) {
    const m = market[c.id]; if (!m) continue;
    const ratioNow = m.demand ? m.supply / m.demand : 0;
    const add = c.id === selected ? plannedArea() : 0;
    const ratio = m.demand ? (m.supply + add) / m.demand : 0;
    const st = status(ratio);
    const b = h('button', { type: 'button', class: 'parcel' + (c.id === selected ? ' sel' : ''), 'aria-pressed': String(c.id === selected),
      'aria-label': c.name + ': doluluk yüzde ' + Math.round(ratio * 100) + ', ' + st.text });
    b.style.gridArea = c.id;
    b.style.setProperty('--crop', COLORS[c.id]);
    const fillH = Math.min(ratioNow / capR, 1) * 100, dH = 100 / capR;
    const planH = Math.min(ratio / capR, 1) * 100;
    const mk = (cls) => { const s = h('span', { class: cls }); b.appendChild(s); return s; };
    mk('fill').style.height = fillH + '%';
    if (planH > fillH) { const p = mk('plan'); p.style.bottom = fillH + '%'; p.style.height = (planH - fillH) + '%'; }
    const over = mk('over'); over.style.bottom = dH + '%'; over.style.height = Math.max(0, fillH - dH) + '%';
    mk('dline').style.bottom = dH + '%';
    b.appendChild(h('span', { class: 'tag' }, h('b', {}, c.name), h('span', {}, st.icon + ' ' + pct(ratio))));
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
  $('selName').textContent = crop.name;
  $('selStatus').textContent = st.icon + ' ' + st.text + ', doluluk ' + (add ? pct(ratioNow) + ' → ' + pct(ratioAfter) : pct(ratioNow));
  $('selStatus').className = 'selstatus ' + st.cls;
  $('selMeta').textContent = m.supply + ' dönüm kayıtlı' + (add ? ', seninle ' + (m.supply + add) : '') +
    ', talep ' + m.demand + ' dönüm. Depozito çarpanı ' + multiplier(ratioAfter).toFixed(2).replace('.', ',') + '×.';
  const f = forecast(selected, ratioAfter);
  const tl = Math.round(f.profit / 1000) * 1000;
  $('forecast').textContent = 'Tahmin modeli: fiyat endeksi ' + Math.round(f.idx) + ' (denge 100). 100 dönümde tahmini net kâr ' +
    (tl < 0 ? '−' : '') + Math.abs(tl).toLocaleString('tr-TR') + ' TL. Fiyat riski: ' + (st.cls === 'bad' ? 'yüksek' : 'düşük') + '.';
  renderMarket();
  const area = parseInt($('area').value, 10);
  const room = Math.floor(m.demand * CAP_BPS / 10000) - m.supply;
  $('room').textContent = 'Kapasitede ' + Math.max(0, room) + ' dönüm yer var.' +
    (area > room ? ' Bu miktar sınırı aşıyor, kontrat reddeder.' : '');
  if (!(area > 0)) { $('quote').textContent = '—'; $('split').textContent = ''; return; }
  try {
    const q = Number(await read('quote_deposit', sym(selected), sym(REGION), i128(area)));
    if (seq !== quoteSeq) return;
    const back = area * baseDeposit, premium = q - back;
    const bonus = Math.min(pool, area * baseDeposit * bonusRate(ratioNow));
    $('quote').textContent = xlm(q) + ' XLM teminat yatırırsın';
    $('split').textContent = (premium > 0
      ? xlm(back) + ' XLM hasatta geri döner. ' + xlm(premium) + ' XLM kalabalık payıdır, iade edilmez, Denge havuzuna gider. '
      : 'Tamamı hasat doğrulanınca geri döner. ') +
      (bonus > 0 ? 'Arz açığını kapattığın için en çok ' + xlm(bonus) + ' XLM Denge Primi alabilirsin.' : 'Bu ürün dolu olduğu için prim hakkı yok.');
    $('go').disabled = !wallet;
  } catch (e) { if (seq === quoteSeq) $('quote').textContent = explain(e); }
}

function steps(deal) {
  const labels = ['Kabul: %20', 'Ekim doğrulandı: %40', 'Teslim: %100'];
  if (deal.stage === 3) return h('div', { class: 'steps failed' }, h('span', {}, 'Başarısız: ödenmemiş kısım alıcıya döndü'));
  return h('div', { class: 'steps' }, ...labels.map((l, i) => h('span', { class: i <= deal.stage ? 'done' : '' }, l)));
}

function copyBtn(text, label) {
  const b = h('button', { type: 'button', class: 'btn ghost small' }, label);
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text); b.textContent = 'Kopyalandı'; } catch { window.prompt('Komut:', text); }
    setTimeout(() => { b.textContent = label; }, 1800);
  });
  return b;
}

function renderOffers() {
  const box = $('offers'); box.replaceChildren();
  if (!offers.length) { box.textContent = 'Henüz alım teklifi yok.'; return; }
  for (const o of offers) {
    const c = CROPS.find((x) => x.id === o.crop);
    const el = h('div', { class: 'offer', style: { borderRightColor: COLORS[o.crop] || '#17222a' } });
    el.append(
      h('b', {}, (c ? c.name : o.crop) + ': ' + o.left + ' / ' + o.max + ' dönüm açık'),
      h('div', { class: 'muted' }, xlm(o.price) + ' XLM / dönüm · alıcı ' + short(o.buyer) + ' · kilitli tutar ' + xlm(o.price * o.left) + ' XLM'),
    );
    if (o.deal) {
      el.append(h('div', { class: 'muted' }, 'Bu teklifte ' + o.deal.area + ' dönümlük sözleşmen var.'), steps(o.deal));
    } else if (o.left > 0) {
      const mine = myIntents[o.crop];
      const free = mine && !mine.settled ? Number(mine.area) - Number(mine.contracted) : 0;
      const inp = h('input', { type: 'number', min: '1', step: '1', value: String(Math.min(free || 1, o.left)), 'aria-label': 'Sözleşmeye ayrılacak dönüm' });
      const btn = h('button', { type: 'button', class: 'btn small' }, 'Kabul et');
      btn.disabled = !wallet || !free;
      btn.addEventListener('click', () => accept(o, parseInt(inp.value, 10), btn));
      el.append(h('div', { class: 'row' }, inp, ' dönüm ', btn));
      el.append(h('div', { class: 'muted' }, !wallet ? 'Kabul için cüzdan bağla.' :
        !mine ? 'Önce ' + cropName(o.crop) + ' için niyet kaydet.' :
        free ? 'Niyetinde sözleşmeye ayrılmamış ' + free + ' dönüm var. Kabulde tutarın %20\'si hemen cüzdanına geçer.' :
        'Niyetinin tamamı sözleşmeye ayrılmış ya da kapanmış.'));
    }
    box.appendChild(el);
  }
}

function renderDeals() {
  const box = $('deals'); box.replaceChildren();
  const mine = offers.filter((o) => o.deal);
  if (!wallet) { box.textContent = 'Cüzdan bağlı değil.'; return; }
  if (!mine.length) { box.textContent = 'Henüz sözleşmen yok.'; return; }
  for (const o of mine) {
    const d = o.deal, total = Number(d.locked), got = Number(d.released);
    const el = h('div', { class: 'mine' },
      h('b', {}, cropName(o.crop) + ' · teklif ' + o.id + ': ' + d.area + ' dönüm'),
      h('div', { class: 'muted' }, 'Toplam ' + xlm(total) + ' XLM, şimdiye kadar ödenen ' + xlm(got) + ' XLM'),
      steps(d));
    if (d.stage === 0) el.append(copyBtn(`node scripts/oracle.mjs plant ${o.id} ${wallet}`, 'Oracle komutunu kopyala: ekim doğrula'));
    if (d.stage === 1) el.append(copyBtn(`node scripts/oracle.mjs deliver ${o.id} ${wallet}`, 'Oracle komutunu kopyala: teslim doğrula'));
    box.appendChild(el);
  }
}

function renderMine() {
  const box = $('mine'); box.replaceChildren();
  if (!wallet) { box.textContent = 'Cüzdan bağlı değil.'; return; }
  const ids = Object.keys(myIntents);
  if (!ids.length) { box.textContent = 'Henüz niyet kaydın yok.'; return; }
  for (const id of ids) {
    const it = myIntents[id];
    const el = h('div', { class: 'mine' },
      h('b', {}, cropName(id) + ': ' + it.area + ' dönüm'),
      h('div', { class: 'muted' }, 'Teminat ' + xlm(it.deposit) + ' XLM (geri dönen ' + xlm(it.deposit - it.premium) + ', kalabalık payı ' + xlm(it.premium) +
        ') · ' + (it.settled ? 'kapatıldı' : 'hasat onayı bekliyor') + (Number(it.contracted) ? ' · ' + it.contracted + ' dönüm sözleşmeli' : '')),
      h('div', { class: 'muted' }, 'Parsel taahhüdü: ' + [...it.commit].slice(0, 4).map((x) => x.toString(16).padStart(2, '0')).join('') + '…'));
    const rev = localStorage.getItem(revealKey(id));
    if (!it.settled) {
      if (rev) el.append(copyBtn(`node scripts/oracle.mjs harvest ${wallet} ${id} ${rev}`, 'Oracle komutunu kopyala: hasat doğrula'));
      else el.append(h('div', { class: 'muted' }, 'Açılış kodu bu tarayıcıda yok; parsel bilgisini yalnızca sen bilirsin.'));
    }
    box.appendChild(el);
  }
}

function note(msg, kind = '', id = 'msg') {
  const n = $(id); n.className = 'msg ' + kind; n.replaceChildren();
  if (typeof msg === 'string') n.textContent = msg; else n.appendChild(msg);
}
const txLink = (hash, text) => h('a', { href: EXPLORER + '/tx/' + hash, target: '_blank', rel: 'noopener' }, 'İşlemi stellar.expert\'te gör');

// --- Cüzdan ----------------------------------------------------------------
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
  $('wallet').textContent = short(wallet);
  $('connect').textContent = 'Bağlandı';
  $('connect').disabled = true;
  await refreshBalance(); await refreshMine(); await refreshOffers(); renderQuote();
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

// --- İşlemler --------------------------------------------------------------
const toHex = (u8) => [...u8].map((x) => x.toString(16).padStart(2, '0')).join('');

async function declare() {
  const area = parseInt($('area').value, 10);
  const parcel = $('parcel').value.trim();
  if (!parcel) { note('Parsel bilgisini yaz (ada/parsel no). Zincire yalnızca özeti (hash) gider.', 'err'); return; }
  $('go').disabled = true;
  note('Freighter\'da imzalamanı bekliyorum…');
  try {
    // Taahhüt: sha256(16 bayt tuz || parsel). Açılış kodu yalnızca bu tarayıcıda saklanır.
    const reveal = new Uint8Array([...crypto.getRandomValues(new Uint8Array(16)), ...new TextEncoder().encode(parcel)]);
    const commit = new Uint8Array(await crypto.subtle.digest('SHA-256', reveal));
    const out = await send('declare_intent', addr(wallet), sym(selected), sym(REGION), i128(area), bytes(commit));
    localStorage.setItem(revealKey(selected), toHex(reveal));
    note(h('span', {}, 'Niyet kaydedildi, ' + xlm(out.value) + ' XLM teminat yatırıldı. Parselin zincirde yalnızca özet olarak duruyor. ', txLink(out.hash)), 'ok');
    await refreshMarket(); await refreshMine(); await refreshOffers(); await refreshBalance();
  } catch (e) { note(explain(e), 'err'); }
  $('go').disabled = !wallet;
}

async function accept(o, area, btn) {
  if (!(area > 0)) { note('Dönüm miktarını yaz.', 'err', 'omsg'); return; }
  btn.disabled = true; note('Freighter\'da imzalamanı bekliyorum…', '', 'omsg');
  try {
    const out = await send('accept_offer', addr(wallet), u32(o.id), i128(area));
    note(h('span', {}, 'Teklif kabul edildi. İlk ödeme olarak ' + xlm(out.value) + ' XLM cüzdanına geçti. ', txLink(out.hash)), 'ok', 'omsg');
    await refreshOffers(); await refreshMine(); await refreshBalance();
  } catch (e) { note(explain(e), 'err', 'omsg'); btn.disabled = false; }
}

async function createOffer(ev) {
  ev.preventDefault();
  if (!wallet) { note('Teklif açmak için cüzdan bağla.', 'err', 'bmsg'); return; }
  const crop = $('bcrop').value, area = parseInt($('barea').value, 10), price = Math.round(parseFloat($('bprice').value) * 1e7);
  if (!(area > 0) || !(price > 0)) { note('Dönüm ve fiyat gir.', 'err', 'bmsg'); return; }
  note('Freighter\'da imzalamanı bekliyorum…', '', 'bmsg');
  try {
    const out = await send('create_offer', addr(wallet), sym(crop), sym(REGION), i128(price), i128(area));
    note(h('span', {}, 'Teklif ' + out.value + ' açıldı, ' + xlm(price * area) + ' XLM kontrata kilitlendi. ', txLink(out.hash)), 'ok', 'bmsg');
    await refreshOffers(); await refreshBalance();
  } catch (e) { note(explain(e), 'err', 'bmsg'); }
}

function updateBuyerTotal() {
  const a = parseInt($('barea').value, 10), p = parseFloat($('bprice').value);
  $('btotal').textContent = a > 0 && p > 0 ? 'Kilitlenecek tutar: ' + (a * p).toLocaleString('tr-TR', { maximumFractionDigits: 3 }) + ' XLM' : '';
}

async function boot() {
  const cfg = await (await fetch('config.json')).json();
  contractId = cfg.contractId;
  contract = new Contract(contractId);
  readAccount = cfg.readAccount;
  $('cid').textContent = contractId;
  $('cid').href = EXPLORER + '/contract/' + contractId;
  $('oracleAddr').textContent = cfg.oracle ? short(cfg.oracle) : 'tanımsız';
  $('bcrop').replaceChildren(...CROPS.map((c) => h('option', { value: c.id }, c.name)));
  $('connect').addEventListener('click', connect);
  $('go').addEventListener('click', declare);
  $('area').addEventListener('input', renderQuote);
  $('buyer').addEventListener('submit', createOffer);
  for (const id of ['barea', 'bprice']) $(id).addEventListener('input', updateBuyerTotal);
  updateBuyerTotal();
  try { baseDeposit = Number(await read('base_deposit')); } catch { /* varsayilan */ }
  try { await refreshMarket(); await refreshOffers(); } catch (e) { note('Piyasa verisi okunamadı: ' + explain(e), 'err'); }
  autoConnect();
  setInterval(() => { refreshMarket().then(refreshOffers).catch(() => {}); }, 20000);
}
boot();
