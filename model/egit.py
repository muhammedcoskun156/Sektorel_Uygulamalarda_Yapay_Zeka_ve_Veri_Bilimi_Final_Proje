"""Arıza tahmin modelini eğitir, test eder ve web sitesinin kullandığı dosyaları üretir.

Kullanım:  python model/egit.py VERI_KLASORU     (PdM_*.csv dosyalarının olduğu klasör)
Çıktılar:  data/model.json, data/sensor.csv, data/olaylar.csv, data/makineler.csv
Paketler:  numpy, pandas, scikit-learn
"""
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import average_precision_score

if len(sys.argv) != 2 or not (Path(sys.argv[1]) / "PdM_telemetry.csv").exists():
    sys.exit("Kullanım: python model/egit.py VERI_KLASORU  (klasörde PdM_*.csv dosyaları olmalı)")
VERI = Path(sys.argv[1])
CIKTI = Path(__file__).resolve().parent.parent / "data"
SENSOR = ["volt", "rotate", "pressure", "vibration"]
PARCA = ["comp1", "comp2", "comp3", "comp4"]
HATA = [f"error{i}" for i in range(1, 6)]
UFUK = pd.Timedelta(hours=48)          # kaç saat sonrasını tahmin ediyoruz
EGITIM_SONU = pd.Timestamp("2015-08-01")   # öncesi eğitim
DOGRULAMA_SONU = pd.Timestamp("2015-09-01")  # Ağustos: ayar kontrolü, sonrası test

oku = lambda ad: pd.read_csv(VERI / f"PdM_{ad}.csv", parse_dates=["datetime"])
tel, ariza, hata, bakim = oku("telemetry"), oku("failures"), oku("errors"), oku("maint")
mak = pd.read_csv(VERI / "PdM_machines.csv")

# 0) Temizleme: her arıza aynı zamanda bir parça değişimidir. Bakım dosyasında karşılığı
#    olmayan arızalar (18 kayıt, hepsi 2 Ocak 2015 03.00) değişim olarak eklenir.
degisim = ariza.rename(columns={"failure": "comp"})[["datetime", "machineID", "comp"]]
once = len(bakim)
bakim = pd.concat([bakim, degisim]).drop_duplicates().sort_values(["machineID", "datetime"]).reset_index(drop=True)
print("bakım kaydı:", once, "->", len(bakim))

# 1) Saatlik sensörleri 6 saatlik ortalamalara indir (02, 08, 14, 20'de biten dilimler)
tel["t"] = (tel.datetime - pd.Timedelta(hours=2)).dt.ceil("6h") + pd.Timedelta(hours=2)
alti = tel.groupby(["machineID", "t"])[SENSOR].mean().round(1).reset_index()


# 2) Her makine ve zaman için feature tablosu. Yalnızca o ana kadar bilinenler kullanılır.
def feature_tablosu():
    parcalar = []
    for mid, g in alti.groupby("machineID"):
        g = g.sort_values("t").reset_index(drop=True)
        t = g.t.to_numpy()
        f = pd.DataFrame({"machineID": mid, "t": t})
        for s in SENSOR:
            f[f"{s}_12s"] = g[s].rolling(2).mean()
            f[f"{s}_24s"] = g[s].rolling(4).mean()
        for h in HATA:
            z = np.sort(hata[(hata.machineID == mid) & (hata.errorID == h)].datetime.to_numpy())
            f[h] = np.searchsorted(z, t, "right") - np.searchsorted(z, t - np.timedelta64(24, "h"), "right")
        for c in PARCA:
            z = np.sort(bakim[(bakim.machineID == mid) & (bakim.comp == c)].datetime.to_numpy())
            i = np.searchsorted(z, t, "right") - 1
            f[f"{c}_gun"] = np.floor((t - z[i]) / np.timedelta64(1, "D"))
            a = np.sort(ariza[(ariza.machineID == mid) & (ariza.failure == c)].datetime.to_numpy())
            f[f"y_{c}"] = (np.searchsorted(a, t + UFUK.to_timedelta64(), "right") - np.searchsorted(a, t, "right") > 0).astype(int)
        parcalar.append(f)
    return pd.concat(parcalar).dropna().merge(mak[["machineID", "age"]], on="machineID")


T = feature_tablosu()
FEATURE = [c for c in T if c not in ("machineID", "t") and not c.startswith("y_")]
# Eğitim etiketleri test dönemine taşmasın diye sınırlardan 48 saat pay bırakılır
egit = T[T.t < EGITIM_SONU - UFUK]
dogr = T[(T.t >= EGITIM_SONU) & (T.t < DOGRULAMA_SONU - UFUK)]
test = T[(T.t >= DOGRULAMA_SONU) & (T.t <= pd.Timestamp("2015-12-30 08:00"))].copy()
print("satır: eğitim", len(egit), "doğrulama", len(dogr), "test", len(test))

