# Demo videosu akışı (Stellar testnet)

Kontrat (testnet): `CDEEM3JWLKHFBVND66WCNBELP6XS57A7ENGEGT7JSPN4GCCZB22EZF7E`
Gezgin: https://stellar.expert/explorer/testnet/contract/CDEEM3JWLKHFBVND66WCNBELP6XS57A7ENGEGT7JSPN4GCCZB22EZF7E

## Hazırlık (bir kez)

1. Chrome'a **Freighter** eklentisini kur (freighter.app), bir hesap oluştur, ağı **Test Net** yap.
2. Freighter'da hesabı fonla: "Fund with Friendbot" (10.000 test XLM).
3. Proje klasöründe sunucuyu başlat: `node serve.mjs`, sonra http://127.0.0.1:5173/web/ adresini aç.
   (Freighter `file://` üzerinde çalışmaz, o yüzden sunucu gerekli.)

**Önemli: kaydı bozma.** Bir hesap bir ürüne yalnızca bir kez niyet kaydedebilir. Çekimden önce prova için başka bir ürün (ör. mercimek) veya ikinci bir Freighter hesabı kullan; çekimde nohut ve patates temiz kalsın.

## Önerilen 2–3 dakikalık anlatım

1. **Sorun (15 sn):** Örümcek ağı teoremi. Çiftçi geçen yılın fiyatına bakıp eker, arz patlar, fiyat çöker, ertesi yıl herkes vazgeçer. `sim/index.html` aç: "sistemsiz" turuncu çizgi dalgalanıyor, "sistemli" mavi çizgi yatışıyor. Kuraklık şokunu göster.
2. **Çözüm (15 sn):** Ekimden önce herkesin niyeti zincirde ortak ve görünür. Doluluk arttıkça depozito artar, kapasite dolunca kayıt kapanır.
3. **Canlı demo (60–90 sn):** Web arayüzüne geç.
   - Tabloyu göster: patates %110 (yüksek arz fazlası riski, çarpan 2,40×), nohut %40 (arz açığı potansiyeli, 1×). Veriler zincirden okunuyor.
   - "Freighter ile bağlan" → bağlan.
   - **Nohut** seç, 100 dönüm yaz, depozito tutarını göster, kaydet, Freighter'da onayla. Tablo güncellenir.
   - **Patates** seç, 200 dönüm yaz: "bu miktar sınırı aşıyor, kontrat reddeder" uyarısı görünür. Yine de kaydet'e bas: Freighter açılmadan önce zincir benzetimi **"Kapasite doldu"** hatasını verir. Yani sınırı arayüz değil kontrat uyguluyor.
   - "İşlemi stellar.expert'te gör" bağlantısını aç.
4. **Hasat onayı (20 sn, terminalde):** Depozito iadesi.
   ```
   stellar contract invoke --id CDEEM3JWLKHFBVND66WCNBELP6XS57A7ENGEGT7JSPN4GCCZB22EZF7E --source cobweb-admin --network testnet -- attest_harvest --farmer <FREIGHTER_ADRESIN> --crop nohut --region konya
   ```
   Sayfayı yenile: Freighter daha önce izin verdiyse cüzdan otomatik bağlanır; "Benim kayıtlarım" bölümü "kapatıldı" gösterir. Bağlanmazsa "Freighter ile bağlan"a bas.
5. **Dürüst sınırlar (15 sn):** Talep ve hasat onayı şimdilik admin girdisi (gerçekte oracle/kooperatif). Zincirde işlem argümanları herkese görünür. Sonraki adım: oracle girdisi, prim dağıtımı, escrow.

## Demo verisini sıfırlamak

Kontrat durumu zincirde kalıcıdır. Aynı çiftçi hesabı aynı ürüne yalnızca bir kez niyet kaydedebilir. Yeni bir deneme için başka bir Freighter hesabı veya başka bir ürün kullan; temiz başlangıç için kontratı yeniden dağıtmak gerekir (`stellar contract deploy` + `init` + `set_demand`).

## Test kimlikleri (yalnızca testnet, değersiz)

`stellar keys ls`: `cobweb-admin` (yönetici), `cobweb-seed` (demo niyetlerini yükleyen), `cobweb-test` (uçtan uca test). Gizli anahtarlar `~/.config/stellar` altında, projede değil.
