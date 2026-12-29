// Kestira: veriyi yükler, modeli tarayıcıda çalıştırır, ekranları çizer.
const $ = id => document.getElementById(id);
const SAAT = 36e5, GUN = 24 * SAAT;
const VERI_BAS = Date.UTC(2015, 7, 15, 8);   // sensor.csv'de dilim 0
const TEST_BAS = Date.UTC(2015, 8, 1, 8);    // gün 0: 1 Eylül 08.00
const GUN_SAYISI = 121;                      // 1 Eylül - 30 Aralık
const SENSOR = ['volt', 'rotate', 'pressure', 'vibration'];
const SENSOR_AD = ['Voltaj', 'Devir', 'Basınç', 'Titreşim'];
const BELIRTI = ['Voltaj yükseliyor', 'Devir düşüyor', 'Basınç yükseliyor', 'Titreşim artıyor'];
const KOD_AD = ['', 'Parça 1, voltaj', 'Parça 2, devir', 'Parça 2, devir', 'Parça 3, basınç', 'Parça 4, titreşim'];
const KOD_ORAN = ['%19', '%100 (ikisi birlikte gelince)', '%18', '%50'];   // tüm yılın kayıtlarından
const KODLAR = [[1], [2, 3], [4], [5]];      // her parçanın arızadan önce verdiği hata kodları
const AY = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const M = {};            // makine no -> {yas, model, s:[4 dizi], bakim:[4 dizi], ariza:[4 dizi], hata:[...]}
let model, risk, orta = [], bant = [], hazir = false, seciliMakine = 0;

const tl = x => Math.round(x).toLocaleString('tr-TR') + ' TL';
const yuzde = p => p > 0 && p < .01 ? '<%1' : p > .99 ? '>%99' : '%' + Math.round(p * 100);
const tarih = (t, saat) => { const d = new Date(t); return `${d.getUTCDate()} ${AY[d.getUTCMonth()]}` + (saat ? ` ${String(d.getUTCHours()).padStart(2, '0')}.00` : ''); };
const gunZaman = g => TEST_BAS + g * GUN;
const zamanOku = z => Date.UTC(+z.slice(0, 4), z.slice(5, 7) - 1, +z.slice(8, 10), +z.slice(11, 13));

// ---- Model ----
function agac(a, x) { let i = 0; while (a.l[i] >= 0) i = x[a.f[i]] <= a.e[i] ? a.l[i] : a.r[i]; return a.v[i]; }
const tahmin = x => model.parca.map(c => { let s = 0; for (const a of model.modeller[c]) s += agac(a, x); return s / model.modeller[c].length; });

// Yalnızca t anına kadar bilinenlerle feature çıkarır; sıra model.json'daki ile aynıdır
function ozellik(m, t) {
  const d = (t - VERI_BAS) / (6 * SAAT), x = [];
  for (const s of m.s) { x.push((s[d] + s[d - 1]) / 2, (s[d] + s[d - 1] + s[d - 2] + s[d - 3]) / 4); }
  for (let k = 1; k <= 5; k++) x.push(m.hata.filter(h => h.k === k && h.t <= t && h.t > t - GUN).length);
  for (const b of m.bakim) x.push(Math.floor((t - b.filter(z => z <= t).at(-1)) / GUN));
  x.push(m.yas);
  return x;
}

// ---- Karar ----
const sayi = id => Math.max(1, +$(id).value.replace(/\D/g, '') || 0);
const esik = () => Math.min(1, sayi('cp') / sayi('cf'));
const durum = p => p >= esik() ? 'yap' : p >= esik() / 2 ? 'izle' : '';
function kalan(no, c, g) {   // hata kodu geldiyse son 24 saat, yoksa 24-48 saat
  const t = gunZaman(g);
  return M[no].hata.some(h => KODLAR[c].includes(h.k) && h.t <= t && h.t > t - GUN) ? '24 saatten az' : '24-48 saat';
}
const sonuc = (no, c, g) => { const t = gunZaman(g); return M[no].ariza[c].find(z => z > t && z <= t + 48 * SAAT); };

