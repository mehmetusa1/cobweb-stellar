# Cobweb × Stellar: HasatAğı (Testnet MVP)

[English README](README.md) · Arayüz ve simülatörde sağ üstteki **EN/TR** düğmesiyle dil değişir.

**Canlı demo:** https://mehmetusa1.github.io/cobweb-stellar/web/ (çiftçi planlama, Stellar testnet)
**Simülatör:** https://mehmetusa1.github.io/cobweb-stellar/sim/

İncelemek için cüzdan gerekmez; doluluk, Denge havuzu ve teklifler doğrudan testnet kontratından okunur. Niyet kaydetmek ve teklif kabul etmek için Freighter (Test Net) gerekir.

Tarım piyasasındaki **Örümcek Ağı (Cobweb)** salınımını (üreticiler geçen yılın fiyatına bakarak eker, arz patlar, fiyat çöker) ekimden önce
kırmaya çalışan bir fikir: ortak ekim niyeti kaydı, kalabalığa pahalı / boşluğa ödüllü teminat, sözleşmeli alım escrow'u.
**Bu bir hackathon prototipidir (Testnet MVP); üretime hazır değildir.** Yalnızca yerel / testnet. Hiçbir ücretli servis kullanılmaz.

## Neden Stellar?

| Sorun | Çözüm (bu projede) |
|---|---|
| Sahte beyan, manipülasyon | **Teminat ve ceza (stake & slash).** Çiftçi niyetini teminatla kilitler; hasat doğrulanırsa iade, doğrulanmazsa teminat havuza gider. |
| Herkes aynı ürüne yığılır | **Dinamik teminat eğrisi + Denge Primi.** Doluluk %75'ten sonra teminat çarpanı artar (%100'de 2×). Çarpanın 1× üstündeki "kalabalık payı" iade edilmez, **Denge havuzuna** girer. Arz açığı olan ürüne (doluluk < %85) geçen çiftçi, hasadı doğrulanınca havuzdan prim alır; hak doluluk %100'e yaklaştıkça azalır. Kaydı doluluğu %100'ün üstüne taşıyan giriş prim hakkı almaz (aksi halde boş ürünü şişiren, ödediği payı prim diye geri çekerdi). |
| Çiftçinin satış ve nakit akışı riski | **ForwardEscrow.** Alıcı parayı kontrata kilitler; çiftçi teklifi kabul edince **%20** hemen, ekim doğrulanınca **%20**, teslimde **%60** ödenir. Çiftçi cezalandırılırsa ödenmemiş kısım alıcıya döner. |
| Bireysel arazi bilgisinin açığa çıkması | **Parsel taahhüdü (commit-reveal).** Zincire `sha256(tuz ‖ parsel)` yazılır; ayrıntı hasat doğrulamasında açılır ve kontrat eşleşmeyi denetler. |
| Doğrulama | **Ayrı oracle rolü.** Demoda bir betik; gerçekte uydu (NDVI), ÇKS veya kooperatif verisi. |
| Düşük işlem maliyeti, hızlı kesinleşme | Stellar'ın ~5 sn kesinleşmesi ve çok düşük ücretleri; ödeme akışları ağın yerel varlığıyla (testnet XLM) yapılır. |

## İçindekiler

| Yol | Ne |
|-----|----|
| `sim/index.html` | Cobweb simülatörü. Derleme yok; tarayıcıda aç. Sistemsiz ve sistemli piyasayı yan yana gösterir. |
| `contracts/cobweb/` | Soroban kontratı (19 test): niyet, teminat, Denge havuzu, escrow, oracle rolü. |
| `web/` | Testnet arayüzü (Freighter ile imza), TR/EN. Bölge seçici (Konya / Çukurova / Ege), parsel haritası, teklifler, sözleşme aşamaları, alıcı formu, tahmin modeli, simüle hava paneli ve açıkça etiketli demo taklitler (passkey, SEP-24 TL giriş/çıkış, uydu NDVI, hal fiyatı). |
| `scripts/seed.mjs` | Demo sıfırlama: yeni kontrat kurar, ayarlar, örnek veri ve alıcı teklifleri yazar. |
| `scripts/oracle.mjs` | Oracle simülasyonu: ekim / teslim / hasat doğrulama, ceza, talep güncelleme. |
| `scripts/e2e.mjs` | Zincirde uçtan uca kontrol (niyet → kabul → ekim → teslim → hasat → prim). |
| `DEMO.md` | Video akışı ve komutlar. |

## Çalıştırma

```
cargo test                     # kontrat testleri (19)
stellar contract build         # wasm (stellar-cli 30+ gerekir)
node serve.mjs                 # arayüz: http://127.0.0.1:5173/web/  (Windows: baslat.bat)
cd web && npm i && node build.mjs   # arayüzü yeniden derle (yalnızca yerel; npm'e hiçbir şey yüklenmez)

node scripts/seed.mjs          # temiz demo kontratı (testnet XLM'i Friendbot'tan, ücretsiz)
node scripts/apply.mjs         # arayüzü son kurulan kontrata bağla (web/config.json)
node scripts/e2e.mjs           # zincirde uçtan uca kontrol
node scripts/oracle.mjs status
node scripts/oracle.mjs status --region=ege   # bölge: konya (varsayılan) | cukurova | ege
```

## Kontrat özeti

