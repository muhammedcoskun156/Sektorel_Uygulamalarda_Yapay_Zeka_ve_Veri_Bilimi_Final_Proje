"""Sitenin tarayıcıda hesapladığı tahminleri Python modelinin sonuçlarıyla karşılaştırır.

Kurulum:   pip install playwright  ve  playwright install chromium
Kullanım:  python testler/tahmin_kontrol.py
"""
import csv
import subprocess
import sys
import time
from datetime import datetime
from pathlib import Path

from playwright.sync_api import sync_playwright

KOK = Path(__file__).resolve().parent.parent
ILK_GUN = datetime(2015, 9, 1, 8)
PORT = "8765"

sunucu = subprocess.Popen([sys.executable, "-m", "http.server", PORT, "-d", str(KOK)],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
time.sleep(1)
try:
    with sync_playwright() as p:
        tarayici = p.chromium.launch()
        sayfa = tarayici.new_page()
        sayfa.goto(f"http://localhost:{PORT}/")
        sayfa.wait_for_function("hazir", timeout=60000)
        risk = sayfa.evaluate("risk")
        tarayici.close()
finally:
    sunucu.terminate()

en_buyuk = sayi = 0
with open(KOK / "model" / "kontrol_tahmin.csv", encoding="utf-8") as dosya:
    for satir in csv.DictReader(dosya):
        gun = (datetime.fromisoformat(satir["t"]) - ILK_GUN).days
        for i in range(4):
            fark = abs(risk[satir["machineID"]][gun][i] - float(satir[f"p_comp{i + 1}"]))
            en_buyuk, sayi = max(en_buyuk, fark), sayi + 1

print(f"{sayi} tahmin karşılaştırıldı, en büyük fark {en_buyuk:.4f}")
sys.exit("BAŞARISIZ: fark 0,01'den büyük" if en_buyuk > 0.01 else 0)
