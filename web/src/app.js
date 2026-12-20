// Cobweb x Stellar v2: testnet arayuzu (Testnet MVP). Sadece testnet. Iki dilli: TR / EN.
import {
  rpc, Contract, TransactionBuilder, Networks, BASE_FEE, nativeToScVal, scValToNative, Address,
} from '@stellar/stellar-sdk';
import * as freighter from '@stellar/freighter-api';

const RPC_URL = 'https://soroban-testnet.stellar.org';
const HORIZON = 'https://horizon-testnet.stellar.org';
const EXPLORER = 'https://stellar.expert/explorer/testnet';
const CROP_IDS = ['patates', 'sogan', 'domates', 'nohut', 'mercimek'];
const CROP_NAMES = {
  tr: { patates: 'Patates', sogan: 'Soğan', domates: 'Domates', nohut: 'Nohut', mercimek: 'Mercimek' },
  en: { patates: 'Potato', sogan: 'Onion', domates: 'Tomato', nohut: 'Chickpea', mercimek: 'Lentil' },
};
const REGION_IDS = ['konya', 'cukurova', 'ege'];
const REGION_NAMES = { konya: 'Konya', cukurova: 'Çukurova', ege: 'Ege' };
const CAP_BPS = 12000;
const COLORS = { patates: '#86684a', sogan: '#94507f', domates: '#c4452d', nohut: '#d9bd62', mercimek: '#6f8a3c' };
// Bu parametreler ÖRNEKTİR / SAMPLE values, not real data: yield kg/dönüm, price TL/kg, cost TL/dönüm.
const AGRO = {
  patates: { yield: 3500, price: 9, cost: 25000 }, sogan: { yield: 4000, price: 8, cost: 26000 },
  domates: { yield: 8000, price: 9, cost: 58000 }, nohut: { yield: 250, price: 45, cost: 9000 },
  mercimek: { yield: 220, price: 50, cost: 8800 },
};
// SİMÜLE örnek hava verisi (gerçek değil, dış servis çağrılmaz): 7 gün, min/max °C ve yağış mm.
const WEATHER = {
  konya:    { tmin: [-1, 0, 2, 3, 1, -2, 0],  tmax: [9, 11, 13, 14, 12, 8, 10],     rain: [0, 0, 2, 0, 0, 0, 1] },
  cukurova: { tmin: [8, 9, 10, 9, 11, 10, 9], tmax: [22, 24, 26, 27, 25, 24, 23],  rain: [0, 5, 12, 0, 0, 3, 0] },
  ege:      { tmin: [6, 7, 5, 8, 9, 7, 6],    tmax: [19, 21, 20, 23, 22, 22, 20],  rain: [10, 14, 12, 0, 8, 6, 9] },
};
// Ürün duyarlılığı: kural tabanlı risk puanı ağırlıkları.
const SENS = {
  patates: { frost: 2, heat: 1, dry: 2, wet: 1 }, sogan: { frost: 1, heat: 1, dry: 2, wet: 1 },
  domates: { frost: 3, heat: 3, dry: 2, wet: 1 }, nohut: { frost: 1, heat: 1, dry: 1, wet: 1 },
  mercimek: { frost: 1, heat: 1, dry: 1, wet: 1 },
};

const ERRORS = {
  tr: {
    1: 'Kontrat zaten başlatılmış.', 2: 'Kontrat başlatılmamış.', 3: 'Bu ürün için talep tanımlı değil.',
    4: 'Kapasite doldu: bu ürün için sınır aşılıyor.', 5: 'Geçersiz miktar.',
    6: 'Önce bu ürün için niyet kaydetmelisin.', 7: 'Bu kayıt zaten kapatılmış.', 8: 'Bu ürün için zaten niyet kaydettin.',
    9: 'Doğrulama kodu parsel taahhüdüyle eşleşmiyor.', 10: 'Teklif bulunamadı.', 11: 'Bu teklif kapanmış.',
    12: 'Teklifte bu kadar dönüm kalmadı.', 13: 'Niyetinde sözleşmeye ayrılmamış bu kadar dönüm yok.',
    14: 'Sözleşme bu aşamada değil.', 15: 'Kendi teklifini kabul edemezsin.', 16: 'Bu işlem için yetkin yok.',
    17: 'Sözleşme bulunamadı.', 18: 'Bu teklifi zaten kabul ettin.', 19: 'Bir niyete en fazla 8 sözleşme bağlanabilir.',
  },
  en: {
    1: 'Contract is already initialized.', 2: 'Contract is not initialized.', 3: 'No demand is defined for this crop.',
    4: 'Capacity reached: this would exceed the limit for this crop.', 5: 'Invalid amount.',
    6: 'Register an intention for this crop first.', 7: 'This record is already closed.', 8: 'You already registered an intention for this crop.',
    9: 'The reveal code does not match the parcel commitment.', 10: 'Offer not found.', 11: 'This offer is closed.',
    12: 'Not enough area left in the offer.', 13: 'Your intention does not have that much unassigned area.',
    14: 'The contract is not at this stage.', 15: 'You cannot accept your own offer.', 16: 'You are not authorized for this action.',
    17: 'Contract not found.', 18: 'You already accepted this offer.', 19: 'At most 8 contracts can be linked to one intention.',
  },
};

