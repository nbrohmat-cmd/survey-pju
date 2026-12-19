/* fotometri.js — Pembaca file IES (LM-63) / LDT (EULUMDAT) dan hitung grid iluminansi jalan di browser.
 * Fotometri tipe C: C = 0° searah jalan, C = 90° menghadap ke badan jalan. Iluminansi horizontal E = I(γ,C)·cos³γ / h².
 * Batasan (dicantumkan di laporan): jalan rata & kering, tanpa halangan; Lavg diperkirakan dari Q0 × E (tabel r tidak tersedia). */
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
    var nx = Math.max(10, Math.ceil(bentang / 3)), ny = Math.max(3, 3 * (g.lajur || Math.max(1, Math.round(W / 3.5))));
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
    var profil = []; for (var ii = 0; ii < nx; ii++) { var s = 0; for (var jj = 0; jj < ny; jj++) s += E[jj * nx + ii]; profil.push(s / ny); }
    var r2 = function (v) { return Math.round(v * 100) / 100; };
    var ti = q0 ? silau(f, g, q0 * eavg / mf) : null;
    return {
      ti: ti, uo: eavg > 0 ? r2(mn / eavg) : null, minMaks: mx > 0 ? r2(mn / mx) : null,
      eavg: r2(eavg), emin: r2(mn), emax: r2(mx), rasio: mn > 0 ? r2(eavg / mn) : 999,
      lavg: q0 ? Math.round(q0 * eavg * 1000) / 1000 : null, lmin: q0 ? Math.round(q0 * mn * 1000) / 1000 : null, lmax: q0 ? Math.round(q0 * mx * 1000) / 1000 : null,
      profil: profil.map(r2), grid: { nx: nx, ny: ny, dx: dx, dy: dy, E: E }, titik: nx * ny, bentang: bentang
    };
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
  return { baca: baca, bacaIes: bacaIes, bacaLdt: bacaLdt, intensitas: intensitas, fluksTotal: fluksTotal, silau: silau, info: info, kurvaPolar: kurvaPolar, hitung: hitung, gambarIsolux: gambarIsolux };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = Fotometri;
