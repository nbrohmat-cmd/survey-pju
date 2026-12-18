/* Hitung.gs — Logika perhitungan murni: jarak Haversine, kabel, rekap tiang/lampu/panel, radius tikungan,
 * simulasi pencahayaan metode lumen, energi (kWh) dan kalkulator daya PLN (satu mesin untuk semua layar).
 * Berkas ini IDENTIK dengan frontend/js/hitung.js: aturan yang sama dipakai di server dan di HP (tampilan instan & offline).
 * Tidak memakai layanan Google apa pun sehingga bisa diuji di Node. */
var Hitung = (function () {
  'use strict';
  var R = 6371008.8; // jari-jari rata-rata bumi (m)

  function rad(d) { return d * Math.PI / 180; }
  function num(v, d) { var n = parseFloat(String(v === undefined || v === null ? '' : v).replace(',', '.')); return isNaN(n) ? (d === undefined ? 0 : d) : n; }
  function r1(x) { return Math.round(x * 10) / 10; }
  function kosong(v) { return v === undefined || v === null || String(v).trim() === ''; }

  /** Jarak Haversine antara dua koordinat dalam meter */
  function jarak(lat1, lon1, lat2, lon2) {
    var dLat = rad(num(lat2) - num(lat1)), dLon = rad(num(lon2) - num(lon1));
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(rad(num(lat1))) * Math.cos(rad(num(lat2))) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  /** Toleransi & jarak standar yang berlaku: Ruas → Proyek → Pengaturan default */
  function efektif(ruas, proyek, def) {
    ruas = ruas || {}; proyek = proyek || {}; def = def || {};
    var tol = !kosong(ruas['Toleransi_Kabel_%']) ? num(ruas['Toleransi_Kabel_%']) : !kosong(proyek['Toleransi_Kabel_%']) ? num(proyek['Toleransi_Kabel_%']) : num(def.toleransi, 10);
    var std = !kosong(ruas['Jarak_Standar_Tiang_m']) ? num(ruas['Jarak_Standar_Tiang_m']) : !kosong(proyek['Jarak_Standar_Tiang_m']) ? num(proyek['Jarak_Standar_Tiang_m']) : num(def.jarakStandar, 40);
    var sumber = !kosong(ruas['Toleransi_Kabel_%']) ? 'Ruas' : !kosong(proyek['Toleransi_Kabel_%']) ? 'Proyek' : 'Default';
    return { tol: tol, std: std, sumber: sumber };
  }

  function kabel(j, tol) { return r1(j * (1 + tol / 100)); }
  function lampu(t) { return String(t['Tipe_Ornamen'] || 'Single') === 'Double' ? 2 : 1; }
  function aktif(t) { return String(t['Dihapus'] || '') !== 'Ya'; }
  function urutNo(a, b) {
    var d = num(a['No_Tiang'], 1e9) - num(b['No_Tiang'], 1e9);
    if (d) return d;
    return String(a['Waktu_Survey'] || '').localeCompare(String(b['Waktu_Survey'] || '')) || String(a['ID_Titik']).localeCompare(String(b['ID_Titik']));
  }

  /**
   * Hitung ulang seluruh proyek.
   * @return {{titik:Object, ruas:Object, total:Object, bentang:Array}}
   *   titik[id] = nilai turunan (No_Tiang, Jarak_Dari_Tiang_Sebelumnya_m, Panjang_Kabel_m, Melebihi_Standar, Jumlah_Lampu)
   */
  function proyek(pr, ruasList, titikList, def) {
    var out = { titik: {}, ruas: {}, total: null, bentang: [] };
    var semua = (titikList || []).filter(aktif);
    var panel = semua.filter(function (t) { return t['Jenis_Titik'] === 'Panel'; }).sort(urutNo);
    var panelById = {};
    panel.forEach(function (p, i) {
      panelById[p['ID_Titik']] = p;
      out.titik[p['ID_Titik']] = { No_Tiang: i + 1, Jarak_Dari_Tiang_Sebelumnya_m: 0, Panjang_Kabel_m: 0, Melebihi_Standar: 'Tidak', Jumlah_Lampu: 0 };
    });
    var T = { Jumlah_Ruas: 0, Jumlah_Panel: panel.length, Jumlah_Tiang: 0, Jumlah_Single: 0, Jumlah_Double: 0, Jumlah_Lampu: 0, Total_Jarak_m: 0, Total_Kabel_Exact: 0, Jumlah_Melebihi: 0, Kabel_Panel_m: 0 };
    var ruasUrut = (ruasList || []).slice().sort(function (a, b) { return num(a['Urutan'], 999) - num(b['Urutan'], 999); });
    ruasUrut.forEach(function (rs) {
      var ef = efektif(rs, pr, def), id = rs['ID_Ruas'];
      var tiang = semua.filter(function (t) { return t['Jenis_Titik'] !== 'Panel' && t['ID_Ruas'] === id; }).sort(urutNo);
      var R0 = { Jumlah_Tiang: tiang.length, Jumlah_Single: 0, Jumlah_Double: 0, Jumlah_Lampu: 0, Total_Jarak_m: 0, Total_Kabel_m: 0, Jumlah_Melebihi: 0, Toleransi: ef.tol, Jarak_Standar: ef.std, Sumber: ef.sumber, Jarak_Panel_m: 0 };
      var idPanel = rs['ID_Panel_Sumber'] || (tiang[0] && tiang[0]['ID_Panel_Sumber']) || '';
      var pnl = panelById[idPanel];
      tiang.forEach(function (t, i) {
        var j = 0, dari = null, lebih = false, isPanel = false;
        if (i === 0 && pnl) { dari = pnl; isPanel = true; }
        else if (i > 0) dari = tiang[i - 1];
        if (dari) j = r1(jarak(dari['Latitude'], dari['Longitude'], t['Latitude'], t['Longitude']));
        if (!isPanel && i > 0 && j > ef.std) lebih = true;
        var kb = dari ? kabel(j, ef.tol) : 0, lp = lampu(t);
        out.titik[t['ID_Titik']] = { No_Tiang: i + 1, Jarak_Dari_Tiang_Sebelumnya_m: j, Panjang_Kabel_m: kb, Melebihi_Standar: lebih ? 'Ya' : 'Tidak', Jumlah_Lampu: lp };
        if (lp === 2) R0.Jumlah_Double++; else R0.Jumlah_Single++;
        R0.Jumlah_Lampu += lp; R0.Total_Jarak_m += j; R0.Total_Kabel_m += kb;
        if (lebih) R0.Jumlah_Melebihi++;
        if (isPanel) R0.Jarak_Panel_m = j;
        if (dari) out.bentang.push({
          ID_Ruas: id, Nama_Jalan: rs['Nama_Jalan'], ID_Dari: dari['ID_Titik'], ID_Ke: t['ID_Titik'],
          Dari: isPanel ? 'Panel ' + (panel.indexOf(pnl) + 1) : 'Tiang ' + i, Ke: 'Tiang ' + (i + 1), Panel: isPanel,
          Lat1: num(dari['Latitude']), Lon1: num(dari['Longitude']), Lat2: num(t['Latitude']), Lon2: num(t['Longitude']),
          Jarak_m: j, Kabel_m: kb, Melebihi: lebih, Toleransi: ef.tol, Jarak_Standar: ef.std
        });
      });
      R0.Total_Jarak_m = r1(R0.Total_Jarak_m); R0.Total_Kabel_m = r1(R0.Total_Kabel_m);
      out.ruas[id] = R0;
      T.Jumlah_Ruas++; T.Jumlah_Tiang += R0.Jumlah_Tiang; T.Jumlah_Single += R0.Jumlah_Single; T.Jumlah_Double += R0.Jumlah_Double;
      T.Jumlah_Lampu += R0.Jumlah_Lampu; T.Total_Jarak_m += R0.Total_Jarak_m; T.Total_Kabel_Exact += R0.Total_Kabel_m; T.Jumlah_Melebihi += R0.Jumlah_Melebihi;
      T.Kabel_Panel_m += kabel(R0.Jarak_Panel_m, ef.tol);
    });
    T.Total_Jarak_m = r1(T.Total_Jarak_m);
    T.Total_Kabel_m = Math.ceil(r1(T.Total_Kabel_Exact)); // dibulatkan ke atas untuk pengadaan
    T.Kabel_Panel_m = r1(T.Kabel_Panel_m);
    out.total = T;
    return out;
  }

  /** Validasi koordinat; mengembalikan daftar peringatan (bukan galat) */
  function cekKoordinat(lat, lon, acuan) {
    var w = [];
    lat = num(lat, NaN); lon = num(lon, NaN);
    if (isNaN(lat) || lat < -90 || lat > 90) return { ok: false, pesan: 'Latitude harus di antara -90 dan 90.' };
    if (isNaN(lon) || lon < -180 || lon > 180) return { ok: false, pesan: 'Longitude harus di antara -180 dan 180.' };
    if (acuan && jarak(acuan.lat, acuan.lon, lat, lon) > 50000) w.push('Titik berada lebih dari 50 km dari titik pertama proyek.');
    return { ok: true, peringatan: w };
  }

  /* ======================= TIKUNGAN (Pedoman Gambar 3.6 & 3.7) ======================= */
  /** Jari-jari lingkaran melalui tiga titik (m). Lurus/kolinear → Infinity */
  function radius3(a, b, c) {
    var lat0 = rad(num(b['Latitude'])), k = 111320;
    var xy = function (t) { return [num(t['Longitude']) * k * Math.cos(lat0), num(t['Latitude']) * 110574]; };
    var A = xy(a), B = xy(b), C = xy(c);
    var ab = Math.hypot(B[0] - A[0], B[1] - A[1]), bc = Math.hypot(C[0] - B[0], C[1] - B[1]), ca = Math.hypot(A[0] - C[0], A[1] - C[1]);
    var luas2 = Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (C[0] - A[0]) * (B[1] - A[1]));
    if (luas2 < 1e-6) return Infinity;
    return ab * bc * ca / (2 * luas2);
  }
  /** Daftar tiang di tikungan (radius ≤ 1.000 m) beserta jarak maksimal yang disarankan dari jarak normal e */
  function tikungan(tiangUrut, e) {
    var out = [];
    for (var i = 1; i < tiangUrut.length - 1; i++) {
      var r = radius3(tiangUrut[i - 1], tiangUrut[i], tiangUrut[i + 1]);
      if (!(r <= 1000)) continue;
      var kecil = r < 305;
      out.push({ ID_Titik: tiangUrut[i]['ID_Titik'], indeks: i, radius: Math.round(r), aturan: kecil ? '0,7e' : '0,75e (ujung 0,90e)', faktor: kecil ? 0.7 : 0.75,
        jarakSaran: r1((kecil ? 0.7 : 0.75) * e), jarakUjung: kecil ? r1(0.7 * e) : r1(0.9 * e) });
    }
    return out;
  }

  /* ======================= SIMULASI PENCAHAYAAN ======================= */
  var Q0 = { R1: 0.10, R2: 0.07, R3: 0.07, R4: 0.08 };
  function norm(v) { return String(v || '').toLowerCase().replace(/\s+/g, ' ').trim(); }
  /** Cari baris Acuan_Standar: klasifikasi + konflik sama, Kelas_R sama atau kosong/'-' (berlaku semua) */
  function acuan(daftar, klas, konflik, kelasR, sumber) {
    var k = norm(klas), f = norm(konflik), r = norm(kelasR), s = norm(sumber), hasil = null;
    (daftar || []).forEach(function (a) {
      if (norm(a['Klasifikasi_Jalan']) !== k || norm(a['Konflik_Pejalan']) !== f) return;
      if (s && norm(a['Sumber']) !== s) return;
      var ar = norm(a['Kelas_R']);
      if (ar === r) hasil = a; else if ((!ar || ar === '-') && !hasil) hasil = a;
    });
    return hasil;
  }
  function rentangTinggi(klas) {
    var k = norm(klas);
    if (/pejalan|trotoar|taman/.test(k)) return { min: 4, maks: 6, label: 'bukan lalu lintas kendaraan 4–6 m' };
    return { min: 6, maks: 13, label: 'lalu lintas kendaraan 6–13 m (lampu menara di atas 20 m)' };
  }
  var DUA_SISI = { berhadapan: 1, berselang: 1, median: 1 };
  /**
   * Metode lumen: Eavg = N × Φ × UF × MF / (W × S)
   * inp: { fluks, lampuPerTitik, uf, mf, lebar, jarak, konfigurasi, kelasR, klasifikasi, tinggi, target:{eavg,rasio,lavg} }
   */
  function simLumen(inp) {
    var o = { metode: 'lumen', eavg: null, lavg: null, N: 0, S: 0, status: '', rasio: 'Perlu IES', peringatan: [], rekomendasi: [], galat: [] };
    var konf = norm(inp.konfigurasi) || 'kiri', lpt = num(inp.lampuPerTitik, 1) || 1;
    var fl = num(inp.fluks), uf = num(inp.uf), mf = num(inp.mf), W = num(inp.lebar), j = num(inp.jarak), t = inp.target || null;
    var rg = rentangTinggi(inp.klasifikasi), h = num(inp.tinggi);
    if (h && h <= 20 && (h < rg.min || h > rg.maks)) o.peringatan.push('Tinggi pasang ' + h + ' m di luar rentang ' + rg.label + '. Jelaskan di catatan.');
    if (/terowongan/.test(norm(inp.klasifikasi))) { o.status = 'Perlu Acuan Klien'; o.peringatan.push('Pedoman belum memuat target terowongan. Pakai acuan klien.'); return o; }
    if (konf === 'katenasi' || konf === 'tidak beraturan') { o.status = 'Perlu IES'; o.peringatan.push('Konfigurasi ' + konf + ' tidak didukung metode lumen. Pakai file IES/LDT.'); return o; }
    if (!(fl > 0)) o.galat.push('Fluks lampu belum diisi.');
    if (!(uf > 0 && uf <= 1)) o.galat.push('UF harus di antara 0 dan 1 (diisi Ahli Penerangan di Katalog Lampu atau di simulasi).');
    if (!(mf > 0 && mf <= 1)) o.galat.push('Faktor pemeliharaan harus di antara 0 dan 1.');
    if (!(W > 0)) o.galat.push('Lebar jalan wajib diisi dan lebih besar dari 0.');
    if (!(j > 0)) o.galat.push('Jarak tiang belum ada.');
    if (o.galat.length) { o.status = 'Belum Lengkap'; return o; }
    var N = DUA_SISI[konf] ? (konf === 'median' ? lpt : 2 * lpt) : lpt, S = konf === 'berselang' ? 2 * j : j;
    o.N = N; o.S = r1(S);
    o.eavg = Math.round(N * fl * uf * mf / (W * S) * 100) / 100;
    var q = Q0[String(inp.kelasR || '').toUpperCase()]; if (q) o.lavg = Math.round(q * o.eavg * 1000) / 1000;
    if (!t || !(num(t.eavg) > 0)) { o.status = 'Perlu Acuan Klien'; o.peringatan.push('Acuan target untuk klasifikasi ini belum ada di tabel Acuan Standar.'); return o; }
    var target = num(t.eavg), kurang = o.eavg < target;
    var dua = !!DUA_SISI[konf] && !(konf === 'median' && lpt < 2);
    o.status = kurang ? 'Tidak Lulus' : (dua ? 'Perlu IES' : 'Estimasi');
    var sMax = N * fl * uf * mf / (W * target), flMin = target * W * S / (N * uf * mf);
    if (kurang) {
      o.rekomendasi.push('Rapatkan jarak tiang menjadi ≤ ' + r1(konf === 'berselang' ? sMax / 2 : sMax) + ' m, atau');
      o.rekomendasi.push('pakai lampu dengan fluks ≥ ' + Math.ceil(flMin) + ' lm per lampu.');
    } else if (o.eavg > target * 1.5) {
      o.rekomendasi.push('Eavg ' + Math.round(o.eavg / target * 100) + '% dari target. Lampu dengan fluks ±' + Math.ceil(flMin * 1.1) + ' lm (cadangan 10%) sudah cukup dan lebih hemat daya.');
    }
    if (dua) o.peringatan.push('Konfigurasi dua sisi: Eavg hanya perkiraan. Rasio kemerataan wajib dihitung dengan file IES.');
    return o;
  }
  /** Penilaian hasil grid IES terhadap target */
  function nilaiIes(g, t) {
    if (!t || !(num(t.eavg) > 0)) return 'Perlu Acuan Klien';
    var ok = g.eavg >= num(t.eavg) && (!(num(t.rasio) > 0) || g.rasio <= num(t.rasio)) && (!(num(t.lavg) > 0) || g.lavg == null || g.lavg >= num(t.lavg));
    return ok ? 'Lulus' : 'Tidak Lulus';
  }

  /* ======================= ENERGI & DAYA PLN ======================= */
  /** Jam setara daya penuh dari Mode_Redup. Format: "18-22:1; 22-5:0,5; 5-6:1" atau "4:1; 6:0,5; 2:1". Kosong → jamDefault */
  function jamEfektif(mode, jamDefault) {
    var s = String(mode || '').trim(); if (!s) return num(jamDefault, 12);
    var tot = 0, ada = false;
    s.split(/[;\n]+/).forEach(function (seg) {
      var m = seg.split(':'); if (m.length < 2) return;
      var f = num(m[m.length - 1], NaN), jam = m.slice(0, -1).join(':').trim(), dur;
      if (isNaN(f)) return;
      var r = jam.split('-');
      if (r.length === 2) { var a = num(r[0], NaN), b = num(r[1], NaN); if (isNaN(a) || isNaN(b)) return; dur = (b - a + 24) % 24 || 24; }
      else dur = num(jam, NaN);
      if (isNaN(dur)) return;
      tot += dur * f; ada = true;
    });
    return ada ? Math.round(tot * 100) / 100 : num(jamDefault, 12);
  }
  /** Baris rangkaian otomatis dari survei, dikelompokkan per panel → ruas × ornamen × ID_Lampu */
  function barisEnergi(ruasList, titikList, katalog) {
    var kat = {}; (katalog || []).forEach(function (k) { kat[k['ID_Lampu']] = k; });
    var ruasBy = {}; (ruasList || []).forEach(function (r) { ruasBy[r['ID_Ruas']] = r; });
    var out = {};
    (titikList || []).filter(aktif).forEach(function (t) {
      if (t['Jenis_Titik'] === 'Panel') { out[t['ID_Titik']] = out[t['ID_Titik']] || []; return; }
      var r = ruasBy[t['ID_Ruas']] || {}, pnl = t['ID_Panel_Sumber'] || r['ID_Panel_Sumber'] || 'TANPA';
      var orn = String(t['Tipe_Ornamen'] || 'Single') === 'Double' ? 'Double' : 'Single', idL = t['ID_Lampu'] || '', k = kat[idL] || {};
      var kunci = (t['ID_Ruas'] || '-') + '|' + orn + '|' + idL;
      var arr = out[pnl] = out[pnl] || [], row = null;
      arr.forEach(function (x) { if (x.kunci === kunci) row = x; });
      if (!row) arr.push(row = { kunci: kunci, nama: (r['Nama_Jalan'] || 'Tanpa ruas') + ' · ' + orn + ' · ' + (idL ? (k['Merek'] ? k['Merek'] + ' ' : '') + (k['Tipe'] || idL) : (t['Jenis_Watt_Lampu'] || 'lampu belum dipilih')),
        idRuas: t['ID_Ruas'] || '', idLampu: idL, titik: 0, lpt: orn === 'Double' ? 2 : 1, w: num(k['Daya_Sistem_W']), cos: num(k['Faktor_Daya']), mode: k['Mode_Redup'] || '', jenis: 'Aktif', ikut: true, otomatis: true });
      row.titik++;
    });
    return out;
  }
  /**
   * Mesin daya PLN (dipakai layar Energi, Kalkulator, laporan, dokumen pengajuan, dan server).
   * rows: [{nama,titik,lpt,w,cos,jenis:'Aktif'|'Spare',ikut,mode}]
   * par: { fase: 0 (otomatis dari ambang) | 1 | 3 (diatur per panel), metode:'cos_margin'|'faktor'|'cos', cos (opsional, menimpa per baris), cosDefault, margin, faktor, faktorKeb, ambang, rugiDriver,
   *        jam, hari, tarif, batas:{lampu,w,va} }
   * std: [{Daya_VA, Fase, Aktif}]
   */
  function dayaPln(rows, par, std) {
    par = par || {};
    var metode = par.metode || 'cos_margin', cosDef = num(par.cosDefault, 0.9) || 0.9, cosPaksa = num(par.cos, 0);
    var rugi = num(par.rugiDriver, 0) / 100, jamDef = num(par.jam, 12), hari = num(par.hari, 30) || 30;
    var o = { totalTitik: 0, totalLampu: 0, lampuAktif: 0, lampuSpare: 0, real: 0, semu: 0, keb: 0, fase: null, faseMode: 'otomatis', diajukan: null, alternatif: null,
      kwhHari: 0, kwhBulan: 0, kwhTahun: 0, biayaBulan: null, kwhMeter: 1, kwhMeterRinci: [], peringatan: [], baris: [] };
    (rows || []).forEach(function (r) {
      var lampu = num(r.titik) * (num(r.lpt, 1) || 1), w = num(r.w) * (1 + rugi), real = lampu * w;
      var cos = cosPaksa > 0 ? cosPaksa : (num(r.cos) > 0 ? num(r.cos) : cosDef);
      var b = { nama: r.nama, titik: num(r.titik), lampu: lampu, w: Math.round(w * 10) / 10, real: real, cos: cos, jenis: r.jenis || 'Aktif', ikut: r.ikut !== false, t: jamEfektif(r.mode, jamDef) };
      o.baris.push(b);
      if (!b.ikut) return;
      if (!(num(r.w) > 0)) o.peringatan.push('Daya lampu belum diisi pada "' + r.nama + '".');
      o.totalTitik += b.titik; o.totalLampu += lampu; o.real += real;
      o.semu += metode === 'faktor' ? real * (num(par.faktor, 1.6) || 1.6) : real / cos;
      if (b.jenis === 'Spare') o.lampuSpare += lampu; else { o.lampuAktif += lampu; o.kwhHari += real * b.t / 1000; }
    });
    o.keb = metode === 'cos_margin' ? o.semu * (1 + num(par.margin, 15) / 100) : o.semu * (num(par.faktorKeb, 1) || 1);
    o.real = Math.round(o.real * 10) / 10; o.semu = Math.round(o.semu); o.keb = Math.round(o.keb);
    var aktifStd = (std || []).filter(function (x) { return String(x['Aktif'] === undefined ? 'Ya' : x['Aktif']) !== 'Tidak' && num(x['Daya_VA']) > 0; });
    var daftar = function (f) { return aktifStd.filter(function (x) { return num(x['Fase']) === f; }).map(function (x) { return num(x['Daya_VA']); }).sort(function (a, b) { return a - b; }); };
    var pilih = function (f) { var l = daftar(f); for (var i = 0; i < l.length; i++) if (l[i] >= o.keb) return { fase: f, va: l[i], alt: l[i + 1] || null }; return null; };
    if (o.keb > 0) {
      var ambang = num(par.ambang, 5500), paksa = num(par.fase, 0), hasil;
      o.faseMode = paksa === 1 || paksa === 3 ? 'manual' : 'otomatis';
      if (paksa === 1) { hasil = pilih(1); if (!hasil) o.peringatan.push('Kebutuhan ' + o.keb + ' VA melebihi daya 1 fasa terbesar. Ganti panel ke 3 fasa atau pisahkan panel.'); }
      else if (paksa === 3) hasil = pilih(3);
      else {
        hasil = o.keb > ambang ? pilih(3) : (pilih(1) || pilih(3));
        if (o.keb <= ambang && hasil && hasil.fase === 3) o.peringatan.push('Tidak ada daya standar 1 fasa yang cukup. Dipakai daftar 3 fasa.');
      }
      if (hasil) { o.fase = hasil.fase; o.diajukan = hasil.va; o.alternatif = hasil.alt; }
      else if (paksa !== 1) o.peringatan.push('Kebutuhan ' + o.keb + ' VA melebihi daya terbesar di tabel Daya Standar PLN. Hubungi PLN (kemungkinan sambungan tegangan menengah).');
    } else if (!o.totalLampu) o.peringatan.push('Panel ini belum melayani lampu.');
    o.kwhHari = Math.round(o.kwhHari * 100) / 100;
    o.kwhBulan = Math.round(o.kwhHari * hari * 100) / 100;
    o.kwhTahun = Math.round(o.kwhHari * 365 * 100) / 100;
    var tarif = num(par.tarif, 0); if (tarif > 0) o.biayaBulan = Math.round(o.kwhBulan * tarif);
    var bt = par.batas || {}, va = o.diajukan || o.keb;
    [['lampu', o.totalLampu, 'lampu'], ['w', o.real, 'W daya real'], ['va', va, 'VA']].forEach(function (x) {
      var mx = num(bt[x[0]]); if (!(mx > 0)) return;
      var n = Math.ceil(x[1] / mx); o.kwhMeterRinci.push({ jenis: x[0], nilai: x[1], batas: mx, perlu: n, label: x[2] });
      if (n > o.kwhMeter) o.kwhMeter = n;
    });
    if (o.kwhMeter > 1) o.peringatan.push('Melebihi batas aturan daerah. Usulan ' + o.kwhMeter + ' kWh meter atau pisahkan panel.');
    return o;
  }

  /** Parameter mesin daya untuk satu panel: simpanan panel → proyek → default Pengaturan */
  function parEnergi(simpan, def, pr) {
    simpan = simpan || {}; def = def || {}; pr = pr || {};
    var pilih = function (v, d) { return kosong(v) ? d : num(v, d); };
    return {
      fase: num(simpan['Fase_Pilihan'], 0), metode: simpan['Metode_VA'] || def.metode || 'cos_margin',
      cos: pilih(simpan['Faktor_Daya'], 0), cosDefault: num(def.cosDefault, 0.9), margin: pilih(simpan['Margin_%'], num(def.margin, 15)),
      faktor: pilih(simpan['Faktor_VA'], num(def.faktor, 1.6)), faktorKeb: pilih(simpan['Faktor_Kebutuhan'], num(def.faktorKeb, 1)),
      ambang: num(def.ambang, 5500), rugiDriver: num(def.rugiDriver, 0), jam: pilih(simpan['Jam_Nyala_jam'], num(def.jam, 12)), hari: num(def.hari, 30),
      tarif: !kosong(pr['Tarif_per_kWh']) ? num(pr['Tarif_per_kWh']) : num(def.tarif, 0),
      batas: { lampu: num(pr['Maks_Lampu_per_Meter']), w: num(pr['Maks_W_per_Meter']), va: num(pr['Maks_VA_per_Meter']) }
    };
  }
  /** Gabungkan baris otomatis survei dengan penyesuaian tersimpan (centang, jenis Spare, baris tambahan) */
  function barisPanel(auto, simpan) {
    var j = {}; try { j = JSON.parse((simpan && simpan['Baris_JSON']) || '{}') || {}; } catch (e) { j = {}; }
    var non = {}, spare = {}; (j.nonaktif || []).forEach(function (k) { non[k] = 1; }); (j.spare || []).forEach(function (k) { spare[k] = 1; });
    var rows = (auto || []).map(function (r) { var o = {}; for (var k in r) o[k] = r[k]; o.ikut = !non[r.kunci]; if (spare[r.kunci]) o.jenis = 'Spare'; return o; });
    (j.tambahan || []).forEach(function (r, i) { rows.push({ kunci: 'manual-' + i, nama: r.nama || ('Baris ' + (i + 1)), titik: num(r.titik), lpt: num(r.lpt, 1) || 1, w: num(r.w), cos: num(r.cos), mode: '', jenis: r.jenis === 'Spare' ? 'Spare' : 'Aktif', ikut: r.ikut !== false, otomatis: false }); });
    return rows;
  }

  return { jarak: jarak, efektif: efektif, kabel: kabel, lampu: lampu, proyek: proyek, cekKoordinat: cekKoordinat, num: num, r1: r1, aktif: aktif, urutNo: urutNo,
    radius3: radius3, tikungan: tikungan, Q0: Q0, acuan: acuan, rentangTinggi: rentangTinggi, simLumen: simLumen, nilaiIes: nilaiIes,
    jamEfektif: jamEfektif, barisEnergi: barisEnergi, dayaPln: dayaPln, parEnergi: parEnergi, barisPanel: barisPanel };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Hitung;