// --- Cok dillilik -----------------------------------------------------------
const STR = {
  tr: {
    title: 'Bu sezon herkes ne ekiyor? · Cobweb × Stellar (testnet)',
    hdrNote: 'Testnet MVP. Değersiz test XLM\'i, örnek veri.', navSim: 'Simülatör', langBtn: 'EN', langAria: 'Switch to English',
    h1: 'Bu sezon herkes ne ekiyor?',
    lead: (r) => `${r}, 2027 ekim sezonu için kayıtlı niyetler. Bir parsele tıkla, doluluğunu ve teminatını gör, sonra kendi niyetini yaz.`,
    regionLbl: 'Bölge', walletLbl: 'Cüzdan:', notConnected: 'bağlı değil', connectBtn: 'Freighter ile bağlan', connectedBtn: 'Bağlandı',
    mapAria: (r) => `${r} parselleri: ürün başına kayıtlı niyet`,
    mapCap: 'Renkli alan kayıtlı niyet. Kesikli çizgi talebin tamamı (%100), çizgili alan talebin üstü. Üst kenar talebin %120\'si, yani kapasite sınırı.',
    areaLbl: 'Kaç dönüm ekeceksin?', parcelLbl: 'Parsel bilgisi (ada/parsel no). Zincire yalnızca özeti gider.',
    go: 'Niyeti kaydet',
    poolH: 'Denge havuzu',
    poolNote: 'Kalabalık ürüne ekenlerin iade edilmeyen payı burada birikir. Arz açığı olan ürüne geçen çiftçi, hasadı doğrulanınca bu havuzdan prim alır.',
    offersH: 'Sözleşmeli alım teklifleri',
    offersNote: 'Alıcı parayı kontrata kilitler. Çiftçi kabul edince %20 hemen, ekim doğrulanınca %20, teslimde kalan %60 ödenir.',
    buyerSum: 'Alıcıysan teklif aç', bcropLbl: 'Ürün', bareaLbl: 'Kaç dönüm alacaksın?', bpriceLbl: 'Dönüm başına fiyat (XLM)',
    bsubmit: 'Teklifi aç ve parayı kilitle',
    mineH: 'Kayıtlarım', dealsH: 'Sözleşmelerim',
    weatherH: 'Hava ve ekim riski (simüle)',
    weatherNote: 'Simüle edilmiş örnek hava verisi; gerçek değildir ve dış servis çağrılmaz. Risk, kural tabanlıdır (don ≤ 0°, sıcak ≥ 35°, haftalık yağış < 5 mm kuru, > 40 mm aşırı). Yapay zekâ değildir.',
    footer1: 'Kontrat:',
    footer2: (o) => `Oracle: ${o}. Talep ve doğrulama şimdilik bir betikle simüle ediliyor; gerçekte uydu (NDVI), ÇKS veya kooperatif verisi olmalı.`,
    footer3: 'Ürün, bölge ve dönüm zincirde herkese açık (toplam doluluk bunlardan hesaplanıyor). Gizlenen yalnızca parsel bilgisi: zincirde <code class="cmd">sha256(tuz ‖ parsel)</code> durur, açılışı hasat doğrulamasında yapılır. Bu sıfır bilgi ispatı değildir.',
    footer4: 'Tahmin modeli ve hava verisi örnektir; basit kurallarla çalışır, yapay zekâ değildir.',
    oracleUndef: 'tanımsız',
    stHigh: 'Yüksek arz fazlası riski', stOk: 'Dengeli', stLow: 'Arz açığı potansiyeli',
    aria: (n, p, s) => `${n}: doluluk yüzde ${p}, ${s}`,
    selStatus: (icon, s, a, b) => `${icon} ${s}, doluluk ${a}${b ? ' → ' + b : ''}`,
    selMeta: (sup, plus, dem, mult) => `${sup} dönüm kayıtlı${plus ? ', seninle ' + plus : ''}, talep ${dem} dönüm. Depozito çarpanı ${mult}×.`,
    forecast: (idx, tl, risk) => `Tahmin modeli: fiyat endeksi ${idx} (denge 100). 100 dönümde tahmini net kâr ${tl} TL. Fiyat riski: ${risk}.`,
    riskHigh: 'yüksek', riskLow: 'düşük',
    room: (n, over) => `Kapasitede ${n} dönüm yer var.${over ? ' Bu miktar sınırı aşıyor, kontrat reddeder.' : ''}`,
    quote: (x) => `${x} XLM teminat yatırırsın`,
    splitPrem: (back, prem) => `${back} XLM hasatta geri döner. ${prem} XLM kalabalık payıdır, iade edilmez, Denge havuzuna gider. `,
    splitFull: 'Tamamı hasat doğrulanınca geri döner. ',
    splitBonus: (x) => `Arz açığını kapattığın için en çok ${x} XLM Denge Primi alabilirsin.`,
    splitNoBonus: 'Bu ürün dolu olduğu için prim hakkı yok.',
    stepAccept: 'Kabul: %20', stepPlant: 'Ekim doğrulandı: %40', stepDeliver: 'Teslim: %100',
    stepFailed: 'Başarısız: ödenmemiş kısım alıcıya döndü',
    copyCmd: 'Oracle komutunu kopyala: ', copied: 'Kopyalandı', cmdPlant: 'ekim doğrula', cmdDeliver: 'teslim doğrula', cmdHarvest: 'hasat doğrula',
    noOffers: 'Henüz bu bölgede alım teklifi yok.', loading: 'Yükleniyor…',
    offerHead: (n, l, m) => `${n}: ${l} / ${m} dönüm açık`,
    offerMeta: (p, b, locked) => `${p} XLM / dönüm · alıcı ${b} · kilitli tutar ${locked} XLM`,
    hasDeal: (a) => `Bu teklifte ${a} dönümlük sözleşmen var.`,
    accept: 'Kabul et', acceptUnit: ' dönüm ', acceptAria: 'Sözleşmeye ayrılacak dönüm',
    needWallet: 'Kabul için cüzdan bağla.', needIntent: (n) => `Önce ${n} için niyet kaydet.`,
    freeInfo: (n) => `Niyetinde sözleşmeye ayrılmamış ${n} dönüm var. Kabulde tutarın %20'si hemen cüzdanına geçer.`,
    noFree: 'Niyetinin tamamı sözleşmeye ayrılmış ya da kapanmış.',
    noWallet: 'Cüzdan bağlı değil.', noDeals: 'Henüz sözleşmen yok.', noIntents: 'Henüz bu bölgede niyet kaydın yok.',
    dealHead: (n, r, id, a) => `${n} · ${r} · teklif ${id}: ${a} dönüm`,
    dealMeta: (tot, got) => `Toplam ${tot} XLM, şimdiye kadar ödenen ${got} XLM`,
    mineHead: (n, a) => `${n}: ${a} dönüm`,
    mineMeta: (dep, back, prem, settled, con) => `Teminat ${dep} XLM (geri dönen ${back}, kalabalık payı ${prem}) · ${settled ? 'kapatıldı' : 'hasat onayı bekliyor'}${con ? ' · ' + con + ' dönüm sözleşmeli' : ''}`,
    mineCommit: (h) => `Parsel taahhüdü: ${h}…`,
    noReveal: 'Açılış kodu bu tarayıcıda yok; parsel bilgisini yalnızca sen bilirsin.',
    txLink: 'İşlemi stellar.expert\'te gör',
    waitSign: 'Freighter\'da imzalamanı bekliyorum…',
    needParcel: 'Parsel bilgisini yaz (ada/parsel no). Zincire yalnızca özeti (hash) gider.',
    declared: (x) => `Niyet kaydedildi, ${x} XLM teminat yatırıldı. Parselin zincirde yalnızca özet olarak duruyor. `,
    needArea: 'Dönüm miktarını yaz.',
    accepted: (x) => `Teklif kabul edildi. İlk ödeme olarak ${x} XLM cüzdanına geçti. `,
    needWalletOffer: 'Teklif açmak için cüzdan bağla.', needAreaPrice: 'Dönüm ve fiyat gir.',
    offerOpened: (id, x) => `Teklif ${id} açıldı, ${x} XLM kontrata kilitlendi. `,
    lockTotal: (x) => `Kilitlenecek tutar: ${x} XLM`,
    noFreighter: 'Freighter eklentisi bulunamadı. freighter.app adresinden kurup sayfayı yenile.',
    denied: (m) => `Bağlantı reddedildi: ${m}`,
    wrongNet: 'Freighter şu an testnet\'te değil. Freighter ayarlarından ağı "Test Net" yap, sonra tekrar bağlan.',
    connected: 'Cüzdan bağlandı (testnet).', autoConnected: 'Cüzdan otomatik bağlandı (testnet).',
    unfunded: 'Hesap testnet\'te fonlanmamış. Freighter\'da "Fund with Friendbot" ile 10.000 XLM al.',
    marketFail: 'Piyasa verisi okunamadı: ',
    signRejected: 'Freighter imzayı reddetti.', txRejected: 'İşlem reddedildi.', txFailed: 'İşlem başarısız: ',
    wxDay: 'Gün', wxTemp: 'Sıcaklık °C', wxRain: 'Yağış mm',
    wxFrost: 'don', wxHeat: 'sıcak stresi', wxDry: 'kuru hafta', wxWet: 'aşırı yağış',
    wxNone: 'Belirgin tehlike yok.', wxHazards: (list) => 'Tehlikeler: ' + list + '.',
    wxRisk: (c, lvl) => `${c} için ekim riski: ${lvl}.`,
    lvlLow: 'düşük', lvlMid: 'orta', lvlHigh: 'yüksek',
  },
  en: {
    title: 'What is everyone planting this season? · Cobweb × Stellar (testnet)',
    hdrNote: 'Testnet MVP. Worthless test XLM, sample data.', navSim: 'Simulator', langBtn: 'TR', langAria: 'Türkçe\'ye geç',
    h1: 'What is everyone planting this season?',
    lead: (r) => `Registered planting intentions for ${r}, 2027 season. Click a plot to see how full it is and what the deposit is, then register your own intention.`,
    regionLbl: 'Region', walletLbl: 'Wallet:', notConnected: 'not connected', connectBtn: 'Connect with Freighter', connectedBtn: 'Connected',
    mapAria: (r) => `${r} plots: registered intention per crop`,
    mapCap: 'Colored area is registered intention. The dashed line is full demand (100%), the hatched area is above demand. The top edge is 120% of demand, the capacity limit.',
    areaLbl: 'How much will you plant (decare)?', parcelLbl: 'Parcel info (block/parcel no). Only its hash goes on-chain.',
    go: 'Register intention',
    poolH: 'Balance pool',
    poolNote: 'The non-refundable crowding share paid by those who plant crowded crops accumulates here. A farmer who switches to an under-supplied crop gets a bonus from this pool once the harvest is verified.',
    offersH: 'Forward purchase offers',
    offersNote: 'The buyer locks the money in the contract. When a farmer accepts, 20% is paid at once, 20% when planting is verified, and the remaining 60% on delivery.',
    buyerSum: 'Open an offer as a buyer', bcropLbl: 'Crop', bareaLbl: 'How many decare will you buy?', bpriceLbl: 'Price per decare (XLM)',
    bsubmit: 'Open offer and lock funds',
    mineH: 'My intentions', dealsH: 'My contracts',
    weatherH: 'Weather and planting risk (simulated)',
    weatherNote: 'Simulated sample weather data; it is not real and no external service is called. Risk is rule-based (frost ≤ 0°, heat ≥ 35°, weekly rain < 5 mm dry, > 40 mm excessive). It is not AI.',
    footer1: 'Contract:',
    footer2: (o) => `Oracle: ${o}. Demand and verification are simulated by a script for now; in production they should come from satellite (NDVI), farmer-registry or cooperative data.`,
    footer3: 'Crop, region and area are public on-chain (total fill is computed from them). Only the parcel info is hidden: <code class="cmd">sha256(salt ‖ parcel)</code> is stored on-chain and opened at harvest verification. This is not a zero-knowledge proof.',
    footer4: 'The forecast model and weather data are samples; they use simple rules and are not AI.',
    oracleUndef: 'undefined',
    stHigh: 'High oversupply risk', stOk: 'Balanced', stLow: 'Supply gap potential',
    aria: (n, p, s) => `${n}: fill ${p} percent, ${s}`,
    selStatus: (icon, s, a, b) => `${icon} ${s}, fill ${a}${b ? ' → ' + b : ''}`,
    selMeta: (sup, plus, dem, mult) => `${sup} decare registered${plus ? ', ' + plus + ' with you' : ''}, demand ${dem} decare. Deposit multiplier ${mult}×.`,
    forecast: (idx, tl, risk) => `Forecast model: price index ${idx} (balance 100). Estimated net profit for 100 decare: ${tl} TRY. Price risk: ${risk}.`,
    riskHigh: 'high', riskLow: 'low',
    room: (n, over) => `There is room for ${n} more decare.${over ? ' This amount exceeds the limit; the contract will reject it.' : ''}`,
    quote: (x) => `You deposit ${x} XLM`,
    splitPrem: (back, prem) => `${back} XLM comes back at harvest. ${prem} XLM is the crowding share: it is not refunded and goes to the Balance pool. `,
    splitFull: 'All of it comes back once the harvest is verified. ',
    splitBonus: (x) => `For filling a supply gap you can earn up to ${x} XLM Balance Bonus.`,
    splitNoBonus: 'No bonus right: this crop is already full.',
    stepAccept: 'Accepted: 20%', stepPlant: 'Planting verified: 40%', stepDeliver: 'Delivered: 100%',
    stepFailed: 'Failed: the unpaid part went back to the buyer',
    copyCmd: 'Copy oracle command: ', copied: 'Copied', cmdPlant: 'verify planting', cmdDeliver: 'verify delivery', cmdHarvest: 'verify harvest',
    noOffers: 'No purchase offers in this region yet.', loading: 'Loading…',
    offerHead: (n, l, m) => `${n}: ${l} / ${m} decare open`,
    offerMeta: (p, b, locked) => `${p} XLM / decare · buyer ${b} · locked ${locked} XLM`,
    hasDeal: (a) => `You have a ${a} decare contract on this offer.`,
    accept: 'Accept', acceptUnit: ' decare ', acceptAria: 'Area to assign to the contract (decare)',
    needWallet: 'Connect a wallet to accept.', needIntent: (n) => `Register an intention for ${n} first.`,
    freeInfo: (n) => `${n} decare of your intention is not yet assigned to a contract. On accept, 20% of the amount reaches your wallet at once.`,
    noFree: 'Your whole intention is already assigned to contracts, or it is closed.',
    noWallet: 'Wallet not connected.', noDeals: 'You have no contracts yet.', noIntents: 'You have no intentions in this region yet.',
    dealHead: (n, r, id, a) => `${n} · ${r} · offer ${id}: ${a} decare`,
    dealMeta: (tot, got) => `Total ${tot} XLM, paid so far ${got} XLM`,
    mineHead: (n, a) => `${n}: ${a} decare`,
    mineMeta: (dep, back, prem, settled, con) => `Deposit ${dep} XLM (refundable ${back}, crowding share ${prem}) · ${settled ? 'closed' : 'awaiting harvest verification'}${con ? ' · ' + con + ' decare under contract' : ''}`,
    mineCommit: (h) => `Parcel commitment: ${h}…`,
    noReveal: 'The reveal code is not in this browser; only you know the parcel info.',
    txLink: 'View the transaction on stellar.expert',
    waitSign: 'Waiting for you to sign in Freighter…',
    needParcel: 'Enter the parcel info (block/parcel no). Only its hash goes on-chain.',
    declared: (x) => `Intention registered, ${x} XLM deposited. Your parcel is on-chain only as a hash. `,
    needArea: 'Enter the area in decare.',
    accepted: (x) => `Offer accepted. ${x} XLM reached your wallet as the first payment. `,
    needWalletOffer: 'Connect a wallet to open an offer.', needAreaPrice: 'Enter area and price.',
    offerOpened: (id, x) => `Offer ${id} opened, ${x} XLM locked in the contract. `,
    lockTotal: (x) => `Amount to lock: ${x} XLM`,
    noFreighter: 'Freighter extension not found. Install it from freighter.app and reload the page.',
    denied: (m) => `Connection rejected: ${m}`,
    wrongNet: 'Freighter is not on testnet. Switch the network to "Test Net" in Freighter settings, then connect again.',
    connected: 'Wallet connected (testnet).', autoConnected: 'Wallet connected automatically (testnet).',
    unfunded: 'This account is not funded on testnet. Use "Fund with Friendbot" in Freighter to get 10,000 XLM.',
    marketFail: 'Could not read market data: ',
    signRejected: 'Freighter rejected the signature.', txRejected: 'Transaction rejected.', txFailed: 'Transaction failed: ',
    wxDay: 'Day', wxTemp: 'Temp °C', wxRain: 'Rain mm',
    wxFrost: 'frost', wxHeat: 'heat stress', wxDry: 'dry week', wxWet: 'excess rain',
    wxNone: 'No notable hazard.', wxHazards: (list) => 'Hazards: ' + list + '.',
    wxRisk: (c, lvl) => `Planting risk for ${c}: ${lvl}.`,
    lvlLow: 'low', lvlMid: 'medium', lvlHigh: 'high',
  },
};
Object.assign(STR.tr, {
  demoRow: 'Demo araçları (simüle, gerçek servis yok):', passkeyBtn: 'Passkey ile giriş (demo)', sepBtn: 'TL ↔ XLM (SEP-24 demo)',
  passkeyOk: (id) => `Demo passkey oluşturuldu (kimlik ${id}…). Yalnızca bu tarayıcıda durur, bir Stellar hesabına bağlı değildir; işlemler yine Freighter ile imzalanır.`,
  passkeyNo: 'Bu tarayıcı veya bağlam passkey oluşturmayı desteklemiyor (https veya localhost gerekir). Demo olarak atlandı.',
  passkeyCancel: 'Passkey oluşturma iptal edildi.',
  sepTitle: 'TL ↔ XLM (SEP-24 demo)',
  sepNote: 'Bu bir demodur: gerçek bir anchor\'a bağlı değildir, para hareketi olmaz, banka veya kimlik bilgisi istemez. Gerçekte SEP-24 ile TL giriş/çıkışı bir anchor üzerinden yapılır.',
  sepDir: 'Yön', sepIn: 'TL → XLM (giriş)', sepOut: 'XLM → TL (çıkış)', sepAmt: 'Tutar', sepRate: (r) => `Demo kuru: 1 XLM = ${r} TL`,
  sepGo: 'Başlat (demo)', sepClose: 'Kapat',
  sepSteps: ['Kimlik doğrulama (demo)', 'Havale bekleniyor (demo)', 'XLM gönderildi (demo)'],
  sepDoneIn: (x) => `Demo sonucu: ${x} XLM gönderilmiş sayılır. Gerçek bir işlem yapılmadı.`,
  sepDoneOut: (x) => `Demo sonucu: ${x} TL gönderilmiş sayılır. Gerçek bir işlem yapılmadı.`,
  ndviH: 'Uydu (NDVI) doğrulaması, simüle', ndviOk: (w) => `Ekim doğrulandı (simüle): ${w}. haftada eşik aşıldı.`, ndviWait: 'Eşik henüz aşılmadı.',
  ndviAria: 'Simüle NDVI serisi', halH: 'Hal fiyatı (örnek veri, TÜİK/hal bağlı değil)',
});
Object.assign(STR.en, {
  demoRow: 'Demo tools (simulated, no real service):', passkeyBtn: 'Sign in with passkey (demo)', sepBtn: 'TRY ↔ XLM (SEP-24 demo)',
  passkeyOk: (id) => `Demo passkey created (id ${id}…). It exists only in this browser and is not linked to a Stellar account; transactions are still signed with Freighter.`,
  passkeyNo: 'This browser or context does not support creating passkeys (https or localhost required). Skipped as a demo.',
  passkeyCancel: 'Passkey creation was cancelled.',
  sepTitle: 'TRY ↔ XLM (SEP-24 demo)',
  sepNote: 'This is a demo: it is not connected to a real anchor, no money moves, and it asks for no bank or identity details. In production, SEP-24 TRY on/off-ramps go through an anchor.',
  sepDir: 'Direction', sepIn: 'TRY → XLM (on-ramp)', sepOut: 'XLM → TRY (off-ramp)', sepAmt: 'Amount', sepRate: (r) => `Demo rate: 1 XLM = ${r} TRY`,
  sepGo: 'Start (demo)', sepClose: 'Close',
  sepSteps: ['Identity check (demo)', 'Waiting for transfer (demo)', 'XLM sent (demo)'],
  sepDoneIn: (x) => `Demo result: ${x} XLM counts as sent. No real transaction was made.`,
  sepDoneOut: (x) => `Demo result: ${x} TRY counts as sent. No real transaction was made.`,
  ndviH: 'Satellite (NDVI) verification, simulated', ndviOk: (w) => `Planting verified (simulated): threshold crossed in week ${w}.`, ndviWait: 'Threshold not crossed yet.',
  ndviAria: 'Simulated NDVI series', halH: 'Market price (sample data, not connected to TÜİK / wholesale markets)',
});
let lang = (() => {
  const s = localStorage.getItem('cobweb:lang');
  if (s === 'tr' || s === 'en') return s;
  return (navigator.language || '').toLowerCase().startsWith('tr') ? 'tr' : 'en';
})();
const t = (k, ...a) => { const v = STR[lang][k]; return typeof v === 'function' ? v(...a) : v; };
const cropName = (id) => CROP_NAMES[lang][id] || id;
const locale = () => (lang === 'tr' ? 'tr-TR' : 'en-US');

