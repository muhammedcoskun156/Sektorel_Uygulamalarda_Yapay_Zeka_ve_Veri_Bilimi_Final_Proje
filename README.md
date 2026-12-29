![Kestira Bakım](logo/kestira_logo_yatay.png)

Kestira Bakım, fabrikalardaki makinelerin hangi parçasının 48 saat içinde bozulabileceğini tahmin eden ve bakım zamanı öneren bir web uygulamasıdır. Küçük ve orta ölçekli fabrikalar için tasarlandı.

SSD 3273 Sektörel Uygulamalarla Yapay Zekâ ve Veri Bilimi dersi final projesi.
Hazırlayanlar: Helin Aydın, Muhammed Coşkun

![Bugün ekranı](ekran/bugun.png)

## Ne yapıyor?

- **Bugün:** 100 makinenin durumunu ve bakım öncelik sırasını gösterir, yapılan bakımı kaydeder.
- **Makine:** Riskli parçayı, kalan süreyi, önerinin gerekçesini ve sensör grafiklerini gösterir.
- **Maliyet:** Girilen bakım ve arıza maliyetine göre kazancı hesaplar.
- **Modeli dene:** Değerleri değiştirince modeli yeniden çalıştırır.
- **Model ve veri:** Yöntemi, test sonuçlarını ve sınırları anlatır.

## Çalıştırma

Yalnızca [Python 3](https://www.python.org/downloads/) gerekir, ek paket kurulmaz.

1. Bu sayfada **Code > Download ZIP** ile projeyi indirip klasöre çıkarın.
2. `index.html` dosyasının olduğu klasörde terminal açın ve şunu yazın:

   ```
   python -m http.server 8000
   ```

   Mac ve Linux'ta komut `python3` ile başlayabilir.
3. Tarayıcıda http://localhost:8000 adresini açın.

`index.html` dosyasına çift tıklamak yetmez, çünkü tarayıcı bu durumda veri dosyalarını okutmaz. Yazı tipleri internetten yüklenir. İnternet yoksa site bilgisayarın kendi yazı tipiyle çalışır.

## Kullanım

1. Üstteki ok, takvim veya kaydırıcıyla bir gün seçin.
2. Kırmızı kareye basıp makinenin ayrıntısına geçin.
3. Maliyet bölümüne fabrikanızın tutarlarını yazın. Bakım önerileri buna göre değişir.
4. **Sonra ne olduğunu göster** kutusunu işaretleyip tahmini gerçek kayıtla karşılaştırın.

"Bakım yapıldı" kayıtları yalnızca kullandığınız tarayıcıda saklanır.

## Modeli yeniden eğitme (isteğe bağlı)

Eğitilmiş model `data/model.json` içinde hazırdır. Yeniden eğitmek için:

1. Ham veriyi [Kaggle](https://www.kaggle.com/datasets/arnabbiswas1/microsoft-azure-predictive-maintenance) sayfasından indirin ve beş `PdM_*.csv` dosyasını `veri` adlı bir klasöre koyun.
2. Şu komutları çalıştırın:

   ```
   pip install -r requirements.txt
   python model/egit.py veri
   ```

Komut, `data` klasöründeki dosyaları yeniden üretir ve test sonuçlarını ekrana yazar. Betik ekranda 229 arıza sayar, çünkü testin ilk iki günündeki 8 arızayı dışarıda bırakır: 48 saat önceki veri o günler için test dönemine girmez. Site testin tamamını, yani 237 arızayı sayar.

## Model ve sonuç

Her parça için 30 ağaçlı ayrı bir Random Forest modeli var. Model 18 özellik kullanır: sensörlerin 12 ve 24 saatlik ortalamaları, son 24 saatteki hata kodları, parçaların ve makinenin yaşı.

| Dönem (2015) | Kullanım |
|---|---|
| Ocak-Temmuz | Eğitim |
| Ağustos | Ayar seçimi |
| Eylül-Aralık | Test |

Testte 237 arızanın 237'si önceden yakalandı. Önerilen 319 bakımın 82'si gereksizdi. Sayılar 15.000 TL bakım ve 65.000 TL arıza maliyetiyle hesaplandı.

**Sınır:** Veri sentetiktir ve arıza belirtileri çok düzenlidir. Bu sonuç gerçek bir fabrikadaki başarıyı göstermez.

## Dosyalar

| Dosya | İçerik |
|---|---|
| `index.html` | Sayfanın yapısı ve görünümü |
| `app.js` | Tahmin, maliyet hesabı ve ekranlar |
| `data/` | Eğitilmiş model ve sitenin okuduğu veriler |
| `model/egit.py` | Temizleme, eğitim ve test |
| `model/kontrol_tahmin.csv` | Karşılaştırma için Python tahminleri |
| `testler/tahmin_kontrol.py` | Sitenin tahminlerini Python sonuçlarıyla karşılaştırır |
| `logo/`, `ekran/` | Logo ve ekran görüntüsü |

## Veri kaynağı

Microsoft, Predictive Maintenance Modelling Guide (2016). Veri Kaggle kopyasından alındı, lisansı orada "Unknown" olarak görünüyor. `data` klasöründeki dosyalar bu veriden üretildi.

Kod ve metin taslaklarında Claude'dan yararlanıldı.