// ---- Yapılan bakımlar: yalnızca bu tarayıcıda saklanır ----
const ANAHTAR = 'ariza-pusulasi-bakim', KORUMA = 3;   // bakım, parçayı 3 gün riskli listesinden çıkarır
let yapilan = [];
try { const k = JSON.parse(localStorage.getItem(ANAHTAR)); if (Array.isArray(k)) yapilan = k; } catch { }
const sakla = () => { try { localStorage.setItem(ANAHTAR, JSON.stringify(yapilan)); } catch { } };
const bakildi = (no, c, k) => yapilan.find(y => y.no === +no && y.c === c && k >= y.g && k - y.g < KORUMA);
function bakimYap(no, c, not) { if (!bakildi(no, c, g())) yapilan.push({ no: +no, c, g: g(), not: (not || '').trim() }); sakla(); gunCiz(); }
function geriAl(no, c) { const y = bakildi(no, c, g()); yapilan = yapilan.filter(x => x !== y); sakla(); gunCiz(); }
const kac = m => String(m).replace(/[&<>"']/g, x => `&#${x.charCodeAt(0)};`);   // kullanıcı metnini güvenli yazar

// ---- Ekranlar ----
const g = () => +$('gun').value;
const acik = (no, k) => risk[no][k].map((p, c) => ({ no: +no, c, p })).filter(r => !bakildi(no, r.c, k)).sort((a, b) => b.p - a.p);
function genel() {
  const k = g(), hepsi = Object.keys(M).flatMap(no => acik(no, k)).sort((a, b) => b.p - a.p);
  const yap = hepsi.filter(r => durum(r.p) === 'yap'), is = hepsi.filter(r => durum(r.p)), makineSay = new Set(yap.map(r => r.no)).size;
  const bugun = yapilan.filter(y => bakildi(y.no, y.c, k) === y);
  $('baslik').textContent = makineSay ? `${tarih(gunZaman(k))} sabahı ${makineSay} makine bakım bekliyor` : `${tarih(gunZaman(k))} sabahı bekleyen acil bakım yok`;
  $('altbaslik').textContent = 'Her kare bir makine. Ayrıntı için kareye basın.';
  $('ozet').innerHTML = [[`${makineSay} / 100`, 'makine riskli'], [tl(yap.reduce((t, r) => t + r.p * sayi('cf'), 0)), 'bakım yapılmazsa beklenen kayıp'], [tl(yap.length * sayi('cp')), `${yap.length} bakımın maliyeti`]]
    .map(x => `<div class="kart"><div class="buyuk">${x[0]}</div><p>${x[1]}</p></div>`).join('');
  $('pano').innerHTML = Object.keys(M).map(no => {
    const r = acik(no, k)[0], d = (r && durum(r.p)) || (bugun.some(y => y.no === +no) ? 'bitti' : '');
    return `<a href="#makine-${no}" class="${d}" aria-label="Makine ${no}, ${{ yap: 'bakım yap', izle: 'izle', bitti: 'bakım yapıldı' }[d] || 'normal'}">${no}</a>`;
  }).join('');
  $('isler').innerHTML = is.map(r => {
    const z = sonuc(r.no, r.c, k);
    return `<div class="is"><a href="#makine-${r.no}"><div><h3>Makine ${r.no}, Parça ${r.c + 1}</h3><strong>${yuzde(r.p)} risk</strong></div>
    <p>${durum(r.p) === 'yap' ? 'Bugün bakım yapın. Kalan süre: ' + kalan(r.no, r.c, k) + '.' : 'İzleyin, yarın yeniden bakın.'}</p>
    ${$('gercek').checked ? `<p class="oldu">${z ? 'Gerçekleşti: ' + tarih(z, 1) + ' arızalandı.' : 'Bu parça 48 saat içinde arızalanmadı.'}</p>` : ''}</a>
    ${durum(r.p) === 'yap' ? `<button class="dgm kucuk" type="button" data-yap="${r.no}-${r.c}" aria-label="Makine ${r.no}, Parça ${r.c + 1} bakımı yapıldı">Bakım yapıldı</button>` : ''}</div>`;
  }).join('') || '<p>Bugün listede bekleyen makine yok.</p>';
  $('yapilan').innerHTML = bugun.length ? `<h3>Yapılan bakımlar</h3><ul>${bugun.map(y => `<li><span>Makine ${y.no}, Parça ${y.c + 1}, ${tarih(gunZaman(y.g))}${y.not ? `<br><span class="soluk">${kac(y.not)}</span>` : ''}</span><button class="dgm kucuk" type="button" data-geri="${y.no}-${y.c}">Geri al</button></li>`).join('')}</ul>` : '';
}

// Gerekçe: ilgili sensörü veya hata kodunu olağan hâle getirip modele yeniden sorar
function neden(no, r) {
  const m = M[no], k = g(), t = gunZaman(k), c = r.c, x = ozellik(m, t), ad = SENSOR_AD[c], say = v => v.toLocaleString('tr-TR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const dene2 = f => { const y = [...x]; f(y); return tahmin(y)[c]; };
  const simdi = x[c * 2 + 1], fark = Math.round((simdi / orta[c] - 1) * 100), kodlar = KODLAR[c], gelen = kodlar.filter(q => x[7 + q] > 0);
  const etki = q => r.p - q >= .02 ? ` ${yuzde(r.p)} olan risk, böyle olmasaydı ${yuzde(q)} olurdu.` : '';
  const pS = dene2(y => { y[c * 2] = y[c * 2 + 1] = orta[c]; }), pK = dene2(y => kodlar.forEach(q => { y[7 + q] = 0; }));
  const kodAd = kodlar.join(' ve ');
  const L = [
    [ad, `Son 24 saatin ortalaması ${say(simdi)}, olağan değer ${say(orta[c])}. ${Math.abs(fark) < 3 ? 'Olağan düzeyde.' : `%${Math.abs(fark)} ${fark > 0 ? 'yüksek' : 'düşük'}.`}${etki(pS)}`],
    ['Hata kodu', gelen.length === kodlar.length ? `Bu parçayla ilgili hata kodu ${kodAd} son 24 saatte geldi.${etki(pK)}` : gelen.length ? `Son 24 saatte yalnızca kod ${gelen[0]} geldi. Tek başına zayıf bir işaret, kod ${kodAd} birlikte gelince güçlü.` : `Bu parçayla ilgili hata kodu (${kodAd}) son 24 saatte gelmedi.`],
    ['Parça yaşı', `Parça ${c + 1}, ${x[13 + c]} gündür kullanılıyor.`],
    ['Maliyet', `Beklemenin beklenen maliyeti ${yuzde(r.p)} × ${tl(sayi('cf'))} = ${tl(r.p * sayi('cf'))}. Bakım ${tl(sayi('cp'))}. ${r.p >= esik() ? 'Bakım yapmak daha ucuz.' : 'Beklemek daha ucuz.'}`]];
  return `<h2>Neden bu öneri?</h2><p class="soluk" style="margin-top:6px">${durum(r.p) ? '' : 'En yüksek riskli parça: '}Parça ${c + 1}, risk ${yuzde(r.p)}</p><ul>${L.map(l => `<li><b>${l[0]}</b><span>${l[1]}</span></li>`).join('')}</ul>`;
}

function cubuk(p) { return p.map((q, c) => `<div class="cub ${durum(q)}"><span>Parça ${c + 1}</span><i><b style="width:${q * 100}%"></b></i><span>${yuzde(q)}</span></div>`).join(''); }

function makine() {
  const k = g(), no = seciliMakine || Object.keys(M).map(n => acik(n, k)[0]).filter(Boolean).sort((a, b) => b.p - a.p)[0].no, m = M[no], t = gunZaman(k);
  const bitti = yapilan.filter(y => y.no === +no && bakildi(no, y.c, k) === y), ilk = acik(no, k)[0], d = ilk ? durum(ilk.p) : '';
  const r = ilk && (d || !bitti.length) ? ilk : { no, c: bitti[0].c, p: risk[no][k][bitti[0].c] }, tamam = !d && bitti.length;
  $('msec').value = no; $('madi').textContent = `Makine ${no}`;
  $('mbilgi').textContent = `Model ${m.model}, ${m.yas} yaşında. ${tarih(t, 1)} itibarıyla.`;
  const z = sonuc(no, r.c, k);
  $('oneri').className = d;
  $('oneri').innerHTML = (tamam ? `<p><strong>Parça ${bitti.map(y => y.c + 1).join(' ve ')} için bakım yapıldı.</strong> ${tarih(gunZaman(bitti[0].g))}${bitti[0].not ? ', not: ' + kac(bitti[0].not) : ''}</p><p><button class="dgm kucuk" type="button" data-geri="${no}-${bitti[0].c}">Geri al</button></p>`
    : d === 'yap' ? `<p><strong>Parça ${r.c + 1} için bugün bakım yapın.</strong> Tahmini kalan süre: ${kalan(no, r.c, k)}.</p>`
    : d ? `<p><strong>Parça ${r.c + 1} izlenmeli.</strong> Risk ${yuzde(r.p)}, bakım yapmak henüz beklemekten pahalı.</p>` : `<p><strong>Bakım gerekmiyor.</strong> Önümüzdeki 48 saat için belirgin bir risk yok.</p>`)
    + ($('gercek').checked ? `<p>${z ? `Kayıtlarda Parça ${r.c + 1}, ${tarih(z, 1)} arızalanmış.` : m.ariza.some((_, c) => sonuc(no, c, k)) ? 'Kayıtlarda başka bir parça 48 saat içinde arızalanmış.' : 'Kayıtlarda 48 saat içinde arıza yok.'}</p>` : '');
  $('neden').innerHTML = neden(no, r);
  $('kayit').hidden = d !== 'yap'; $('byap').dataset.yap = `${no}-${r.c}`; $('byap').textContent = `Parça ${r.c + 1} bakımı yapıldı`;
  $('riskler').innerHTML = cubuk(risk[no][g()]);
  const olay = [...yapilan.filter(y => y.no === +no).map(y => [gunZaman(y.g), `Parça ${y.c + 1} bakımı yapıldı olarak işaretlendi${y.not ? ': ' + kac(y.not) : ''}`]), ...m.hata.map(h => [h.t, `Hata kodu ${h.k} (${KOD_AD[h.k]})`]), ...m.bakim.flatMap((b, c) => b.map(x => [x, m.ariza[c].includes(x) ? `Parça ${c + 1} arızalandı, değiştirildi` : `Parça ${c + 1} planlı bakımda değiştirildi`]))]
    .filter(o => o[0] <= t).sort((a, b) => b[0] - a[0]).slice(0, 7);
  $('gecmis').innerHTML = olay.map(o => `<li><span class="soluk">${tarih(o[0], 1)}</span><span>${o[1]}</span></li>`).join('');
  $('grafik').innerHTML = SENSOR_AD.map((ad, i) => `<div class="kart"><div class="bas"><h3>${ad}</h3><span class="kck soluk" id="deg${i}"></span></div><svg id="sv${i}" role="img" aria-label="${ad}, son 14 gün"></svg></div>`).join('');
  SENSOR.forEach((_, i) => ciz(i, m, t));
}

function ciz(i, m, t) {
  const sv = $('sv' + i), W = sv.clientWidth || 300, H = 150, son = (t - VERI_BAS) / (6 * SAAT), D = m.s[i].slice(son - 56, son + 1);
  const [a, b] = bant[i], lo = Math.min(a, ...D) - (b - a) * .15, hi = Math.max(b, ...D) + (b - a) * .15;
  const X = k => 34 + k / 56 * (W - 42), Y = v => 6 + (hi - v) / (hi - lo) * (H - 30), yaz = v => v.toLocaleString('tr-TR', { maximumFractionDigits: 1, minimumFractionDigits: 1 });
  const dis = D.at(-1) > b || D.at(-1) < a;
  const hatalar = m.hata.filter(h => KODLAR[i].includes(h.k) && h.t <= t && h.t > t - 14 * GUN).map(h => X((h.t - (t - 14 * GUN)) / (6 * SAAT)));
  sv.setAttribute('viewBox', `0 0 ${W} ${H}`);
  sv.innerHTML = `<rect x="34" y="${Y(b)}" width="${W - 42}" height="${Y(a) - Y(b)}" fill="var(--bant)"/>
    ${[a, b].map(v => `<text x="28" y="${Y(v) + 4}" text-anchor="end" font-size="13" fill="var(--soluk)">${Math.round(v)}</text>`).join('')}
    ${hatalar.map(x => `<line x1="${x}" x2="${x}" y1="6" y2="${H - 24}" stroke="var(--kirmizi)" stroke-width="2"/>`).join('')}
    <polyline points="${D.map((v, k) => X(k) + ',' + Y(v)).join(' ')}" fill="none" stroke="var(--mavi)" stroke-width="2"/>
    <circle cx="${X(56)}" cy="${Y(D[56])}" r="5" fill="${dis ? 'var(--kirmizi)' : 'var(--mavi)'}"/><line id="im${i}" y1="6" y2="${H - 24}" stroke="var(--soluk)" visibility="hidden"/>
    <text x="34" y="${H - 5}" font-size="13" fill="var(--soluk)">${tarih(t - 14 * GUN)}</text><text x="${W - 8}" y="${H - 5}" text-anchor="end" font-size="13" fill="var(--soluk)">${tarih(t)}</text>`;
  const simdi = () => { $('deg' + i).textContent = `Şimdi ${yaz(D[56])}${dis ? ', normal dışı' : ''}`; $('im' + i).setAttribute('visibility', 'hidden'); };
  simdi();
  sv.onpointermove = e => { const k = Math.max(0, Math.min(56, Math.round((e.clientX - sv.getBoundingClientRect().left - 34) / (W - 42) * 56))), l = $('im' + i); l.setAttribute('x1', X(k)); l.setAttribute('x2', X(k)); l.setAttribute('visibility', 'visible'); $('deg' + i).textContent = `${tarih(t - (56 - k) * 6 * SAAT, 1)}: ${yaz(D[k])}`; };
  sv.onpointerleave = simdi;
}

// Dört ayı baştan oynatır: eşik aşılınca bakım yapılır, aynı parçaya 3 gün içinde ikinci bakım yapılmaz
function geriyeDonuk() {
  const e = esik(), S = { ariza: 0, onlenen: 0, bakim: 0, bosa: 0, parca: [0, 1, 2, 3].map(() => [0, 0]) };
  for (const no in M) for (let c = 0; c < 4; c++) {
    const A = []; let son = -9;
    for (let k = 0; k < GUN_SAYISI; k++) if (risk[no][k][c] >= e && k - son >= 3) { A.push(gunZaman(k)); son = k; }
    const F = M[no].ariza[c].filter(z => z > TEST_BAS && z <= gunZaman(GUN_SAYISI));
    const kapsar = (a, z) => z > a && z - a <= 72 * SAAT;   // yapılan bakım 3 gün korur sayılır
    const on = F.filter(z => A.some(a => kapsar(a, z))).length;
    S.ariza += F.length; S.onlenen += on; S.bakim += A.length; S.bosa += A.filter(a => !F.some(z => kapsar(a, z))).length;
    S.parca[c][0] += on; S.parca[c][1] += F.length;
  }
  return S;
}
function maliyet(S) {
  const cp = sayi('cp'), cf = sayi('cf'), once = S.ariza * cf, sonra = S.bakim * cp + (S.ariza - S.onlenen) * cf, kar = once - sonra, mx = Math.max(once, sonra);
  $('mbaslik').textContent = kar > 0 ? `Dört ayda en fazla ${tl(kar)} tasarruf` : 'Bu maliyetlerle erken bakım kazandırmıyor';
  $('karsi').innerHTML = `<div><span>Arızayı bekleyince<b class="buyuk">${tl(once)}</b></span><i style="width:${once / mx * 100}%"></i></div><div class="biz"><span>Kestira Bakım ile<b class="buyuk">${tl(sonra)}</b></span><i style="width:${sonra / mx * 100}%"></i></div>`;
  $('uclu').innerHTML = [[`${S.onlenen} / ${S.ariza}`, 'arıza önceden yakalandı'], [S.bakim, 'bakım yapıldı'], [S.bosa, 'bakım gereksizdi']].map(x => `<div class="kart"><div class="buyuk">${x[0]}</div><p>${x[1]}</p></div>`).join('');
  $('kural').textContent = cp >= cf ? 'Bakım arızadan pahalı olduğu için sistem erken bakım önermiyor.' : `Bakım ${tl(cp)}, arıza ${tl(cf)}. Bu yüzden arıza riski ${yuzde(esik())} düzeyini geçince bakım yapmak beklemekten ucuz olur. Sistem her sabah 08.00'de bu kurala göre karar verir.`;
}

const DENE = ['volt', 'rotate', 'pressure', 'vibration', 'gun', 'age'];
function dene() {
  DENE.forEach(k => $('o-' + k).textContent = $('d-' + k).value + (k === 'gun' ? ' gün' : ''));
  const v = k => +$('d-' + k).value, x = [...SENSOR.flatMap(s => [v(s), v(s)]), ...[1, 2, 3, 4, 5].map(k => +$('d-error' + k).checked), ...Array(4).fill(v('gun')), v('age')];
  const p = tahmin(x), c = p.indexOf(Math.max(...p));
  $('dsonuc').innerHTML = cubuk(p);
  $('dyorum').textContent = durum(p[c]) === 'yap' ? `Parça ${c + 1} için bakım önerilir.` : durum(p[c]) ? `Parça ${c + 1} izlenmeli.` : 'Bakım gerekmiyor.';
}
const ORNEK = [['Normal makine', {}], ['Voltaj arızası', { volt: 191, e: [1] }], ['Devir arızası', { rotate: 369, e: [2, 3] }], ['Basınç arızası', { pressure: 125, e: [4] }], ['Titreşim arızası', { vibration: 50, e: [5] }]];

function modelEkrani(S) {
  $('modbaslik').textContent = `Model, ${S.ariza} arızanın ${S.onlenen} tanesini önceden tespit etti`;
  $('modalt').textContent = 'Bu bölümde kullanılan veri seti, yöntem, değerlendirme sonuçları ve çalışmanın sınırlılıkları açıklanmaktadır.';
  $('modsonuc').innerHTML = `Test döneminde gerçekleşen ${S.ariza} arızanın <strong>${S.onlenen}</strong> tanesi önceden tespit edilmiştir. Önerilen ${S.bakim} bakımın <strong>${S.bosa}</strong> tanesi ise yanlış alarmdır. Bu değerler, bakım ve arıza maliyetlerinin oranıyla belirlenen karar eşiğine bağlıdır; arıza maliyeti arttıkça eşik düşer.`;
  $('tablo').innerHTML = S.parca.map((p, c) => `<tr><td>Parça ${c + 1}</td><td>${BELIRTI[c]}</td><td>${KODLAR[c].join(' ve ')}</td><td>${KOD_ORAN[c]}</td><td>${p[0]} / ${p[1]}</td></tr>`).join('');
}

// ---- Tek sayfa: çizim, kaydırma ve menü ----
const BOLUM = ['genel', 'makine', 'maliyet', 'dene', 'model'];
function gunCiz() {   // tarih veya makine değişince
  if (!hazir) return;
  $('tarih').textContent = tarih(gunZaman(g())) + ' 2015';
  $('geri').disabled = g() === 0; $('ileri').disabled = g() === GUN_SAYISI - 1;
  genel(); makine();
}
function hepsiniCiz() {   // maliyet tutarları değişince
  if (!hazir) return;
  const S = geriyeDonuk();
  gunCiz(); maliyet(S); dene(); modelEkrani(S);
}
function git(yumusak) {   // adresteki bölüme kaydırır: #maliyet, #makine-53
  const h = location.hash.slice(1), e = h.match(/^makine-(\d+)$/), ad = e ? 'makine' : h;
  if (e && M[e[1]]) { seciliMakine = +e[1]; makine(); }
  if (!BOLUM.includes(ad)) return;
  const sakin = matchMedia('(prefers-reduced-motion:reduce)').matches;
  $('s-' + ad).scrollIntoView({ behavior: yumusak && !sakin ? 'smooth' : 'auto', block: 'start' });
}
function menu() {   // ekranda görünen bölümü menüde işaretler
  const ust = $('ust').offsetHeight + 80, son = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
  const ad = son ? BOLUM.at(-1) : BOLUM.filter(b => $('s-' + b).getBoundingClientRect().top <= ust).at(-1) || BOLUM[0];
  document.querySelectorAll('nav a').forEach(a => {
    const su = a.hash === '#' + ad;
    if (su === a.hasAttribute('aria-current')) return;
    su ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
    if (su) { const n = a.parentElement; n.scrollLeft = a.offsetLeft - n.offsetLeft - 40; }
  });
}

// ---- Takvim ----
const gunNo = (ay, d) => Math.round((Date.UTC(2015, ay, d, 8) - TEST_BAS) / GUN);
function takvimCiz() {
  const ay = +$('tk-ay').value, bos = (new Date(Date.UTC(2015, ay, 1)).getUTCDay() + 6) % 7, uzun = new Date(Date.UTC(2015, ay + 1, 0)).getUTCDate();
  $('gunler').innerHTML = ['Pt', 'Sa', 'Ça', 'Pe', 'Cu', 'Ct', 'Pz'].map(x => `<span>${x}</span>`).join('') + '<i></i>'.repeat(bos)
    + Array.from({ length: uzun }, (_, i) => { const n = gunNo(ay, i + 1); return `<button type="button" data-n="${n}" aria-label="${i + 1} ${AY[ay]}" aria-pressed="${n === g()}" ${n < 0 || n >= GUN_SAYISI ? 'disabled' : ''}>${i + 1}</button>`; }).join('');
}
function takvimAc(ac) {
  if (ac && !hazir) return;
  $('takvim').hidden = !ac; $('tarih').setAttribute('aria-expanded', ac);
  if (ac) { $('tk-ay').value = new Date(gunZaman(g())).getUTCMonth(); takvimCiz(); $('gunler').querySelector('[aria-pressed=true]')?.focus({ preventScroll: true }); }
}

async function yukle() {
  const oku = async ad => { const r = await fetch('data/' + ad); if (!r.ok) throw Error(ad); return r; };
  const satir = async ad => (await (await oku(ad)).text()).trim().split(/\r?\n/).slice(1).map(s => s.split(','));
  const [mo, mk, ol, se] = await Promise.all([oku('model.json').then(r => r.json()), satir('makineler.csv'), satir('olaylar.csv'), satir('sensor.csv')]);
  model = mo;
  for (const [no, md, yas] of mk) M[+no] = { model: +md.replace('model', ''), yas: +yas, s: [[], [], [], []], bakim: [[], [], [], []], ariza: [[], [], [], []], hata: [] };
  for (const [no, d, ...v] of se) v.forEach((x, i) => M[+no].s[i][+d] = +x);
  for (const [no, z, tur, kod] of ol) { const m = M[+no], n = +kod.at(-1), t = zamanOku(z); tur === 'hata' ? m.hata.push({ t, k: n }) : m[tur][n - 1].push(t); }
  bant = SENSOR.map((_, i) => { const a = Object.values(M).flatMap(m => m.s[i]).sort((x, y) => x - y); return [a[Math.floor(a.length * .025)], a[Math.floor(a.length * .975)]]; });
  orta = SENSOR.map((_, i) => { const a = Object.values(M).flatMap(m => m.s[i]).sort((x, y) => x - y); return a[a.length >> 1]; });
  risk = {}; for (const no in M) risk[no] = Array.from({ length: GUN_SAYISI }, (_, k) => tahmin(ozellik(M[no], gunZaman(k))));
  $('msec').innerHTML = Object.keys(M).map(n => `<option value="${n}">Makine ${n}</option>`).join('');
  $('hazir').innerHTML = ORNEK.map((o, i) => `<button class="dgm" type="button" data-i="${i}">${o[0]}</button>`).join('');
  $('tk-ay').innerHTML = [8, 9, 10, 11].map(a => `<option value="${a}">${AY[a]}</option>`).join('');
  $('yukle').hidden = true; for (const b of BOLUM) $('s-' + b).hidden = false;
  $('hakkinda').hidden = false;
  hazir = true; hepsiniCiz(); menu(); if (location.hash) git(false);
}
const gunSec = n => { $('gun').value = n; gunCiz(); };
$('gun').addEventListener('input', gunCiz); $('gercek').addEventListener('input', gunCiz);
$('geri').onclick = () => gunSec(g() - 1); $('ileri').onclick = () => gunSec(g() + 1);
$('tarih').onclick = () => takvimAc($('takvim').hidden);
$('tk-ay').addEventListener('change', takvimCiz);
$('gunler').onclick = e => { const n = e.target.dataset?.n; if (n === undefined) return; gunSec(n); takvimAc(false); $('tarih').focus({ preventScroll: true }); };
addEventListener('pointerdown', e => { if (!$('takvim').hidden && !e.target.closest('.tkut')) takvimAc(false); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('takvim').hidden) { takvimAc(false); $('tarih').focus({ preventScroll: true }); } });
$('msec').addEventListener('change', e => { seciliMakine = +e.target.value; makine(); });
for (const id of ['cp', 'cf']) $(id).addEventListener('input', hepsiniCiz);
document.addEventListener('click', e => {
  const dg = e.target.closest('[data-yap],[data-geri]');
  if (dg && hazir) {
    const [no, c] = (dg.dataset.yap || dg.dataset.geri).split('-').map(Number), not = dg.id === 'byap' ? $('bnot').value : '';
    if (dg.closest('#s-makine')) seciliMakine = no;
    dg.dataset.yap ? bakimYap(no, c, not) : geriAl(no, c);
    if (dg.id === 'byap') $('bnot').value = '';
    return;
  }
  const a = e.target.closest('a[href^="#"]'); if (a && hazir && a.hash === location.hash) { e.preventDefault(); git(true); } });
$('form').addEventListener('input', () => hazir && dene());
$('hazir').onclick = e => { const o = ORNEK[e.target.dataset?.i]; if (!o) return; const v = { volt: 171, rotate: 447, pressure: 100, vibration: 40, gun: 60, age: 10, ...o[1] }; DENE.forEach(k => $('d-' + k).value = v[k]); for (let k = 1; k <= 5; k++) $('d-error' + k).checked = !!v.e?.includes(k); dene(); };
addEventListener('hashchange', () => hazir && git(true));
addEventListener('scroll', () => hazir && menu(), { passive: true });
let genislik = innerWidth;
addEventListener('resize', () => { if (hazir && innerWidth !== genislik) { genislik = innerWidth; makine(); } });
const barOlc = new ResizeObserver(() => document.documentElement.style.setProperty('--bar', $('ust').offsetHeight + 'px')); barOlc.observe($('ust'));
yukle().catch(e => { $('yukle').textContent = `Veri dosyası açılamadı (${e.message}). Sayfayı bir web sunucusu üzerinden açın.`; console.error(e); });