const $ = (id) => document.getElementById(id);
const server = new rpc.Server(RPC_URL);
let contract, contractId, readAccount, oracleShort = '';
let wallet = null;      // kullanicinin public adresi
let region = localStorage.getItem('cobweb:region');
if (!REGION_IDS.includes(region)) region = 'konya';
let market = {};        // crop -> { demand, supply }
let baseDeposit = 100000;
let pool = 0;
let offers = [];        // [{ id, region, crop, ..., deal }]
let myIntents = {};
let selected = 'domates';
const plannedArea = () => { const v = parseInt($('area').value, 10); return v > 0 ? v : 0; };

const sym = (s) => nativeToScVal(s, { type: 'symbol' });
const i128 = (n) => nativeToScVal(BigInt(n), { type: 'i128' });
const u32 = (n) => nativeToScVal(Number(n), { type: 'u32' });
const bytes = (u8) => nativeToScVal(u8, { type: 'bytes' });
const addr = (a) => new Address(a).toScVal();
const xlm = (stroops) => (Number(stroops) / 1e7).toLocaleString(locale(), { maximumFractionDigits: 3 });
const short = (a) => a.slice(0, 5) + '…' + a.slice(-5);
const pct = (r) => '%' + Math.round(r * 100);
const pctText = (r) => (lang === 'tr' ? '%' + Math.round(r * 100) : Math.round(r * 100) + '%');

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
  if (m && ERRORS[lang][m[1]]) return ERRORS[lang][m[1]];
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
  if (signed.error) throw new Error(signed.error.message || t('signRejected'));
  const signedTx = TransactionBuilder.fromXDR(signed.signedTxXdr, Networks.TESTNET);
  const res = await server.sendTransaction(signedTx);
  if (res.status === 'ERROR') throw new Error(t('txRejected'));
  let r = await server.getTransaction(res.hash);
  for (let i = 0; i < 30 && r.status === 'NOT_FOUND'; i++) {
    await new Promise((ok) => setTimeout(ok, 1000));
    r = await server.getTransaction(res.hash);
  }
  if (r.status !== 'SUCCESS') throw new Error(t('txFailed') + r.status);
  return { hash: res.hash, value: r.returnValue ? scValToNative(r.returnValue) : null };
}