- `init(admin, oracle, token, base_deposit, cap_bps)`; `set_oracle` (admin); `set_demand` (oracle).
- `declare_intent(farmer, crop, region, area, commit)`: teminat çekilir; kapasite aşılırsa `CapReached`. Kayıt anındaki doluluğa göre `bonus_bps` ve `premium` saklanır.
- `attest_harvest(farmer, crop, region, reveal)` (oracle): `sha256(reveal) == commit` değilse `BadReveal`. Taban teminat iade edilir, kalabalık payı havuza gider, prim `min(havuz, hak)` kadar ödenir; havuz eksiye düşemez.
- `slash` (oracle): teminatın tamamı havuza gider; bu niyete bağlı sözleşmelerin ödenmemiş kısmı alıcılara döner.
- `create_offer` (alıcı), `cancel_offer`, `accept_offer` (çiftçi, kendi niyetine bağlı), `confirm_planting` (oracle), `confirm_delivery` (alıcı veya oracle), `fail_deal` (oracle).
- Okuma: `quote_deposit`, `fill_ratio_bps`, `supply`, `demand`, `pool`, `get_intent`, `get_offer`, `get_deal`, `offer_count`, `bonus_bps_now`.
- Sadece tamsayı matematiği (basis point, `i128`). Tüm kayıtların ömrü her çağrıda uzatılır (testnet'te ~180 gün, ölçüldü).
- Testler: tek hamlede %100'ü aşan girişin prim hakkı sıfırdır, havuz eksiye düşmez, `released ≤ locked`, çift ödeme reddi, yanlış rol, ceza alıcıya iade, bir niyete en çok 8 sözleşme, ve sözleşme bakiyesi = açık teminat + havuz + ödenmemiş escrow değişmezi.

## Bilinen sınırlar (jüriye açıkça söylenecek)

- **Oracle güveni.** Talep ve doğrulama tek bir oracle adresinindir; kötü niyetli oracle havuzu yönlendirebilir. Gerçekte uydu/ÇKS/kooperatif verisi, çoklu imza veya birden çok oracle gerekir. Demoda oracle bir betiktir.
- **Gizlilik sınırlıdır.** Ürün, bölge ve dönüm zincirde ve işlem geçmişinde herkese açıktır (toplam doluluk bunlardan hesaplanır). Gizlenen yalnızca parsel/ÇKS kimliğidir. Bu **sıfır bilgi ispatı değildir**; çiftçi adresi de görünür. Tam gizlilik için zk veya zincir dışı toplayıcı gerekir.
- **Kalabalık payı bir cezadır.** Kalabalık ürüne ekenin teminatının 1× üstü iade edilmez. Bu bilinçli bir tasarım seçimidir (Denge Primi'ni besler) ama gerçek çiftçi ekonomisine göre ayarlanmamıştır; çarpan ve prim oranları sabittir.
- **Prim havuz bakiyesiyle sınırlıdır** ve ilk doğrulanan alır; havuz bitince prim 0 olur.
- Ödeme birimi testnet XLM'idir. Üretimde stabil coin (USDC / TRYB) kullanılabilir; bu projede üçüncü taraf testnet stabil coini bağımlılığı bilerek yoktur.
- **Tahmin modeli ve hava paneli** örnektir. Fiyat modeli örnek parametrelerle çalışan basit bir modeldir (`P = A − B·Q`); hava verisi **simüle edilmiştir** (gerçek değil, dış servis çağrılmaz) ve risk kural tabanlıdır (don, sıcak, kuru/aşırı yağış). İkisi de yapay zekâ değildir; gerçek TÜİK/hal/meteoroloji verisi bağlı değildir.
- **Demo taklitler, gerçek servis yok:** passkey düğmesi yalnızca tarayıcıda bir WebAuthn kimliği oluşturur, hiçbir Stellar hesabına bağlı değildir (işlemler yine Freighter ile imzalanır); SEP-24 TL ↔ XLM penceresi uydurma kurlu bir animasyondur, anchor yok, banka/kimlik alanı yok, para hareketi yok; NDVI serisi parsel taahhüdü özetinden üretilir; hal fiyatı çizgisi örnek veridir. Hepsi arayüzde demo / simüle diye etiketlidir. Gerçek passkey akıllı cüzdan, gerçek SEP-24 anchor'ı, uydu NDVI ve hal fiyat akışı yol haritasındadır.
- Freighter imza adımı otomatik test edilemedi; aynı kontrat çağrıları anahtar-imzalı betikle (`e2e.mjs`) ve SDK benzetimiyle test edildi.
- `@stellar/freighter-api` bağımlılığında orta şiddette bir `semver` ReDoS uyarısı var (`npm audit`); demo için kabul edildi.
- Testnet'e dağıtıldı (kontrat kimliği `contract-id.testnet.txt` ve `web/config.json`). Mainnet yok.

## Yol haritası

1. Oracle: Reflector gibi bir fiyat oracle'ı ve NDVI/ÇKS doğrulaması; çoklu oracle.
2. Passkey akıllı cüzdan ve SEP-24 ile TL giriş/çıkış (çiftçi seed phrase görmeden).
3. Gelecek hasat hakkını Stellar varlığı olarak temsil etmek ve SDEX'te nakde çevirmek.
4. Sıfır bilgi veya zincir dışı toplayıcı ile ürün/dönüm gizliliği.
5. Hackathon: Stellar Hacks: Full Orbit, son tarih 29 Aralık 2026.
