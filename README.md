# Cobweb × Stellar — atılabilir prototip (spike)

**Canlı demo:** https://mehmetusa1.github.io/cobweb-stellar/web/ (çiftçi planlama, Stellar testnet)
**Simülatör:** https://mehmetusa1.github.io/cobweb-stellar/sim/

İncelemek için cüzdan gerekmez; doluluk tablosu doğrudan testnet kontratından okunur. Niyet kaydetmek için Freighter (Test Net) gerekir.

Örümcek Ağı Teoremi'ni (üreticiler geçen yılın fiyatına bakarak ekim yapar, fiyat salınır) Stellar/Soroban ile
yumuşatma fikri. **Bu bir deneme prototipidir; üretime hazır değildir.** Sadece yerel/testnet.

## İçindekiler

| Yol | Ne |
|-----|----|
| `sim/index.html` | Cobweb simülatörü. Derleme yok; tarayıcıda aç. Sistemsiz ve sistemli piyasayı yan yana gösterir. |
| `contracts/cobweb/` | Soroban kontratı: ekim niyeti, doluluk oranı, kapasite sınırı, depozito. |
| `web/` | Testnet arayüzü (Freighter ile imza). `cd web && npm i && node build.mjs` ile derlenir, `node serve.mjs` ile sunulur. |
| `DEMO.md` | Video akışı ve komutlar. |

## Çalıştırma

```
# Kontrat testleri (6 test)
cargo test

# Wasm derleme (stellar-cli 30+ gerekir)
stellar contract build

# Simülatör
sim/index.html dosyasını tarayıcıda aç
```

## Kontrat özeti

- `init(admin, token, base_deposit, cap_bps)`, `set_demand(crop, region, demand)` (admin)
- `declare_intent(farmer, crop, region, area)`: depozito çekilir; kapasite aşılırsa `CapReached`.
- `quote_deposit`, `fill_ratio_bps`, `supply`, `demand`, `get_intent`: okuma fonksiyonları.
- `attest_harvest` (admin): depozito iade. `slash` (admin): depozito hazineye.
- Depozito çarpanı: doluluk %75'e kadar 1×, sonrasında her yüzde puan için artar (%100'de 2×, %130'da 3,2×).
- Sadece tamsayı matematiği (basis point, `i128`).

## Bilinen sınırlar (jüriye açıkça söylenecek)

- **Talep ve hasat doğrulaması admin girdisidir.** Gerçekte oracle, kooperatif veya ziraat odası verisi olmalı.
- **Gizlilik yok.** Zincirde `declare_intent` argümanları işlem geçmişinde herkese görünür. Kontrat yalnızca
  toplamları depolasa bile bireysel niyetler okunabilir. Gerçek gizlilik için taahhüt (commitment), zk veya
  zincir dışı toplayıcı gerekir.
- Escrow (sözleşmeli üretim) henüz yok.
- **Depozitonun tamamı iade edilir.** Yüksek dolulukta çarpan büyüse de `attest_harvest` hepsini geri verir; yani bir ürüne yığılmanın maliyeti yalnızca sermayenin hasada kadar bağlanmasıdır. Sonraki adım: 1× üstündeki primi tutup arzı eksik ürünlerin (doluluk %100 altı) çiftçilerine dağıtmak.
- Simülatör açıklayıcıdır; sayılar gerçek veri değildir.
- Kayıt ömrü: yapılandırma instance depolamada, tüm kayıtların ömrü her çağrıda azami süreye (testnet'te ~180 gün) uzatılır; test ve zincir ölçümüyle doğrulandı. (İlk sürümde bu yoktu ve kayıtlar ~7 günde arşivlenecekti.)
- Testnet'e dağıtıldı (kontrat kimliği `contract-id.testnet.txt` ve `web/config.json`). Mainnet yok.
- Freighter imza adımı otomatik test edilemedi; aynı akış anahtar-imzalı betikle test edildi.
- `@stellar/freighter-api` bağımlılığında orta şiddette bir `semver` ReDoS uyarısı var (`npm audit`); demo için kabul edildi.

## Sonraki adımlar

1. Hackathon: Stellar Hacks: Full Orbit, son tarih 29 Aralık 2026.
2. Oracle girdisi (Reflector vb.) ile talep verisi; 1× üstü primin eksik arzlı ürünlere dağıtımı; escrow.
3. Gizlilik: taahhüt/ifşa şeması veya zincir dışı toplayıcı.