// --- Modeller (kontratla aynı formüller) -----------------------------------
function status(ratio) {
  if (ratio > 1.05) return { text: t('stHigh'), cls: 'bad', icon: '▲' };
  if (ratio >= 0.85) return { text: t('stOk'), cls: 'ok', icon: '●' };
  return { text: t('stLow'), cls: 'low', icon: '▼' };
}
const multiplier = (r) => 1 + Math.max(0, r - 0.75) * 4;
/** Prim hakkı (taban teminatın oranı): kayıt öncesi doluluk %85 altı 0,5, %100'e doğru azalır;
 *  kayıt sonrası doluluk %100'ü aşıyorsa 0 (kontratla aynı kural). */
function bonusRate(fillBefore, fillAfter) {
  if (fillAfter > 1 || fillBefore >= 1) return 0;
  if (fillBefore <= 0.85) return 0.5;
  return 0.5 * (1 - fillBefore) / 0.15;
}
/** Tahmin modeli: P = A − B·Q (B=1), denge fiyat endeksi 100. Örnek parametreler, yapay zekâ değil. */
function forecast(id, fill) {
  const a = AGRO[id];
  const idx = Math.max(30, Math.min(170, 100 - 100 * (fill - 1)));
  const profit = 100 * (a.yield * a.price * idx / 100 - a.cost);
  return { idx, profit };
}
/** Kural tabanlı hava riski (simüle veri): tehlikeler ve ürüne göre puan. */
function weatherRisk(reg, crop) {
  const w = WEATHER[reg], rain = w.rain.reduce((a, b) => a + b, 0);
  const hz = { frost: w.tmin.some((x) => x <= 0), heat: w.tmax.some((x) => x >= 35), dry: rain < 5, wet: rain > 40 };
  const score = Object.keys(hz).reduce((s, k) => s + (hz[k] ? SENS[crop][k] : 0), 0);
  return { hz, level: score >= 4 ? 'lvlHigh' : score >= 2 ? 'lvlMid' : 'lvlLow' };
}

