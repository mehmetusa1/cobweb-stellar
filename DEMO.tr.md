# Demo videosu akışı (Stellar testnet)

[English](DEMO.md)

Kontrat adresi `contract-id.testnet.txt` ve `web/config.json` içindedir. Gezgin: https://stellar.expert/explorer/testnet/contract/<ADRES>

Her şey ücretsizdir: testnet XLM'i Friendbot'tan gelir, GitHub Pages ve yerel araçlar ücretsizdir. Mainnet kullanılmaz.

## Hazırlık (bir kez)

1. Chrome'a **Freighter** eklentisini kur (freighter.app), bir hesap oluştur, ağı **Test Net** yap.
2. Freighter'da hesabı fonla: "Fund with Friendbot" (10.000 test XLM).
3. Proje klasöründe `baslat.bat` (ya da `node serve.mjs`) ile sunucuyu başlat; http://127.0.0.1:5173/web/ açılır.
   (Freighter `file://` üzerinde çalışmaz, o yüzden sunucu gerekli.)
4. İki terminal hazırla (proje klasöründe): biri **oracle** için (`node scripts/oracle.mjs ...`), biri boş.

## Temiz başlangıç (her çekimden önce)

```
node scripts/seed.mjs      # yeni kontrat + örnek veri + 2 alıcı teklifi (üç bölge için yaklaşık 5 dk)
node scripts/apply.mjs     # arayüzü yeni kontrata bağla
```
Sonra arayüzü yenile. Aynı çiftçi hesabı aynı ürüne yalnızca bir kez niyet kaydedebilir; bu betik temiz bir kontrat verir. Canlı Pages sitesi için `web/config.json` değişikliğini `git push` etmen gerekir.

Tohum verisi (Konya): patates %110, soğan %105, domates %70, nohut %40, mercimek %30; Çukurova ve Ege için de örnek veri var (sağ üstteki bölge seçici). Havuzda ~25,5 XLM var. Teklifler: nohut (2 XLM/dönüm, 100 dönüm) ve mercimek (1,5 XLM/dönüm, 200 dönüm).

## Önerilen 3 dakikalık anlatım

1. **Sorun (15 sn):** Örümcek ağı teoremi. `sim/index.html` aç: "sistemsiz" turuncu çizgi dalgalanıyor, "sistemli" mavi çizgi yatışıyor. Kuraklık şokunu göster.
2. **Çözüm (15 sn):** Ekimden önce herkesin niyeti zincirde ortak. Kalabalığa pahalı, boşluğa ödüllü; alıcıdan çiftçiye aşamalı ödeme.
3. **Canlı demo (90–120 sn)**, web arayüzü:
   - Haritayı göster: patates %110 (▲ yüksek arz fazlası), mercimek %30 (▼ arz açığı). Sağ altta **Denge havuzu** ~15,8 XLM: kalabalık payları birikmiş.
   - "Freighter ile bağlan".
   - **Mercimek** seç, 100 dönüm yaz. Depozito altında "hasatta geri döner" ve "en çok X XLM Denge Primi alabilirsin" görünür. Parsel kutusuna bir ada/parsel yaz ("zincire yalnızca özeti gider"). **Niyeti kaydet**, Freighter'da onayla.
   - Aşağı kaydır, **Sözleşmeli alım teklifleri**: mercimek teklifini 100 dönüm için **Kabul et**, Freighter'da onayla. Cüzdana **%20 anında** geçer (bakiye satırı güncellenir).
   - **Sözleşmelerim**: aşama şeridi "Kabul %20" dolu. "Oracle komutunu kopyala: ekim doğrula" düğmesine bas.
   - Oracle terminaline yapıştır, çalıştır: ekim doğrulandı, **%40**'a çıkar. Sayfayı yenile (şerit ilerler). Sonra "teslim doğrula" komutu: kalan %60 ödenir.
   - **Kayıtlarım**: "hasat doğrula" komutunu kopyala, oracle terminalinde çalıştır: teminat iadesi + Denge Primi cüzdana geçer, havuz azalır.
   - İstersen sahte parselle `attest_harvest`: kontrat `BadReveal` ile reddeder (parsel taahhüdü).
   - **Patates** seç, 200 dönüm yaz, kaydet: Freighter açılmadan önce zincir benzetimi **"Kapasite doldu"** hatasını verir. Sınırı arayüz değil kontrat uyguluyor.
   - "İşlemi stellar.expert'te gör" bağlantısını aç.
4. **Dürüst sınırlar (20 sn):** Oracle şimdilik betik (gerçekte NDVI/ÇKS/kooperatif). Ürün/dönüm zincirde açık, yalnızca parsel gizli; sıfır bilgi değil. Passkey, SEP-24, uydu verisi ve hava paneli burada simüle demodur; gerçekleri yol haritasında. İsteğe bağlı: cüzdan satırı altındaki demo düğmeleri ve "Kayıtlarım"daki NDVI grafiği.

## Oracle komutları

```
node scripts/oracle.mjs status
node scripts/oracle.mjs plant   <teklifNo> <ciftciAdresi>
node scripts/oracle.mjs deliver <teklifNo> <ciftciAdresi>
node scripts/oracle.mjs fail    <teklifNo> <ciftciAdresi>
node scripts/oracle.mjs harvest <ciftciAdresi> <urun> <revealHex>
node scripts/oracle.mjs slash   <ciftciAdresi> <urun>
node scripts/oracle.mjs demand  <urun> <donum>
```

`revealHex` açılış kodudur; arayüz onu yalnızca bu tarayıcının `localStorage` alanında saklar (Kayıtlarım'daki düğme komutu hazır verir). Tarayıcı verisini silersen açılış kodu kaybolur ve hasat doğrulanamaz.

## Test kimlikleri (yalnızca testnet, değersiz)

`stellar keys ls`: `cobweb-admin` (kurulum/oracle değişikliği), `cobweb-oracle` (talep ve doğrulama), `cobweb-buyer` (alıcı teklifleri), `cobweb-seed` (örnek çiftçi), `cobweb-test` (uçtan uca test). Gizli anahtarlar `~/.config/stellar` altında, projede değil. Betikler gizli anahtar okumaz, yazdırmaz.