# 3) Her parça için ayrı model
modeller, rapor = {}, {}
for c in PARCA:
    # Ayarlar Ağustos (doğrulama) sonuçlarına göre seçildi, test aylarına bakılmadı
    m = RandomForestClassifier(30, max_depth=8, min_samples_leaf=10, max_features=.5,
                               random_state=0, n_jobs=-1).fit(egit[FEATURE], egit[f"y_{c}"])
    test[f"p_{c}"] = m.predict_proba(test[FEATURE])[:, 1]
    s = SENSOR[PARCA.index(c)]
    kural = test[f"{s}_24s"] * (-1 if c == "comp2" else 1)  # karşılaştırma: tek sensöre bakan basit kural
    rapor[c] = dict(ap=average_precision_score(test[f"y_{c}"], test[f"p_{c}"]),
                    ap_kural=average_precision_score(test[f"y_{c}"], kural),
                    ap_dogrulama=average_precision_score(dogr[f"y_{c}"], m.predict_proba(dogr[FEATURE])[:, 1]),
                    onem={FEATURE[i]: round(float(v), 4) for i, v in enumerate(m.feature_importances_) if v > .005})
    # Ağaçları JSON'a yaz: site tahmini tarayıcıda bunlarla hesaplar (f = -2 ise yaprak)
    modeller[c] = [dict(f=[int(x) for x in a.tree_.feature], e=[round(float(x), 4) for x in a.tree_.threshold],
                        l=[int(x) for x in a.tree_.children_left], r=[int(x) for x in a.tree_.children_right],
                        v=[round(float(x[0][1] / x[0].sum()), 4) for x in a.tree_.value]) for a in m.estimators_]
print(pd.DataFrame({k: {a: b for a, b in v.items() if a != "onem"} for k, v in rapor.items()}).round(3).T)
for c in PARCA: print(c, rapor[c]["onem"])

# 4) Kullanıcının gördüğü hâliyle test: her sabah 08.00'de bir kez bak
sabah = test[test.t.dt.hour == 8]
for esik in (.05, 15 / 65, .3, .5, .7):
    dogru = toplam = alarm = yanlis = onceki = 0
    for c in PARCA:
        a = ariza[(ariza.failure == c) & (ariza.datetime > "2015-09-03 08:00") & (ariza.datetime <= "2015-12-31 08:00")]
        A = sabah[sabah[f"p_{c}"] >= esik]
        an = {k: g.t.tolist() for k, g in A.groupby("machineID")}
        dogru += sum(any(pd.Timedelta(0) < r.datetime - t <= UFUK for t in an.get(r.machineID, [])) for r in a.itertuples())
        toplam += len(a); alarm += len(A); yanlis += int((A[f"y_{c}"] == 0).sum())
        if abs(esik - 15 / 65) < 1e-9: print("  ", c, "arıza", len(a), "yakalanan", dogru - onceki)
        onceki = dogru
    print(f"eşik {esik:.2f}: arıza {toplam}, önceden yakalanan {dogru}, sabah alarmı {alarm}, yanlış {yanlis}")

# 5) Web sitesi dosyaları
bas = pd.Timestamp("2015-08-15 08:00")
a = alti[(alti.t >= bas) & (alti.t <= "2015-12-31 08:00")].copy()
a["dilim"] = ((a.t - bas) / pd.Timedelta(hours=6)).astype(int)
a[["machineID", "dilim"] + SENSOR].to_csv(CIKTI / "sensor.csv", index=False)
o = pd.concat([bakim.assign(tur="bakim", kod=bakim.comp), ariza.assign(tur="ariza", kod=ariza.failure),
               hata[hata.datetime >= bas - pd.Timedelta(days=1)].assign(tur="hata", kod=hata.errorID)])
o = o[(o.tur != "ariza") | (o.datetime >= "2015-01-01")].sort_values(["machineID", "datetime"])
o["zaman"] = o.datetime.dt.strftime("%Y-%m-%dT%H")
o[["machineID", "zaman", "tur", "kod"]].to_csv(CIKTI / "olaylar.csv", index=False)
mak.to_csv(CIKTI / "makineler.csv", index=False)
json.dump(dict(feature=FEATURE, parca=PARCA, modeller=modeller,
               ap={c: round(rapor[c]["ap"], 4) for c in PARCA}, onem={c: rapor[c]["onem"] for c in PARCA}),
          open(CIKTI / "model.json", "w"), separators=(",", ":"))
# Sitenin hesabını Python ile karşılaştırmak için
sabah[["machineID", "t"] + [f"p_{c}" for c in PARCA] + [f"y_{c}" for c in PARCA]].to_csv(CIKTI.parent / "model" / "kontrol_tahmin.csv", index=False, float_format="%.6f")