// --- Demo (simule) araclar: dis servis cagrilmaz --------------------------------
const SVGNS = 'http://www.w3.org/2000/svg';
function spark(values, { min, max, threshold, mark, label }) {
  const W = 170, H = 46, p = 4;
  const x = (i) => p + i * (W - 2 * p) / (values.length - 1), y = (v) => H - p - (v - min) / (max - min) * (H - 2 * p);
  const s = document.createElementNS(SVGNS, 'svg');
  s.setAttribute('viewBox', '0 0 ' + W + ' ' + H); s.setAttribute('class', 'spark'); s.setAttribute('role', 'img'); s.setAttribute('aria-label', label);
  const add = (tag, attrs) => { const e = document.createElementNS(SVGNS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); s.appendChild(e); return e; };
  if (threshold !== undefined) add('line', { x1: p, x2: W - p, y1: y(threshold), y2: y(threshold), stroke: '#6f7a74', 'stroke-dasharray': '4 3', 'stroke-width': 1 });
  add('polyline', { points: values.map((v, i) => x(i) + ',' + y(v)).join(' '), fill: 'none', stroke: '#17222a', 'stroke-width': 2, 'stroke-linejoin': 'round' });
  values.forEach((v, i) => add('circle', { cx: x(i), cy: y(v), r: i === mark ? 4.5 : 2.2, fill: i === mark ? '#2f6b27' : '#17222a' }));
  return s;
}
/** Simule NDVI: commit ozetinden turetilir, yeniden yuklemede ayni kalir. */
function ndviSeries(commit) {
  const b = [...commit]; const pts = []; let v = 0.18;
  for (let i = 0; i < 8; i++) { v += 0.05 + (b[i] % 10) / 200; pts.push(Math.min(0.85, +v.toFixed(2))); }
  return pts;
}
/** Simule hal fiyati: urun referans fiyatinin etrafinda deterministik dalga. */
function halSeries(id) {
  const base = AGRO[id].price, seed = id.length;
  return Array.from({ length: 8 }, (_, i) => +(base * (1 + 0.12 * Math.sin(i * 0.9 + seed) + 0.015 * i)).toFixed(2));
}
function renderHal() {
  const v = halSeries(selected);
  $('halSpark').replaceChildren(h('div', { class: 'muted' }, t('halH') + ': ' + v[v.length - 1].toLocaleString(locale()) + ' TL/kg'),
    spark(v, { min: Math.min(...v) * 0.97, max: Math.max(...v) * 1.03, label: t('halH') }));
}
const SEP_RATE = 12.5; // demo kuru, gercek degil
function openSep() {
  const dlg = $('sepDlg'), body = $('sepBody'); body.replaceChildren();
  const dir = h('select', { id: 'sepDir' }, h('option', { value: 'in' }, t('sepIn')), h('option', { value: 'out' }, t('sepOut')));
  const amt = h('input', { id: 'sepAmt', type: 'number', min: '1', step: '1', value: '500' });
  const list = h('ol', { class: 'sepsteps' }, ...t('sepSteps').map((s) => h('li', {}, s)));
  const res = h('p', { class: 'muted', id: 'sepRes' });
  const go = h('button', { type: 'button', class: 'btn small' }, t('sepGo'));
  go.addEventListener('click', () => {
    const n = parseFloat(amt.value); if (!(n > 0)) return;
    go.disabled = true; [...list.children].forEach((li) => li.removeAttribute('class'));
    const out = dir.value === 'out';
    const done = (n_) => { list.children[n_].className = 'done'; };
    done(0);
    setTimeout(() => done(1), 1200);
    setTimeout(() => { done(2); res.textContent = out ? t('sepDoneOut', (n * SEP_RATE).toLocaleString(locale(), { maximumFractionDigits: 2 })) : t('sepDoneIn', (n / SEP_RATE).toLocaleString(locale(), { maximumFractionDigits: 2 })); go.disabled = false; }, 2600);
  });
  const close = h('button', { type: 'button', class: 'btn ghost small' }, t('sepClose'));
  close.addEventListener('click', () => dlg.close());
  body.append(h('h2', {}, t('sepTitle')), h('p', { class: 'muted' }, t('sepNote')),
    h('label', { for: 'sepDir' }, t('sepDir')), dir, h('label', { for: 'sepAmt' }, t('sepAmt') + (' (TRY / XLM)')), amt,
    h('p', { class: 'muted' }, t('sepRate', SEP_RATE.toLocaleString(locale()))), list, res, h('div', { class: 'row' }, go, close));
  dlg.showModal();
}
async function passkeyDemo() {
  const m = $('demoMsg'); m.className = 'msg';
  try {
    if (!window.PublicKeyCredential || !navigator.credentials) throw Object.assign(new Error('x'), { name: 'NotSupportedError' });
    const cred = await navigator.credentials.create({ publicKey: {
      challenge: crypto.getRandomValues(new Uint8Array(32)),
      rp: { name: 'Cobweb × Stellar (demo)' },
      user: { id: crypto.getRandomValues(new Uint8Array(16)), name: 'demo-farmer', displayName: 'Demo farmer' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { userVerification: 'preferred' }, timeout: 60000,
    } });
    m.textContent = t('passkeyOk', toHex(new Uint8Array(cred.rawId)).slice(0, 8)); m.className = 'msg ok';
  } catch (e) {
    m.textContent = e && e.name === 'NotAllowedError' ? t('passkeyCancel') : t('passkeyNo');
  }
}

// --- Veri yenileme ---------------------------------------------------------
async function refreshMarket() {
  const reg = region;
  const [rows, p] = await Promise.all([
    Promise.all(CROP_IDS.map(async (c) => {
      const [demand, supply] = await Promise.all([read('demand', sym(c), sym(reg)), read('supply', sym(c), sym(reg))]);
      return [c, { demand: Number(demand), supply: Number(supply) }];
    })),
    read('pool'),
  ]);
  if (reg !== region) return; // bolge arada degisti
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
    const reg = String(o.region);
    const deal = wallet ? await read('get_deal', u32(id), addr(wallet)) : null;
    return { id, buyer: o.buyer, crop: String(o.crop), region: reg, price: Number(o.price), max: Number(o.max_area), left: Number(o.remaining), deal };
  }));
  offers = list.filter(Boolean);
  renderOffers();
  renderDeals();
}

