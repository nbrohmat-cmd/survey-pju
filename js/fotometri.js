/* fotometri.js — Pembaca file IES (LM-63) / LDT (EULUMDAT) dan hitung grid iluminansi jalan di browser.
 * Fotometri tipe C: C = 0° searah jalan, C = 90° menghadap ke badan jalan. Iluminansi horizontal E = I(γ,C)·cos³γ / h².
 * Batasan (dicantumkan di laporan): jalan rata & kering, tanpa halangan; Lavg dari tabel r (bila diunggah di Pengaturan), selain itu diperkirakan Q0 × E. */
'use strict';
var Fotometri = (function () {
  function angka(teks) { return String(teks).replace(/,/g, ' ').trim().split(/\s+/).filter(String).map(Number); }

  /* ---------- IES LM-63 */
  function bacaIes(isi) {
    var baris = String(isi).replace(/\r/g, '').split('\n'), i = 0, kata = {};
    while (i < baris.length && !/^\s*TILT\s*=/i.test(baris[i])) {
      var m = /^\s*\[([^\]]+)\]\s*(.*)$/.exec(baris[i]);
      if (m) { var kk = m[1].trim().toUpperCase(); kata[kk] = kata[kk] ? kata[kk] + ' ' + m[2].trim() : m[2].trim(); }
      i++;
    }
    if (i >= baris.length) throw new Error('Baris TILT= tidak ditemukan. File bukan IES LM-63.');
    var tilt = baris[i].split('=')[1].trim().toUpperCase(); i++;
    if (tilt === 'INCLUDE') i += 4; // geometri lampu, jumlah sudut, sudut, faktor (lewati)
    var n = angka(baris.slice(i).join(' ')), p = 0;
    var nLampu = n[p++], lmLampu = n[p++], pengali = n[p++], nV = n[p++], nH = n[p++]; p++; p++; p += 3; // tipe, satuan, dimensi
    var faktorBallast = n[p++]; p++; var watt = n[p++];
    if (!(nV > 0 && nH > 0) || n.length < p + nV + nH + nV * nH) throw new Error('Data sudut/kandela IES tidak lengkap.');
    var V = n.slice(p, p + nV); p += nV;
    var H = n.slice(p, p + nH); p += nH;
    var cd = []; for (var h = 0; h < nH; h++) { cd.push(n.slice(p, p + nV).map(function (x) { return x * pengali * (faktorBallast || 1); })); p += nV; }
    var f = { format: 'IES', V: V, H: H, cd: cd, lumen: null, watt: watt || null, kata: kata, absolut: !(lmLampu > 0) };
    f.lumenHitung = fluksTotal(f);
    // Fotometri absolut (LED, lumen lampu = -1): fluks luminer = integral intensitas ke seluruh arah
    f.lumen = lmLampu > 0 ? lmLampu * nLampu : f.lumenHitung;
    return f;
  }
  /* ---------- EULUMDAT (.ldt) */
  function bacaLdt(isi) {
    var b = String(isi).replace(/\r/g, '').split('\n').map(function (s) { return s.trim(); });
    var Mc = +b[3], Dc = +b[4], Ng = +b[5], Dg = +b[6], Isym = +b[2];
    var nSet = +b[25] || 1, lumen = +b[28] || 0, konv = +b[23] || 1;
    var p = 26 + nSet * 6; // 6 baris per set lampu
    p += 10; // DR (faktor langsung) 10 nilai
    var C = b.slice(p, p + Mc).map(Number); p += Mc;
    var G = b.slice(p, p + Ng).map(Number); p += Ng;
    var mc1 = 1, mc2 = Mc; // jumlah bidang C yang disimpan sesuai simetri
    if (Isym === 1) { mc1 = 1; mc2 = 1; } else if (Isym === 2) { mc1 = 1; mc2 = Mc / 2 + 1; } else if (Isym === 3) { mc1 = 3 * Mc / 4 + 1; mc2 = mc1 + Mc / 2; } else if (Isym === 4) { mc1 = 1; mc2 = Mc / 4 + 1; }
    var nC = Math.round(mc2 - mc1 + 1), cd = [], Hs = [];
    for (var k = 0; k < nC; k++) { cd.push(b.slice(p, p + Ng).map(function (x) { return Number(x) * konv * (lumen > 0 ? lumen / 1000 : 1); })); p += Ng; var ca = C[(mc1 - 1 + k) % Mc]; Hs.push(Isym === 3 && ca >= 180 ? ca - 360 : ca); }
    if (!G.length || !cd.length || cd[0].some(isNaN)) throw new Error('Data LDT tidak lengkap.');
    var hasil = { format: 'LDT', V: G, H: Hs, cd: cd, lumen: lumen || null, watt: +b[30] || null, sym: Isym, kata: { MANUFAC: b[1] || '', LUMINAIRE: b[8] || '', LUMCAT: b[9] || '' }, absolut: !(lumen > 0) };
    hasil.lumenHitung = fluksTotal(hasil); if (!hasil.lumen) hasil.lumen = hasil.lumenHitung;
    return hasil;
  }
  function baca(isi, nama) { var f = /\.ldt$/i.test(nama || '') || !/TILT\s*=/i.test(String(isi)) ? bacaLdt(isi) : bacaIes(isi); f.rot = orientasi(f); return f; }
  /**
   * Orientasi bidang C. Mesin ini memakai C0 = searah jalan, C90 = ke badan jalan. Sebagian pabrikan menyimpan file 360°
   * dengan C0 menghadap jalan. Bidang simetri luminer jalan = bidang tegak lurus jalan; sisi jalan = sisi berfluks terbesar.
   * Hasil: sudut (°) yang ditambahkan ke C mesin agar menjadi C file.
   */
  function orientasi(f) {
    var H = f.H; if (H.length < 5 || H[H.length - 1] - H[0] < 359) return 0;
    var I = function (g, c) { return intensitas(f, g, c); }, eA = 0, eB = 0, wedge = function (c0) { var t = 0; for (var g = 30; g <= 80; g += 5) for (var d = -30; d <= 30; d += 15) t += I(g, c0 + d) * Math.sin(g * Math.PI / 180); return t; };
    for (var g = 30; g <= 80; g += 10) for (var c = 15; c < 180; c += 15) { eA += Math.abs(I(g, c) - I(g, 360 - c)); eB += Math.abs(I(g, c) - I(g, 180 - c)); }
    if (eA < eB) return wedge(0) >= wedge(180) ? -90 : 90;   // simetri terhadap bidang C0–C180: sisi jalan di C0 atau C180
    return wedge(90) >= wedge(270) ? 0 : 180;
  }

  /* interpolasi linier pada larik terurut */
  function cari(arr, x) {
    if (x <= arr[0]) return [0, 0, 0]; var n = arr.length; if (x >= arr[n - 1]) return [n - 1, n - 1, 0];
    var lo = 0, hi = n - 1; while (hi - lo > 1) { var m = (lo + hi) >> 1; if (arr[m] <= x) lo = m; else hi = m; }
    return [lo, hi, (x - arr[lo]) / ((arr[hi] - arr[lo]) || 1)];
  }
  /** Intensitas (cd) pada sudut vertikal γ dan bidang C (derajat), memakai simetri sesuai rentang H di file */
  function intensitas(f, gamma, C) {
    var H = f.H, c = (((C + (f.rot || 0)) % 360) + 360) % 360, hMax = H[H.length - 1], hMin = H[0];
    if (H.length === 1) c = H[0];
    else if (hMin < 0) { c = c > 180 ? c - 360 : c; if (c > 90) c = 180 - c; if (c < -90) c = -180 - c; } // simetri LDT 3
    else if (hMax <= 90) { if (c > 180) c = 360 - c; if (c > 90) c = 180 - c; }     // simetri kuadran
    else if (hMax <= 180) { if (c > 180) c = 360 - c; }                              // simetri bidang C0-C180
    var a = cari(H, c), b = cari(f.V, gamma);
    var v = function (hi, vi) { return f.cd[hi][vi] || 0; };
    var i0 = v(a[0], b[0]) + (v(a[0], b[1]) - v(a[0], b[0])) * b[2];
    var i1 = v(a[1], b[0]) + (v(a[1], b[1]) - v(a[1], b[0])) * b[2];
    return i0 + (i1 - i0) * a[2];
  }

  /** Fluks total (lm) = ∫∫ I(γ,C)·sinγ dγ dC, integrasi titik tengah 1° × 2,5° memakai simetri file */
  function fluksTotal(f) {
    var vMin = f.V[0], vMax = f.V[f.V.length - 1], dg = 1, dc = 2.5, rad = Math.PI / 180, jml = 0;
    for (var g = vMin + dg / 2; g < vMax; g += dg) {
      var s = 0; for (var c = dc / 2; c < 360; c += dc) s += intensitas(f, g, c);
      jml += s * Math.sin(g * rad);
    }
    return Math.round(jml * dg * rad * dc * rad);
  }
  /** Ringkasan untuk mengisi otomatis form Katalog Lampu dari isi file */
  function info(f, nama) {
    var k = f.kata || {}, lum = String(k.LUMINAIRE || '').trim(), merek = '', tipe = '';
    if (lum.indexOf(',') > 0) { merek = lum.split(',')[0].trim(); tipe = lum.slice(lum.indexOf(',') + 1).trim(); }
    else { merek = String(k.MANUFAC || '').trim(); tipe = lum || String(k.LUMCAT || '').trim(); }
    if (!tipe) tipe = String(nama || '').replace(/\.(ies|ldt)$/i, '').trim();
    var puncak = 0, pg = 0, pc = 0;
    f.cd.forEach(function (row, hi) { row.forEach(function (v, vi) { if (v > puncak) { puncak = v; pg = f.V[vi]; pc = f.H[hi]; } }); });
    var lm = f.lumen ? Math.round(f.lumen) : null;
    return { merek: merek, tipe: tipe, watt: f.watt || null, lumen: lm, efikasi: lm && f.watt ? Math.round(lm / f.watt * 10) / 10 : null,
      puncak: Math.round(puncak), puncakGamma: pg, puncakC: pc, rot: f.rot || 0, absolut: !!f.absolut, format: f.format, nV: f.V.length, nH: f.H.length, kategori: String(k.LUMCAT || '').trim() };
  }
  /** Kurva polar (SVG) bidang C0–C180 dan C90–C270, untuk pratinjau di Katalog */
  function kurvaPolar(f, ukuran) {
    var u = ukuran || 220, r = u / 2 - 14, cx = u / 2, cy = 12, maks = 0, rad = Math.PI / 180;
    f.cd.forEach(function (row) { row.forEach(function (v) { if (v > maks) maks = v; }); });
    if (!maks) return '';
    var jalur = function (cA, cB) {
      var t = [];
      for (var g = 0; g <= 180; g += 2) { var i = intensitas(f, g, cA) / maks * r; t.push([cx - Math.sin(g * rad) * i, cy + Math.cos(g * rad) * i]); }
      for (var g2 = 180; g2 >= 0; g2 -= 2) { var j = intensitas(f, g2, cB) / maks * r; t.push([cx + Math.sin(g2 * rad) * j, cy + Math.cos(g2 * rad) * j]); }
      return t.map(function (q, n) { return (n ? 'L' : 'M') + q[0].toFixed(1) + ' ' + q[1].toFixed(1); }).join('') + 'Z';
    };
    var cincin = ''; for (var k = 1; k <= 4; k++) cincin += '<path d="M' + (cx - r * k / 4) + ' ' + cy + 'A' + (r * k / 4) + ' ' + (r * k / 4) + ' 0 0 0 ' + (cx + r * k / 4) + ' ' + cy + '" fill="none" stroke="currentColor" stroke-opacity=".15"/>';
    return '<svg viewBox="0 0 ' + u + ' ' + (r + 26) + '" width="100%" role="img" aria-label="Kurva intensitas cahaya">' + cincin +
      '<line x1="' + cx + '" y1="' + cy + '" x2="' + cx + '" y2="' + (cy + r) + '" stroke="currentColor" stroke-opacity=".2"/>' +
      '<path d="' + jalur(180, 0) + '" fill="rgba(46,125,50,.18)" stroke="#2E7D32" stroke-width="1.6"/>' +
      '<path d="' + jalur(270, 90) + '" fill="none" stroke="#E65100" stroke-width="1.4" stroke-dasharray="4 3"/>' +
      '<text x="4" y="' + (r + 22) + '" font-size="10" fill="#2E7D32">C0–C180</text><text x="' + (u - 4) + '" y="' + (r + 22) + '" font-size="10" text-anchor="end" fill="#E65100">C90–C270</text></svg>';
  }

  /** Posisi lampu (x sepanjang jalan, y melintang dari tepi kiri, arah ke jalan +1/-1) */
  function posisiLampu(g, kA, kB) {
    var S = g.jarak, W = g.lebar, o = g.overhang || 0, out = [], k;
    var kiri = function (x) { out.push({ x: x, y: o, arah: 1 }); }, kanan = function (x) { out.push({ x: x, y: W - o, arah: -1 }); };
    for (k = kA == null ? -4 : kA; k <= (kB == null ? 5 : kB); k++) {
      var x = k * S;
      if (g.konf === 'kanan') kanan(x);
      else if (g.konf === 'berhadapan') { kiri(x); kanan(x); }
      else if (g.konf === 'berselang') { if (k % 2 === 0) kiri(x); else kanan(x); }
      else if (g.konf === 'median') { out.push({ x: x, y: W / 2, arah: 1 }); if (g.lpt === 2) out.push({ x: x, y: W / 2, arah: -1 }); }
      else kiri(x);
    }
    return out;
  }

  /**
   * Threshold Increment (TI, %) EN 13201-3: pengamat 1,5 m di tengah tiap lajur, mulai 2,75·(H−1,5) m sebelum bidang hitung,
   * melihat 1° ke bawah; luminer dalam 500 m di depan dan di bawah sudut layar 20° dihitung. Lv = 9,86·Σ Ev/θ², TI = 65·Lv/Lavg^0,8
   * (Lv dan Lavg keadaan awal, tanpa MF). Lavg dari Q0 × E (perkiraan) karena tabel r pabrikan tidak tersedia.
   */
  function silau(f, g, lavgAwal) {
    if (!(lavgAwal > 0)) return null;
    var S = g.jarak, W = g.lebar, h = g.tinggi, rad = Math.PI / 180, tilt = (g.tilt || 0) * rad, cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    var bentang = g.konf === 'berselang' ? 2 * S : S, lajur = g.lajur || Math.max(1, Math.round(W / 3.5)), mundur = 2.75 * Math.max(0, h - 1.5);
    var lampu = posisiLampu(g, -2, Math.ceil((500 + mundur + bentang) / S) + 1), faktor = (g.skala || 1) * (g.lpt === 2 && g.konf !== 'median' ? 2 : 1);
    var lihat = [Math.cos(rad), 0, -Math.sin(rad)], maks = 0, langkah = Math.max(4, Math.ceil(bentang / 5));
    for (var j = 0; j < lajur; j++) {
      var ey = (j + 0.5) * W / lajur;
      for (var s = 0; s < langkah; s++) {
        var ex = -mundur + s * bentang / langkah, lv = 0;
        lampu.forEach(function (L) {
          var dx = L.x - ex, dy = L.y - ey, dz = h - 1.5;
          if (dx <= 0 || dx > 500) return;
          var d = Math.sqrt(dx * dx + dy * dy + dz * dz), cosTh = (dx * lihat[0] + dz * lihat[2]) / d, th = Math.acos(Math.min(1, cosTh)) / rad;
          if (Math.atan2(dz, Math.sqrt(dx * dx + dy * dy)) / rad >= 20 || th < 1.5 || th > 60) return;
          var ax = -dx, ay = -dy * L.arah, az = -dz;                     // arah lampu → mata, kerangka lampu
          var y2 = ay * cosT + az * sinT, z2 = -ay * sinT + az * cosT;
          var gamma = Math.acos(Math.max(-1, Math.min(1, -z2 / d))) / rad, C = Math.atan2(y2, ax) / rad;
          if (gamma > f.V[f.V.length - 1]) return;
          lv += 9.86 * (intensitas(f, gamma, C) * faktor * cosTh / (d * d)) / (th * th);
        });
        if (lv > maks) maks = lv;
      }
    }
    return Math.round(65 * maks / Math.pow(lavgAwal, 0.8) * 10) / 10;
  }


  /* ===== Luminansi jalan dengan tabel r (CIE R1–R4 atau tabel pabrikan/ukur) — metode EN 13201-3 ===== */
  var BETA_STD = [0, 2, 5, 10, 15, 20, 25, 30, 35, 40, 45, 60, 75, 90, 105, 120, 135, 150, 165, 180];
  var TAN_STD = [0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12];
  function naik(a) { for (var i = 1; i < a.length; i++) if (!(a[i] > a[i - 1])) return false; return true; }
  /**
   * Baca tabel r dari teks (CSV/TXT/salinan Excel). Bentuk yang dikenali:
   * 1) baris judul berisi sudut β (0 … 180), lalu tiap baris: tanγ diikuti nilai r;
   * 2) tanpa judul: tiap baris tanγ + 20 nilai (β standar CIE) atau 20 nilai saja (tanγ standar 0 … 12).
   * Nilai boleh r×10⁴ (seperti tabel CIE) atau r asli; sel kosong di ujung baris dianggap 0. Boleh terbalik (baris = β).
   */
  function bacaTabelR(teks) {
    var baris = [];
    String(teks || '').replace(/\r/g, '').split('\n').forEach(function (ln) {
      ln = ln.trim(); if (!ln) return;
      var tok = /[;\t]/.test(ln) ? ln.split(/[;\t]/).map(function (x) { return x.trim().replace(',', '.'); }) : ln.split(/[\s,]+/);
      var ang = [], lain = 0;
      tok.forEach(function (x, i) { if (x === '') { if (i > 0) ang.push(null); return; } var v = Number(x); if (isFinite(v)) ang.push(v); else if (i === 0 || ang.length === 0) lain++; else ang.push(NaN); });
      while (ang.length && ang[ang.length - 1] === null) ang.pop();
      if (ang.length >= 2 && !ang.some(function (v) { return v !== null && isNaN(v); })) baris.push({ v: ang, judul: lain > 0 });
    });
    if (baris.length < 5) throw new Error('Tabel r minimal 5 baris angka.');
    var beta = null, tan = [], r = [], i0 = 0;
    var b0 = baris[0].v.filter(function (v) { return v !== null; });
    if (b0[0] === 0 && naik(b0) && b0.length >= 5 && b0[b0.length - 1] >= 60 && b0[b0.length - 1] <= 180) { beta = b0; i0 = 1; }
    var sisa = baris.slice(i0).map(function (b) { return b.v.map(function (v) { return v === null ? 0 : v; }); });
    if (beta) {
      sisa.forEach(function (v) { if (v.length >= 2) { tan.push(v[0]); r.push(v.slice(1)); } });
      // terbalik (kolom pertama = β, judul = tanγ)?
      if (beta[beta.length - 1] <= 12.5 && tan[tan.length - 1] >= 60) {
        var bT = tan, tT = beta, rT = tT.map(function (_, j) { return bT.map(function (_, i) { return r[i][j] || 0; }); });
        beta = bT; tan = tT; r = rT;
      }
    } else {
      var n = sisa[0].length;
      if (n === BETA_STD.length + 1) { beta = BETA_STD; sisa.forEach(function (v) { tan.push(v[0]); r.push(v.slice(1)); }); }
      else if (n <= BETA_STD.length && sisa.length <= TAN_STD.length) { beta = BETA_STD; sisa.forEach(function (v, i) { tan.push(TAN_STD[i]); r.push(v); }); }
      else throw new Error('Baris judul sudut β (0 … 180) tidak ditemukan.');
    }
    if (tan[0] !== 0 || !naik(tan)) throw new Error('Kolom tan γ harus mulai 0 dan terus naik.');
    if (!naik(beta)) throw new Error('Sudut β harus terus naik.');
    r = r.map(function (row) { var o = []; for (var j = 0; j < beta.length; j++) { var x = Number(row[j]) || 0; if (x < 0) throw new Error('Nilai r tidak boleh negatif.'); o.push(x); } return o; });
    var mx = 0; r.forEach(function (row) { row.forEach(function (x) { if (x > mx) mx = x; }); });
    if (!(mx > 0)) throw new Error('Semua nilai r nol.');
    var skala = mx > 2 ? 1e-4 : 1;
    var t = { beta: beta, tan: tan, r: r.map(function (row) { return row.map(function (x) { return x * skala; }); }), skala: skala === 1 ? 'r' : 'r×10⁴' };
    t.q0 = q0Tabel(t);
    return t;
  }
  function rTabel(t, tg, b) {
    var T = t.tan, B = t.beta; if (tg > T[T.length - 1]) return 0;
    b = Math.max(0, Math.min(180, b));
    var i = 0; while (i < T.length - 2 && tg > T[i + 1]) i++;
    var j = 0; while (j < B.length - 2 && b > B[j + 1]) j++;
    var u = (tg - T[i]) / (T[i + 1] - T[i]), w = (b - B[j]) / (B[j + 1] - B[j]);
    u = Math.max(0, Math.min(1, u)); w = Math.max(0, Math.min(1, w));
    var R = t.r;
    return (R[i][j] * (1 - w) + R[i][j + 1] * w) * (1 - u) + (R[i + 1][j] * (1 - w) + R[i + 1][j + 1] * w) * u;
  }
  /** Q0 (koefisien luminansi rata-rata) dari tabel: rata-rata q = r/cos³γ atas sudut ruang tanγ ≤ tanγ maks */
  function q0Tabel(t) {
    var gM = Math.atan(t.tan[t.tan.length - 1]), n = 0, d = 0, dg = gM / 200;
    for (var k = 0; k < 200; k++) {
      var g = (k + 0.5) * dg, c = Math.cos(g), sn = Math.sin(g), tg = Math.tan(g);
      for (var b = 0.5; b < 180; b += 1) { n += rTabel(t, tg, b) / (c * c * c) * sn; d += sn; }
    }
    return Math.round(n / d * 10000) / 10000;
  }
  /**
   * Grid luminansi (cd/m²) untuk satu pengamat: mata 1,5 m, 60 m sebelum baris hitung pertama, di tengah lajur ke-`lajurIdx`.
   * L = Σ I(C,γ) · r(β, tanγ) / H² × MF. Luminer sampai tanγ = batas tabel ikut dihitung.
   */
  function gridLuminansi(f, g, t, lajurIdx, nx, ny) {
    var S = g.jarak, W = g.lebar, h = g.tinggi, mf = g.mf || 0.8, skala = g.skala || 1, tilt = (g.tilt || 0) * Math.PI / 180;
    var bentang = g.konf === 'berselang' ? 2 * S : S, lajur = g.lajur || Math.max(1, Math.round(W / 3.5));
    var dx = bentang / nx, dy = W / ny, jauh = h * t.tan[t.tan.length - 1];
    var lampu = posisiLampu(g, Math.floor(-jauh / S) - 1, Math.ceil((bentang + jauh) / S) + 1);
    var cosT = Math.cos(tilt), sinT = Math.sin(tilt), fak = mf * skala * (g.lpt === 2 && g.konf !== 'median' ? 2 : 1);
    var ox = -60, oy = (lajurIdx + 0.5) * W / lajur, E = [];
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var px = (i + 0.5) * dx, py = (j + 0.5) * dy, l = 0, vx = ox - px, vy = oy - py, vn = Math.sqrt(vx * vx + vy * vy);
      lampu.forEach(function (L) {
        var hx = L.x - px, hy = L.y - py, dh = Math.sqrt(hx * hx + hy * hy), tg = dh / h;
        if (tg > t.tan[t.tan.length - 1]) return;
        var ax = px - L.x, ay = (py - L.y) * L.arah, az = -h;
        var y2 = ay * cosT + az * sinT, z2 = -ay * sinT + az * cosT, d = Math.sqrt(dh * dh + h * h);
        var gamma = Math.acos(Math.min(1, -z2 / d)) * 180 / Math.PI, C = Math.atan2(y2, ax) * 180 / Math.PI;
        if (gamma >= 90 && f.V[f.V.length - 1] <= 90) return;
        var b = dh < 1e-6 ? 0 : Math.acos(Math.max(-1, Math.min(1, (vx * hx + vy * hy) / (vn * dh)))) * 180 / Math.PI;
        l += intensitas(f, gamma, C) * rTabel(t, tg, b) / (h * h);
      });
      E.push(l * fak);
    }
    return { nx: nx, ny: ny, dx: dx, dy: dy, E: E };
  }
  /** Luminansi semua pengamat (satu per lajur): Lavg, Uo, Ul per lajur + nilai terburuk (sesuai EN 13201-3) */
  function luminansi(f, g, t, nx) {
    var W = g.lebar, lajur = g.lajur || Math.max(1, Math.round(W / 3.5)), ny = 3 * lajur, r3 = function (v) { return Math.round(v * 1000) / 1000; }, r2 = function (v) { return Math.round(v * 100) / 100; };
    var per = [];
    for (var k = 0; k < lajur; k++) {
      var G = gridLuminansi(f, g, t, k, nx, ny), s = 0, mn = Infinity, mx = 0;
      G.E.forEach(function (v) { s += v; if (v < mn) mn = v; if (v > mx) mx = v; });
      var avg = s / G.E.length, jt = 3 * k + 1, tMn = Infinity, tMx = 0;
      for (var i = 0; i < nx; i++) { var v = G.E[jt * nx + i]; if (v < tMn) tMn = v; if (v > tMx) tMx = v; }
      per.push({ lajur: k + 1, lavg: r3(avg), lmin: r3(mn), lmax: r3(mx), uo: avg > 0 ? r2(mn / avg) : 0, ul: tMx > 0 ? r2(tMn / tMx) : 0, grid: G });
    }
    var buruk = per.reduce(function (a, b) { return b.lavg < a.lavg ? b : a; }, per[0]);
    return { per: per, lavg: buruk.lavg, lmin: buruk.lmin, lmax: buruk.lmax, lajurBuruk: buruk.lajur,
      uo: Math.min.apply(null, per.map(function (p) { return p.uo; })), ul: Math.min.apply(null, per.map(function (p) { return p.ul; })), q0: t.q0 };
  }

  /**
   * Hitung grid iluminansi.
   * g: { jarak, lebar, lajur, tinggi, overhang, tilt, konf, lpt, mf, skala (fluks katalog / fluks file, opsional), maksGrid, q0 }
   * Hasil: { eavg, emin, emax, rasio, lavg, lmin, lmax, profil[], grid:{nx,ny,dx,dy,E[]}, titik }
   */
  function hitung(f, g) {
    var S = g.jarak, W = g.lebar, h = g.tinggi, mf = g.mf || 0.8, skala = g.skala || 1, tilt = (g.tilt || 0) * Math.PI / 180;
    if (!(S > 0 && W > 0 && h > 0)) throw new Error('Jarak, lebar jalan, dan tinggi pasang wajib diisi.');
    var bentang = g.konf === 'berselang' ? 2 * S : S;
    // EN 13201-3: jarak titik memanjang ≤ 3 m (min. 10), 3 titik per lajur melintang
    var nx = g.nx || Math.max(10, Math.ceil(bentang / 3)), ny = g.ny || Math.max(3, 3 * (g.lajur || Math.max(1, Math.round(W / 3.5))));
    var maks = g.maksGrid || 3000;
    while (nx * ny > maks && nx > 10) nx--;
    while (nx * ny > maks && ny > 3) ny--;
    var dx = bentang / nx, dy = W / ny, lampu = posisiLampu(g), E = [];
    var cosT = Math.cos(tilt), sinT = Math.sin(tilt);
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var px = (i + 0.5) * dx, py = (j + 0.5) * dy, e = 0;
      lampu.forEach(function (L) {
        var ax = px - L.x, ay = (py - L.y) * L.arah, az = -h;       // ay > 0 = ke arah jalan
        var y2 = ay * cosT + az * sinT, z2 = -ay * sinT + az * cosT;  // koordinat dalam kerangka lampu yang dimiringkan
        var d2 = ax * ax + ay * ay + h * h, d = Math.sqrt(d2);
        var gamma = Math.acos(Math.min(1, -z2 / d)) * 180 / Math.PI, C = Math.atan2(y2, ax) * 180 / Math.PI;
        if (gamma >= 90 && f.V[f.V.length - 1] <= 90) return;
        e += intensitas(f, gamma, C) * (h / d) / d2;
      });
      E.push(e * mf * skala * (g.lpt === 2 && g.konf !== 'median' ? 2 : 1));
    }
    var jml = 0, mn = Infinity, mx = 0; E.forEach(function (v) { jml += v; if (v < mn) mn = v; if (v > mx) mx = v; });
    var eavg = jml / E.length, q0 = g.q0 || 0;
    var profil = [], pMin = [], pMaks = []; for (var ii = 0; ii < nx; ii++) { var s = 0, a = Infinity, z = 0; for (var jj = 0; jj < ny; jj++) { var e2 = E[jj * nx + ii]; s += e2; if (e2 < a) a = e2; if (e2 > z) z = e2; } profil.push(s / ny); pMin.push(a); pMaks.push(z); }
    var r2 = function (v) { return Math.round(v * 100) / 100; };
    var lum = g.tabelR ? luminansi(f, g, g.tabelR, nx) : null;
    var ti = lum ? silau(f, g, lum.lavg / mf) : q0 ? silau(f, g, q0 * eavg / mf) : null;
    return {
      lum: lum ? { metode: 'tabel', kelas: g.kelasR || '', q0: lum.q0, uo: lum.uo, ul: lum.ul, lajurBuruk: lum.lajurBuruk, per: lum.per.map(function (p) { return { lajur: p.lajur, lavg: p.lavg, lmin: p.lmin, lmax: p.lmax, uo: p.uo, ul: p.ul }; }) } : null,
      ti: ti, uo: eavg > 0 ? r2(mn / eavg) : null, minMaks: mx > 0 ? r2(mn / mx) : null,
      eavg: r2(eavg), emin: r2(mn), emax: r2(mx), rasio: mn > 0 ? r2(eavg / mn) : 999,
      lavg: lum ? lum.lavg : q0 ? Math.round(q0 * eavg * 1000) / 1000 : null, lmin: lum ? lum.lmin : q0 ? Math.round(q0 * mn * 1000) / 1000 : null, lmax: lum ? lum.lmax : q0 ? Math.round(q0 * mx * 1000) / 1000 : null,
      profil: profil.map(r2), profilMin: pMin.map(r2), profilMaks: pMaks.map(r2), grid: { nx: nx, ny: ny, dx: dx, dy: dy, E: E }, titik: nx * ny, bentang: bentang
    };
  }

  /** Langkah garis kontur yang rapi (1, 2, 2,5, 5 × 10^n) agar ±4–7 garis antara Emin dan Emax */
  function langkahKontur(mn, mx) {
    var r = (mx - mn) / 5; if (!(r > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log(r) / Math.LN10)), c = [1, 2, 2.5, 5, 10];
    for (var i = 0; i < c.length; i++) if (c[i] * p >= r) return c[i] * p;
    return 10 * p;
  }
  /**
   * Peta isolux SVG (mirip laporan CalcuLuX/DIALux): warna sel grid, garis kontur berlabel (marching squares),
   * titik Emin/Emax, posisi tiang, sumbu meter. Tidak butuh DOM sehingga bisa dipakai di halaman & laporan.
   * g: { lebar, tinggi?, konf, overhang, jarak, lpt } (sama dengan input hitung)
   */
  function svgIsolux(hasil, g, o, f) {
    o = o || {};
    var std = hasil.grid, halus = hasil;
    if (f) { // grid gambar lebih rapat (±0,5 m × 0,25 m) agar garis kontur halus sampai tepi; angka tetap dari grid standar
      var gh = {}; Object.keys(g).forEach(function (k) { gh[k] = g[k]; });
      gh.nx = Math.min(160, Math.ceil(hasil.bentang / 0.5)); gh.ny = Math.min(48, Math.max(8, Math.ceil(g.lebar / 0.25))); gh.maksGrid = gh.nx * gh.ny; gh.q0 = 0; gh.tabelR = null;
      halus = hitung(f, gh);
    }
    var G = halus.grid, nx = G.nx, ny = G.ny, E = G.E, L = hasil.bentang, W = g.lebar;
    var lebar = o.lebar || 640, kiri = 34, atas = 14, bawah = 30, kanan = 12, sk = (lebar - kiri - kanan) / L;
    var tinggiJ = Math.max(70, W * sk), tinggiSvg = tinggiJ + atas + bawah, kSk = tinggiJ / W;
    var X = function (m) { return kiri + m * sk; }, Y = function (m) { return atas + tinggiJ - m * kSk; };   // y = 0 tepi kiri jalan (bawah gambar)
    var mn = Infinity, mx = 0, iMn = 0, iMx = 0, sMn = Infinity, sMx = 0;
    E.forEach(function (v) { if (v < mn) mn = v; if (v > mx) mx = v; });
    std.E.forEach(function (v, i) { if (v < sMn) { sMn = v; iMn = i; } if (v > sMx) { sMx = v; iMx = i; } });
    var alfa = o.pucat ? 0.3 : 0.55, warna = function (t) { t = Math.max(0, Math.min(1, t)); var st = [[37, 99, 235], [22, 163, 74], [234, 179, 8], [220, 38, 38]], k = t * 3, a = Math.min(2, Math.floor(k)), fr = k - a; return 'rgb(' + st[a].map(function (c, i) { return Math.round(255 + (c + (st[a + 1][i] - c) * fr - 255) * alfa); }).join(',') + ')'; };
    var sel = '';
    for (var j = 0; j < ny; j++) for (var i = 0; i < nx; i++) {
      var v = E[j * nx + i];
      sel += '<rect x="' + X(i * G.dx).toFixed(1) + '" y="' + Y((j + 1) * G.dy).toFixed(1) + '" width="' + (G.dx * sk + 0.6).toFixed(1) + '" height="' + (G.dy * kSk + 0.6).toFixed(1) + '" fill="' + warna(mx > mn ? (v - mn) / (mx - mn) : 0) + '"/>';
    }
    // marching squares di antara titik tengah sel
    var px = function (i) { return (i + 0.5) * G.dx; }, py = function (j) { return (j + 0.5) * G.dy; }, langkah = o.langkah || langkahKontur(mn, mx), garis = '', label = '';
    var mulai = Math.ceil(mn / langkah) * langkah;
    for (var lv = mulai; lv < mx; lv += langkah) {
      if (lv <= mn) continue;
      var seg = [];
      for (var jj = 0; jj < ny - 1; jj++) for (var ii = 0; ii < nx - 1; ii++) {
        var a = E[jj * nx + ii], b = E[jj * nx + ii + 1], c = E[(jj + 1) * nx + ii + 1], d = E[(jj + 1) * nx + ii];
        var pts = [], tep = function (v1, v2, x1, y1, x2, y2) { if ((v1 < lv) !== (v2 < lv)) { var t = (lv - v1) / (v2 - v1); pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]); } };
        tep(a, b, px(ii), py(jj), px(ii + 1), py(jj)); tep(b, c, px(ii + 1), py(jj), px(ii + 1), py(jj + 1));
        tep(c, d, px(ii + 1), py(jj + 1), px(ii), py(jj + 1)); tep(d, a, px(ii), py(jj + 1), px(ii), py(jj));
        if (pts.length >= 2) seg.push([pts[0], pts[1]]); if (pts.length === 4) seg.push([pts[2], pts[3]]);
      }
      if (!seg.length) continue;
      garis += '<path d="' + seg.map(function (s) { return 'M' + X(s[0][0]).toFixed(1) + ' ' + Y(s[0][1]).toFixed(1) + 'L' + X(s[1][0]).toFixed(1) + ' ' + Y(s[1][1]).toFixed(1); }).join('') + '" stroke="#111" stroke-width="1" fill="none"/>';
      var tgh = seg.reduce(function (b2, s2) { var d2 = Math.abs((s2[0][1] + s2[1][1]) / 2 - W * (0.35 + 0.3 * ((lv / langkah) % 2))); return d2 < b2.d ? { d: d2, s: s2 } : b2; }, { d: Infinity }).s, lx = X((tgh[0][0] + tgh[1][0]) / 2), ly = Y((tgh[0][1] + tgh[1][1]) / 2), teks = String(Math.round(lv * 10) / 10).replace('.', ',');
      label += '<rect x="' + (lx - 3.5 * teks.length - 3) + '" y="' + (ly - 7) + '" width="' + (7 * teks.length + 6) + '" height="13" rx="3" fill="#fff" fill-opacity=".85"/><text x="' + lx + '" y="' + (ly + 3.5) + '" font-size="10" text-anchor="middle" fill="#111">' + teks + '</text>';
    }
    // tiang dalam bentang
    var tiang = '', S = g.jarak, ovh = g.overhang || 0;
    for (var k = 0; k * S <= L + 1e-6; k++) {
      var ys = [];
      if (g.konf === 'kanan') ys.push(W - ovh);
      else if (g.konf === 'berhadapan') ys.push(ovh, W - ovh);
      else if (g.konf === 'berselang') ys.push(k % 2 ? W - ovh : ovh);
      else if (g.konf === 'median') ys.push(W / 2);
      else ys.push(ovh);
      ys.forEach(function (y) { tiang += '<rect x="' + (X(k * S) - 4) + '" y="' + (Y(y) - 4) + '" width="8" height="8" fill="#DC2626" stroke="#fff" stroke-width="1.2"/>'; });
    }
    var titik = function (idx, warnaT, nama) {
      var i2 = idx % std.nx, j2 = Math.floor(idx / std.nx), x = X((i2 + 0.5) * std.dx), y = Y((j2 + 0.5) * std.dy), kanan2 = x > lebar * 0.75, atas2 = y < atas + 16;
      return '<circle cx="' + x + '" cy="' + y + '" r="4.5" fill="#fff" stroke="' + warnaT + '" stroke-width="2.2"/><text x="' + (kanan2 ? x - 7 : x + 7) + '" y="' + (atas2 ? y + 14 : y - 6) + '" font-size="10.5" font-weight="700" text-anchor="' + (kanan2 ? 'end' : 'start') + '" fill="' + warnaT + '" stroke="#fff" stroke-width="3" paint-order="stroke">' + nama + '</text>';
    };
    var sumbu = '', tik = L > 60 ? 10 : 5;
    for (var m = 0; m <= L + 1e-6; m += tik) sumbu += '<line x1="' + X(m) + '" y1="' + (atas + tinggiJ) + '" x2="' + X(m) + '" y2="' + (atas + tinggiJ + 4) + '" stroke="currentColor"/><text x="' + X(m) + '" y="' + (atas + tinggiJ + 15) + '" font-size="9.5" text-anchor="middle" fill="currentColor">' + m + '</text>';
    sumbu += '<text x="' + (lebar - kanan) + '" y="' + (atas + tinggiJ + 27) + '" font-size="9.5" text-anchor="end" fill="currentColor">X (m) searah jalan</text>';
    sumbu += '<text x="' + (kiri - 6) + '" y="' + (Y(0) + 3) + '" font-size="9.5" text-anchor="end" fill="currentColor">0</text><text x="' + (kiri - 6) + '" y="' + (Y(W) + 8) + '" font-size="9.5" text-anchor="end" fill="currentColor">' + String(W).replace('.', ',') + '</text>';
    return '<svg class="iso-svg" viewBox="0 0 ' + lebar + ' ' + tinggiSvg.toFixed(0) + '" width="100%" role="img" aria-label="Peta isolux dengan garis kontur">' +
      '<g shape-rendering="crispEdges">' + sel + '</g>' + garis +
      '<rect x="' + kiri + '" y="' + atas + '" width="' + (L * sk) + '" height="' + tinggiJ + '" fill="none" stroke="currentColor" stroke-width="1.2"/>' +
      label + tiang + titik(iMx, '#B91C1C', 'Maks ' + String(Math.round(sMx * 10) / 10).replace('.', ',')) + titik(iMn, '#1D4ED8', 'Min ' + String(Math.round(sMn * 10) / 10).replace('.', ',')) + sumbu + '</svg>';
  }
  /** Garis kontur (marching squares) dari grid E (nilai di titik tengah sel). Hasil: [{ lv, seg:[[[x,y],[x,y]],…] }] dalam meter */
  function kontur(G, levels) {
    var nx = G.nx, ny = G.ny, E = G.E, px = function (i) { return (i + 0.5) * G.dx; }, py = function (j) { return (j + 0.5) * G.dy; };
    return levels.map(function (lv) {
      var seg = [];
      for (var j = 0; j < ny - 1; j++) for (var i = 0; i < nx - 1; i++) {
        var a = E[j * nx + i], b = E[j * nx + i + 1], c = E[(j + 1) * nx + i + 1], d = E[(j + 1) * nx + i], pts = [];
        var tep = function (v1, v2, x1, y1, x2, y2) { if ((v1 < lv) !== (v2 < lv)) { var t = (lv - v1) / (v2 - v1); pts.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t]); } };
        tep(a, b, px(i), py(j), px(i + 1), py(j)); tep(b, c, px(i + 1), py(j), px(i + 1), py(j + 1));
        tep(c, d, px(i + 1), py(j + 1), px(i), py(j + 1)); tep(d, a, px(i), py(j + 1), px(i), py(j));
        if (pts.length >= 2) seg.push([pts[0], pts[1]]); if (pts.length === 4) seg.push([pts[2], pts[3]]);
      }
      return { lv: lv, seg: seg };
    }).filter(function (k) { return k.seg.length; });
  }
  /**
   * Iso kontur gaya laporan CalcuLuX Road: jalan tegak, garis kontur hitam berlabel tanpa warna, luminer merah,
   * sumbu X/Y bermeter dengan tik. Dipakai di laporan cetak.
   */
  function svgIsoTegak(hasil, g, f, o) {
    o = o || {};
    var L = hasil.bentang, W = g.lebar, halus = hasil;
    if (o.gridL) halus = { grid: o.gridL };
    else if (f) { var gh = {}; Object.keys(g).forEach(function (k) { gh[k] = g[k]; }); gh.nx = Math.min(160, Math.ceil(L / 0.5)); gh.ny = Math.min(48, Math.max(8, Math.ceil(W / 0.25))); gh.maksGrid = gh.nx * gh.ny; gh.q0 = 0; gh.tabelR = null; halus = hitung(f, gh); }
    var mn = Infinity, mx = 0; halus.grid.E.forEach(function (v) { if (v < mn) mn = v; if (v > mx) mx = v; });
    var langkah = o.langkah || langkahKontur(mn, mn + (mx - mn) * 5 / 9), lv = [];
    for (var v = Math.ceil(mn / langkah) * langkah; v < mx; v += langkah) if (v > mn) lv.push(Math.round(v * 100) / 100);
    var tinggiJ = o.tinggi || 460, sk = tinggiJ / (L + 8), tepi = Math.max(6, W), kiri = 42, atas = 12;
    var xMin = -tepi, xMax = W + tepi, lebarSvg = kiri + (xMax - xMin) * sk + 14, tinggiSvg = atas + (L + 8) * sk + 34;
    var X = function (m) { return kiri + (m - xMin) * sk; }, Y = function (m) { return atas + (L + 4 - m) * sk; };   // m: posisi sepanjang jalan, naik ke atas
    var garis = '', label = '', S = g.jarak;
    kontur(halus.grid, lv).forEach(function (k) {
      garis += '<path d="' + k.seg.map(function (s2) { return 'M' + X(s2[0][1]).toFixed(1) + ' ' + Y(s2[0][0]).toFixed(1) + 'L' + X(s2[1][1]).toFixed(1) + ' ' + Y(s2[1][0]).toFixed(1); }).join('') + '" stroke="#111" stroke-width=".9" fill="none"/>';
      var teks = String(k.lv).replace('.', ','), blok = {};   // satu label per potongan ±S/2 sepanjang jalan, di segmen paling dekat sumbu jalan
      k.seg.forEach(function (t) { var my = (t[0][0] + t[1][0]) / 2, mxx = (t[0][1] + t[1][1]) / 2, b = Math.floor(my / Math.max(5, S / 2)), d = Math.abs(mxx - W * (0.35 + 0.3 * ((k.lv / langkah) % 2))); if (!blok[b] || d < blok[b].d) blok[b] = { d: d, x: mxx, y: my }; });
      Object.keys(blok).forEach(function (b) { label += '<text x="' + X(blok[b].x).toFixed(1) + '" y="' + (Y(blok[b].y) + 3).toFixed(1) + '" font-size="9" text-anchor="middle" fill="#111" stroke="#fff" stroke-width="3" paint-order="stroke">' + teks + '</text>'; });
    });
    var lum = '', ovh = g.overhang || 0;
    for (var kk = 0; kk * S <= L + 1e-6; kk++) {
      var ys = g.konf === 'kanan' ? [W - ovh] : g.konf === 'berhadapan' ? [ovh, W - ovh] : g.konf === 'berselang' ? [kk % 2 ? W - ovh : ovh] : g.konf === 'median' ? [W / 2] : [ovh];
      ys.forEach(function (y) { var ar = y > W / 2 ? -1 : 1; lum += '<rect x="' + (X(y) - 3) + '" y="' + (Y(kk * S) - 3) + '" width="6" height="6" fill="#DC2626"/><path d="M' + X(y) + ' ' + Y(kk * S) + 'l' + (ar * 12) + ' 0" stroke="#DC2626" stroke-width="1.2"/>'; });
      lum += '<line x1="' + X(0) + '" y1="' + Y(kk * S) + '" x2="' + X(W) + '" y2="' + Y(kk * S) + '" stroke="#111" stroke-width=".8"/>';
    }
    var tik = '', yBawah = atas + (L + 8) * sk;
    for (var xm = Math.ceil(xMin); xm <= xMax; xm++) tik += '<line x1="' + X(xm) + '" y1="' + yBawah + '" x2="' + X(xm) + '" y2="' + (yBawah + (xm % 5 ? 3 : 6)) + '" stroke="#111" stroke-width=".6"/>' + (xm % 5 ? '' : '<text x="' + X(xm) + '" y="' + (yBawah + 16) + '" font-size="8.5" text-anchor="middle">' + xm + '</text>');
    for (var ym = -4; ym <= L + 4; ym++) tik += '<line x1="' + (kiri - (ym % 5 ? 3 : 6)) + '" y1="' + Y(ym) + '" x2="' + kiri + '" y2="' + Y(ym) + '" stroke="#111" stroke-width=".6"/>' + (ym % 5 ? '' : '<text x="' + (kiri - 9) + '" y="' + (Y(ym) + 3) + '" font-size="8.5" text-anchor="end">' + ym + '</text>');
    tik += '<text x="' + ((kiri + lebarSvg) / 2) + '" y="' + (yBawah + 29) + '" font-size="9.5" text-anchor="middle">X (m)</text><text x="10" y="' + (atas + (L + 8) * sk / 2) + '" font-size="9.5" transform="rotate(-90 10 ' + (atas + (L + 8) * sk / 2) + ')" text-anchor="middle">Y (m)</text>';
    return '<svg class="iso-tegak" viewBox="0 0 ' + lebarSvg.toFixed(0) + ' ' + tinggiSvg.toFixed(0) + '" width="' + lebarSvg.toFixed(0) + '" role="img" aria-label="Iso kontur ' + (o.gridL ? 'luminansi' : 'iluminansi') + '">' +
      '<rect x="' + kiri + '" y="' + atas + '" width="' + (lebarSvg - kiri - 14) + '" height="' + ((L + 8) * sk) + '" fill="#fff"/>' +
      '<line x1="' + X(0) + '" y1="' + atas + '" x2="' + X(0) + '" y2="' + yBawah + '" stroke="#111"/><line x1="' + X(W) + '" y1="' + atas + '" x2="' + X(W) + '" y2="' + yBawah + '" stroke="#111"/>' +
      garis + label + lum + '<line x1="' + kiri + '" y1="' + yBawah + '" x2="' + (lebarSvg - 14) + '" y2="' + yBawah + '" stroke="#111"/><line x1="' + kiri + '" y1="' + atas + '" x2="' + kiri + '" y2="' + yBawah + '" stroke="#111"/>' + tik + '</svg>';
  }
  /** Gambar peta isolux pada canvas (biru → hijau → kuning → merah) */
  function gambarIsolux(cv, hasil, o) {
    var g = hasil.grid, ctx = cv.getContext('2d'), w = cv.width, hgt = cv.height, mx = hasil.emax || 1;
    var warna = function (t) { t = Math.max(0, Math.min(1, t)); var st = [[30, 64, 175], [22, 163, 74], [234, 179, 8], [220, 38, 38]], k = t * 3, a = Math.min(2, Math.floor(k)), f = k - a; return st[a].map(function (c, i) { return Math.round(c + (st[a + 1][i] - c) * f); }); };
    var img = ctx.createImageData(w, hgt);
    for (var y = 0; y < hgt; y++) for (var x = 0; x < w; x++) {
      var gx = Math.min(g.nx - 1, Math.floor(x / w * g.nx)), gy = Math.min(g.ny - 1, Math.floor(y / hgt * g.ny));
      var c = warna(g.E[gy * g.nx + gx] / mx), p = (y * w + x) * 4;
      img.data[p] = c[0]; img.data[p + 1] = c[1]; img.data[p + 2] = c[2]; img.data[p + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    if (o && o.target) { // kontur target
      ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '600 11px Inter, sans-serif';
    }
    return { min: hasil.emin, maks: mx };
  }
  return { baca: baca, bacaIes: bacaIes, bacaLdt: bacaLdt, intensitas: intensitas, fluksTotal: fluksTotal, silau: silau, info: info, kurvaPolar: kurvaPolar, hitung: hitung, gambarIsolux: gambarIsolux, svgIsolux: svgIsolux, svgIsoTegak: svgIsoTegak, kontur: kontur, bacaTabelR: bacaTabelR, rTabel: rTabel, q0Tabel: q0Tabel, gridLuminansi: gridLuminansi, luminansi: luminansi, langkahKontur: langkahKontur };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Fotometri;