const revealKey = (crop) => 'cobweb:reveal:' + contractId + ':' + region + ':' + wallet + ':' + crop;

async function refreshMine() {
  const reg = region, mine = {};
  if (wallet) {
    await Promise.all(CROP_IDS.map(async (c) => {
      const it = await read('get_intent', addr(wallet), sym(c), sym(reg));
      if (it) mine[c] = it;
    }));
  }
  if (reg !== region) return;
  myIntents = mine;
  renderMine();
}

// --- Çizim -----------------------------------------------------------------
function renderPool() { $('pool').textContent = xlm(pool) + ' XLM'; }

function renderMarket() {
  const map = $('map'); map.replaceChildren();
  map.setAttribute('aria-label', t('mapAria', REGION_NAMES[region]));
  const capR = CAP_BPS / 10000;
  for (const c of CROP_IDS) {
    const m = market[c]; if (!m) continue;
    const ratioNow = m.demand ? m.supply / m.demand : 0;
    const add = c === selected ? plannedArea() : 0;
    const ratio = m.demand ? (m.supply + add) / m.demand : 0;
    const st = status(ratio);
    const b = h('button', { type: 'button', class: 'parcel' + (c === selected ? ' sel' : ''), 'aria-pressed': String(c === selected),
      'aria-label': t('aria', cropName(c), Math.round(ratio * 100), st.text) });
    b.style.gridArea = c;
    b.style.setProperty('--crop', COLORS[c]);
    const fillH = Math.min(ratioNow / capR, 1) * 100, dH = 100 / capR;
    const planH = Math.min(ratio / capR, 1) * 100;
    const mk = (cls) => { const s = h('span', { class: cls }); b.appendChild(s); return s; };
    mk('fill').style.height = fillH + '%';
    if (planH > fillH) { const p = mk('plan'); p.style.bottom = fillH + '%'; p.style.height = (planH - fillH) + '%'; }
    const over = mk('over'); over.style.bottom = dH + '%'; over.style.height = Math.max(0, fillH - dH) + '%';
    mk('dline').style.bottom = dH + '%';
    b.appendChild(h('span', { class: 'tag' }, h('b', {}, cropName(c)), h('span', {}, st.icon + ' ' + pctText(ratio))));
    b.addEventListener('click', () => { selected = c; renderQuote(); });
    map.appendChild(b);
  }
}

function renderWeather() {
  const w = WEATHER[region], risk = weatherRisk(region, selected);
  const head = h('tr', {}, h('th', {}, ''), ...w.tmin.map((_, i) => h('th', {}, (lang === 'tr' ? 'G' : 'D') + (i + 1))));
  const temp = h('tr', {}, h('th', {}, t('wxTemp')), ...w.tmin.map((lo, i) => h('td', {}, lo + '/' + w.tmax[i])));
  const rain = h('tr', {}, h('th', {}, t('wxRain')), ...w.rain.map((r) => h('td', {}, String(r))));
  $('wxTable').replaceChildren(head, temp, rain);
  const list = Object.keys(risk.hz).filter((k) => risk.hz[k]).map((k) => t('wx' + k[0].toUpperCase() + k.slice(1)));
  $('wxText').textContent = (list.length ? t('wxHazards', list.join(', ')) : t('wxNone')) + ' ' + t('wxRisk', cropName(selected), t(risk.level));
}

let quoteSeq = 0;
async function renderQuote() {
  const seq = ++quoteSeq;
  const m = market[selected]; if (!m) return;
  const add = plannedArea();
  const ratioNow = m.demand ? m.supply / m.demand : 0;
  const ratioAfter = m.demand ? (m.supply + add) / m.demand : 0, st = status(ratioAfter);
  $('selName').textContent = cropName(selected);
  $('selStatus').textContent = t('selStatus', st.icon, st.text, pctText(ratioNow), add ? pctText(ratioAfter) : '');
  $('selStatus').className = 'selstatus ' + st.cls;
  $('selMeta').textContent = t('selMeta', m.supply, add ? m.supply + add : 0, m.demand, multiplier(ratioAfter).toFixed(2).replace('.', lang === 'tr' ? ',' : '.'));
  const f = forecast(selected, ratioAfter);
  const tl = Math.round(f.profit / 1000) * 1000;
  $('forecast').textContent = t('forecast', Math.round(f.idx), (tl < 0 ? '−' : '') + Math.abs(tl).toLocaleString(locale()), t(st.cls === 'bad' ? 'riskHigh' : 'riskLow'));
  renderWeather();
  renderHal();
  renderMarket();
  const area = parseInt($('area').value, 10);
  const room = Math.floor(m.demand * CAP_BPS / 10000) - m.supply;
  $('room').textContent = t('room', Math.max(0, room), area > room);
  if (!(area > 0)) { $('quote').textContent = '—'; $('split').textContent = ''; return; }
  try {
    const q = Number(await read('quote_deposit', sym(selected), sym(region), i128(area)));
    if (seq !== quoteSeq) return;
    const back = area * baseDeposit, premium = q - back;
    const bonus = Math.min(pool, area * baseDeposit * bonusRate(ratioNow, ratioAfter));
    $('quote').textContent = t('quote', xlm(q));
    $('split').textContent = (premium > 0 ? t('splitPrem', xlm(back), xlm(premium)) : t('splitFull')) +
      (bonus > 0 ? t('splitBonus', xlm(bonus)) : t('splitNoBonus'));
    $('go').disabled = !wallet;
  } catch (e) { if (seq === quoteSeq) $('quote').textContent = explain(e); }
}

function steps(deal) {
  const labels = [t('stepAccept'), t('stepPlant'), t('stepDeliver')];
  if (deal.stage === 3) return h('div', { class: 'steps failed' }, h('span', {}, t('stepFailed')));
  return h('div', { class: 'steps' }, ...labels.map((l, i) => h('span', { class: i <= deal.stage ? 'done' : '' }, l)));
}

function copyBtn(text, label) {
  const b = h('button', { type: 'button', class: 'btn ghost small' }, label);
  b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text); b.textContent = t('copied'); } catch { window.prompt('Command:', text); }
    setTimeout(() => { b.textContent = label; }, 1800);
  });
  return b;
}
const regionFlag = (r) => (r === 'konya' ? '' : ` --region=${r}`);

function renderOffers() {
  const box = $('offers'); box.replaceChildren();
  const list = offers.filter((o) => o.region === region);
  if (!list.length) { box.textContent = t('noOffers'); return; }
  for (const o of list) {
    const el = h('div', { class: 'offer', style: { borderRightColor: COLORS[o.crop] || '#17222a' } });
    el.append(
      h('b', {}, t('offerHead', cropName(o.crop), o.left, o.max)),
      h('div', { class: 'muted' }, t('offerMeta', xlm(o.price), short(o.buyer), xlm(o.price * o.left))),
    );
    if (o.deal) {
      el.append(h('div', { class: 'muted' }, t('hasDeal', o.deal.area)), steps(o.deal));
    } else if (o.left > 0) {
      const mine = myIntents[o.crop];
      const free = mine && !mine.settled ? Number(mine.area) - Number(mine.contracted) : 0;
      const inp = h('input', { type: 'number', min: '1', step: '1', value: String(Math.min(free || 1, o.left)), 'aria-label': t('acceptAria') });
      const btn = h('button', { type: 'button', class: 'btn small' }, t('accept'));
      btn.disabled = !wallet || !free;
      btn.addEventListener('click', () => accept(o, parseInt(inp.value, 10), btn));
      el.append(h('div', { class: 'row' }, inp, t('acceptUnit'), btn));
      el.append(h('div', { class: 'muted' }, !wallet ? t('needWallet') : !mine ? t('needIntent', cropName(o.crop)) :
        free ? t('freeInfo', free) : t('noFree')));
    }
    box.appendChild(el);
  }
}

function renderDeals() {
  const box = $('deals'); box.replaceChildren();
  if (!wallet) { box.textContent = t('noWallet'); return; }
  const mine = offers.filter((o) => o.deal);
  if (!mine.length) { box.textContent = t('noDeals'); return; }
  for (const o of mine) {
    const d = o.deal, total = Number(d.locked), got = Number(d.released);
    const el = h('div', { class: 'mine' },
      h('b', {}, t('dealHead', cropName(o.crop), REGION_NAMES[o.region] || o.region, o.id, d.area)),
      h('div', { class: 'muted' }, t('dealMeta', xlm(total), xlm(got))),
      steps(d));
    if (d.stage === 0) el.append(copyBtn(`node scripts/oracle.mjs plant ${o.id} ${wallet}`, t('copyCmd') + t('cmdPlant')));
    if (d.stage === 1) el.append(copyBtn(`node scripts/oracle.mjs deliver ${o.id} ${wallet}`, t('copyCmd') + t('cmdDeliver')));
    box.appendChild(el);
  }
}

function renderMine() {
  const box = $('mine'); box.replaceChildren();
  if (!wallet) { box.textContent = t('noWallet'); return; }
  const ids = Object.keys(myIntents);
  if (!ids.length) { box.textContent = t('noIntents'); return; }
  for (const id of ids) {
    const it = myIntents[id];
    const el = h('div', { class: 'mine' },
      h('b', {}, t('mineHead', cropName(id), it.area)),
      h('div', { class: 'muted' }, t('mineMeta', xlm(it.deposit), xlm(it.deposit - it.premium), xlm(it.premium), it.settled, Number(it.contracted) ? it.contracted : 0)),
      h('div', { class: 'muted' }, t('mineCommit', [...it.commit].slice(0, 4).map((x) => x.toString(16).padStart(2, '0')).join(''))));
    const nd = ndviSeries(it.commit), cross = nd.findIndex((v) => v >= 0.4);
    el.append(h('div', { class: 'muted' }, t('ndviH')), spark(nd, { min: 0, max: 1, threshold: 0.4, mark: cross, label: t('ndviAria') }),
      h('div', { class: 'muted' }, cross >= 0 ? t('ndviOk', cross + 1) : t('ndviWait')));
    const rev = localStorage.getItem(revealKey(id));
    if (!it.settled) {
      if (rev) el.append(copyBtn(`node scripts/oracle.mjs harvest ${wallet} ${id} ${rev}${regionFlag(region)}`, t('copyCmd') + t('cmdHarvest')));
      else el.append(h('div', { class: 'muted' }, t('noReveal')));
    }
    box.appendChild(el);
  }
}

function note(msg, kind = '', id = 'msg') {
  const n = $(id); n.className = 'msg ' + kind; n.replaceChildren();
  if (typeof msg === 'string') n.textContent = msg; else n.appendChild(msg);
}
const txLink = (hash) => h('a', { href: EXPLORER + '/tx/' + hash, target: '_blank', rel: 'noopener' }, t('txLink'));

// --- Statik metinler ve dil --------------------------------------------------
function applyStatic() {
  document.documentElement.lang = lang;
  document.title = t('title');
  for (const el of document.querySelectorAll('[data-i18n]')) {
    const v = t(el.dataset.i18n);
    if (el.dataset.i18nHtml !== undefined) el.innerHTML = v; // yalnizca kendi sozlugumuzden (kullanici verisi degil)
    else el.textContent = v;
  }
  const parcelEl = $('parcel');
  const parcelDefaults = ['Ada 112, Parsel 7', 'Block 112, Parcel 7'];
  if (parcelEl && parcelDefaults.includes(parcelEl.value)) parcelEl.value = lang === 'tr' ? parcelDefaults[0] : parcelDefaults[1];
  $('lead').textContent = t('lead', REGION_NAMES[region]);
  $('langBtn').textContent = t('langBtn');
  $('langBtn').setAttribute('aria-label', t('langAria'));
  $('oracleAddr').textContent = oracleShort || t('oracleUndef');
  $('footer2').textContent = t('footer2', oracleShort || t('oracleUndef'));
  $('wallet').textContent = wallet ? short(wallet) : t('notConnected');
  $('connect').textContent = wallet ? t('connectedBtn') : t('connectBtn');
  $('demoLbl').textContent = t('demoRow'); $('passkeyBtn').textContent = t('passkeyBtn'); $('sepBtn').textContent = t('sepBtn');
  $('bcrop').replaceChildren(...CROP_IDS.map((c) => h('option', { value: c }, cropName(c))));
  updateBuyerTotal();
  renderPool(); renderQuote(); renderOffers(); renderDeals(); renderMine();
}

function setLang(l) {
  lang = l; localStorage.setItem('cobweb:lang', l);
  applyStatic();
}

async function setRegion(r) {
  region = r; localStorage.setItem('cobweb:region', r);
  market = {}; myIntents = {};
  $('map').replaceChildren();
  $('lead').textContent = t('lead', REGION_NAMES[region]);
  renderOffers(); renderMine();
  try { await Promise.all([refreshMarket(), refreshMine()]); renderOffers(); } catch (e) { note(t('marketFail') + explain(e), 'err'); }
}

// --- Cüzdan ----------------------------------------------------------------
async function connect() {
  try {
    const conn = await freighter.isConnected();
    if (!conn.isConnected) { note(t('noFreighter'), 'err'); return; }
    const acc = await freighter.requestAccess();
    if (acc.error) { note(t('denied', acc.error.message || ''), 'err'); return; }
    const net = await freighter.getNetworkDetails();
    if (net.networkPassphrase !== Networks.TESTNET) { note(t('wrongNet'), 'err'); return; }
    await setWallet(acc.address);
    note(t('connected'), 'ok');
  } catch (e) { note(explain(e), 'err'); }
}

async function setWallet(address) {
  wallet = address;
  $('wallet').textContent = short(wallet);
  $('connect').textContent = t('connectedBtn');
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
    if (a.address) { await setWallet(a.address); note(t('autoConnected'), 'ok'); }
  } catch { /* sessizce gec: kullanici dugmeyle baglanir */ }
}

async function refreshBalance() {
  try {
    const r = await fetch(HORIZON + '/accounts/' + wallet);
    if (r.status === 404) { $('balance').textContent = t('unfunded'); return; }
    const j = await r.json();
    const n = j.balances.find((b) => b.asset_type === 'native');
    $('balance').textContent = n ? Number(n.balance).toLocaleString(locale()) + ' XLM (testnet)' : '';
  } catch { $('balance').textContent = ''; }
}

// --- İşlemler --------------------------------------------------------------
const toHex = (u8) => [...u8].map((x) => x.toString(16).padStart(2, '0')).join('');

async function declare() {
  const area = parseInt($('area').value, 10);
  const parcel = $('parcel').value.trim();
  if (!parcel) { note(t('needParcel'), 'err'); return; }
  const reg = region, crop = selected;
  $('go').disabled = true;
  note(t('waitSign'));
  try {
    // Taahhüt: sha256(16 bayt tuz || parsel). Açılış kodu yalnızca bu tarayıcıda saklanır.
    const reveal = new Uint8Array([...crypto.getRandomValues(new Uint8Array(16)), ...new TextEncoder().encode(parcel)]);
    const commit = new Uint8Array(await crypto.subtle.digest('SHA-256', reveal));
    const out = await send('declare_intent', addr(wallet), sym(crop), sym(reg), i128(area), bytes(commit));
    localStorage.setItem('cobweb:reveal:' + contractId + ':' + reg + ':' + wallet + ':' + crop, toHex(reveal));
    note(h('span', {}, t('declared', xlm(out.value)), txLink(out.hash)), 'ok');
    await refreshMarket(); await refreshMine(); await refreshOffers(); await refreshBalance();
  } catch (e) { note(explain(e), 'err'); }
  $('go').disabled = !wallet;
}

async function accept(o, area, btn) {
  if (!(area > 0)) { note(t('needArea'), 'err', 'omsg'); return; }
  btn.disabled = true; note(t('waitSign'), '', 'omsg');
  try {
    const out = await send('accept_offer', addr(wallet), u32(o.id), i128(area));
    note(h('span', {}, t('accepted', xlm(out.value)), txLink(out.hash)), 'ok', 'omsg');
    await refreshOffers(); await refreshMine(); await refreshBalance();
  } catch (e) { note(explain(e), 'err', 'omsg'); btn.disabled = false; }
}

async function createOffer(ev) {
  ev.preventDefault();
  if (!wallet) { note(t('needWalletOffer'), 'err', 'bmsg'); return; }
  const crop = $('bcrop').value, area = parseInt($('barea').value, 10), price = Math.round(parseFloat($('bprice').value) * 1e7);
  if (!(area > 0) || !(price > 0)) { note(t('needAreaPrice'), 'err', 'bmsg'); return; }
  note(t('waitSign'), '', 'bmsg');
  try {
    const out = await send('create_offer', addr(wallet), sym(crop), sym(region), i128(price), i128(area));
    note(h('span', {}, t('offerOpened', out.value, xlm(price * area)), txLink(out.hash)), 'ok', 'bmsg');
    await refreshOffers(); await refreshBalance();
  } catch (e) { note(explain(e), 'err', 'bmsg'); }
}

function updateBuyerTotal() {
  const a = parseInt($('barea').value, 10), p = parseFloat($('bprice').value);
  $('btotal').textContent = a > 0 && p > 0 ? t('lockTotal', (a * p).toLocaleString(locale(), { maximumFractionDigits: 3 })) : '';
}

async function boot() {
  const cfg = await (await fetch('config.json')).json();
  contractId = cfg.contractId;
  contract = new Contract(contractId);
  readAccount = cfg.readAccount;
  oracleShort = cfg.oracle ? short(cfg.oracle) : '';
  $('cid').textContent = contractId;
  $('cid').href = EXPLORER + '/contract/' + contractId;
  $('region').replaceChildren(...REGION_IDS.map((r) => h('option', { value: r }, REGION_NAMES[r])));
  $('region').value = region;
  $('region').addEventListener('change', (e) => setRegion(e.target.value));
  $('langBtn').addEventListener('click', () => setLang(lang === 'tr' ? 'en' : 'tr'));
  $('connect').addEventListener('click', connect);
  $('go').addEventListener('click', declare);
  $('passkeyBtn').addEventListener('click', passkeyDemo);
  $('sepBtn').addEventListener('click', openSep);
  $('area').addEventListener('input', renderQuote);
  $('buyer').addEventListener('submit', createOffer);
  for (const id of ['barea', 'bprice']) $(id).addEventListener('input', updateBuyerTotal);
  applyStatic();
  try { baseDeposit = Number(await read('base_deposit')); } catch { /* varsayilan */ }
  try { await refreshMarket(); await refreshOffers(); } catch (e) { note(t('marketFail') + explain(e), 'err'); }
  autoConnect();
  setInterval(() => { refreshMarket().then(refreshOffers).catch(() => {}); }, 20000);
}
boot();
