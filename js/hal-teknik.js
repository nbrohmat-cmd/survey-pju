/* hal-teknik.js — Modul v2: Simulasi Pencahayaan (lumen & grid IES), Energi & Daya PLN per panel (+ kalkulator bebas),
 * dokumen pengajuan PLN, Katalog Lampu, dan aksi status proyek bersama (Survey → Simulasi → Diajukan → Disetujui). */
'use strict';

/* ================= util bersama ================= */
var KONFIG = [{ v: 'kiri', t: 'Satu sisi · kiri' }, { v: 'kanan', t: 'Satu sisi · kanan' }, { v: 'berhadapan', t: 'Dua sisi berhadapan' }, { v: 'berselang', t: 'Dua sisi berselang-seling' }, { v: 'median', t: 'Median (tengah jalan)' }, { v: 'katenasi', t: 'Katenasi (kabel melintang)' }, { v: 'tidak beraturan', t: 'Tidak beraturan' }];
var SISI_KONF = { Kiri: 'kiri', Kanan: 'kanan', Berhadapan: 'berhadapan', Berselang: 'berselang', Median: 'median' };
function refData(b) { return (b && b.ref) || (Sesi.boot && Sesi.boot.ref) || { katalog: [], acuan: [], std: [] }; }
function namaLampu(k) { return k ? ((k.Merek ? k.Merek + ' ' : '') + k.Tipe + ' · ' + fAngka(k.Daya_Sistem_W, 0) + ' W') : '-'; }
function katalogBy(b) { var m = {}; refData(b).katalog.forEach(function (k) { m[k.ID_Lampu] = k; }); return m; }
function badgeSim(s) {
  var w = { Lulus: 'b-hijau', Estimasi: 'b-hijau', 'Tidak Lulus': 'b-merah', 'Perlu IES': 'b-ungu', 'Perlu Acuan Klien': 'b-kuning', 'Belum Lengkap': 'b-abu', 'Perlu Hitung Ulang': 'b-kuning' }[s] || 'b-abu';
  return '<span class="badge ' + w + '">' + esc(s || 'Belum disimulasikan') + '</span>';
}
function modus(arr) { var c = {}, best = null, n = 0; arr.forEach(function (x) { if (x === '' || x == null) return; c[x] = (c[x] || 0) + 1; if (c[x] > n) { n = c[x]; best = x; } }); return best; }
function median(arr) { var a = arr.filter(function (x) { return x > 0; }).sort(function (x, y) { return x - y; }); if (!a.length) return 0; var m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
function fRp(n) { return 'Rp ' + fAngka(Math.round(Number(n) || 0), 0); }
function fVA(n) { return n ? fAngka(n, 0) + ' VA' : '–'; }
function pilihProyekTeknik(ctx, rute) { return pastikanProyek(ctx, rute); }

/* grafik profil iluminansi (SVG garis + garis target) */
function grafikProfil(profil, target, bentang) {
  if (!profil || !profil.length) return '<p class="muted">Profil tersedia setelah perhitungan grid IES.</p>';
  var W = 560, H = 170, pl = 34, pb = 22, mx = Math.max.apply(null, profil.concat([target || 0])) * 1.15 || 1;
  var x = function (i) { return pl + i / (profil.length - 1 || 1) * (W - pl - 8); }, y = function (v) { return H - pb - v / mx * (H - pb - 8); };
  var d = profil.map(function (v, i) { return (i ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); }).join(' ');
  var grid = [0, .5, 1].map(function (f) { var v = mx * f; return '<line x1="' + pl + '" x2="' + W + '" y1="' + y(v) + '" y2="' + y(v) + '" stroke="#E5E7EB"/><text x="' + (pl - 6) + '" y="' + (y(v) + 4) + '" text-anchor="end" font-size="10" fill="#64748B">' + fAngka(v, 0) + '</text>'; }).join('');
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" class="grafik" role="img" aria-label="Profil iluminansi">' + grid +
    '<path d="' + d + ' L' + x(profil.length - 1) + ' ' + (H - pb) + ' L' + pl + ' ' + (H - pb) + 'Z" fill="rgba(46,125,50,.10)"/><path d="' + d + '" fill="none" stroke="#2E7D32" stroke-width="2.2"/>' +
    (target ? '<line x1="' + pl + '" x2="' + W + '" y1="' + y(target) + '" y2="' + y(target) + '" stroke="#F59E0B" stroke-dasharray="5 4" stroke-width="1.6"/><text x="' + (W - 4) + '" y="' + (y(target) - 5) + '" text-anchor="end" font-size="10.5" fill="#B45309" font-weight="600">Target ' + fAngka(target) + ' lux</text>' : '') +
    '<text x="' + pl + '" y="' + (H - 6) + '" font-size="10" fill="#64748B">Tiang (0 m)</text><text x="' + W + '" y="' + (H - 6) + '" text-anchor="end" font-size="10" fill="#64748B">' + fAngka(bentang || 0) + ' m</text></svg>';
}

/* ================= AKSI STATUS PROYEK (dipakai Detail Proyek & Review) ================= */
function tombolStatus(b) {
  var p = b.proyek, k = Sesi.kode(), s = p.Status, a = [];
  var milikMP = k !== 'MP' || String(p.Manajer_Proyek).toLowerCase() === Sesi.uid();
  var milikAP = k !== 'AP' || String(p.Ahli_Penerangan || '').toLowerCase().indexOf(Sesi.uid()) > -1;
  if (s === 'Draft' && (k === 'SA' || k === 'AD')) a.push(['mulai', 'primary', 'arrow-right', 'Mulai Survey']);
  if ((s === 'Survey' || (s === 'Revisi' && p.Revisi_Tujuan !== 'Simulasi')) && ['SA', 'AD', 'PL'].indexOf(k) > -1) a.push(['simulasi', 'primary', 'check-circle', 'Survei Selesai → Simulasi']);
  if ((s === 'Simulasi' || s === 'Revisi') && ['SA', 'AD', 'AP'].indexOf(k) > -1 && milikAP) a.push(['ajukan', 'primary', 'send', 'Ajukan ke Manajer']);
  if (milikMP && ['SA', 'AD', 'MP'].indexOf(k) > -1 && (s === 'Diajukan' || (s === 'Disetujui' && k !== 'MP'))) a.push(['revisi', 'oranye', 'edit', 'Minta Revisi']);
  if (milikMP && ['SA', 'AD', 'MP'].indexOf(k) > -1 && s === 'Diajukan') a.push(['setujui', 'primary', 'lock', 'Setujui']);
  if (milikMP && ['SA', 'AD', 'MP'].indexOf(k) > -1 && s === 'Disetujui') a.push(['kunci', 'primary', 'lock', 'Kunci Laporan Final']);
  if (k === 'SA' && (s === 'Disetujui' || s === 'Terkunci')) a.push(['buka', 'danger', 'unlock', 'Buka Kunci']);
  return a.map(function (x) { return '<button class="btn ' + x[1] + '" data-st="' + x[0] + '">' + I(x[2]) + ' ' + x[3] + '</button>'; }).join('');
}
function ubahStatus(id, a) {
  var teks = {
    mulai: ['Mulai survey?', 'Pelaksana sudah bisa menandai titik di Mode Survey.', 'Mulai', 'arrow-right'],
    simulasi: ['Survei selesai?', 'Titik dikunci untuk Pelaksana dan Ahli Penerangan diberi tahu untuk membuat simulasi pencahayaan tiap ruas.', 'Ya, lanjut ke Simulasi', 'check-circle'],
    ajukan: ['Ajukan ke Manajer Proyek?', 'Syarat: setiap ruas yang punya tiang sudah disimulasikan, dan simulasi yang tidak lulus diberi catatan alasan. Manajer Proyek menerima email.', 'Ajukan', 'send'],
    revisi: ['Minta revisi?', 'Pilih bagian yang perlu diperbaiki. Survei: Pelaksana bisa mengubah titik lagi. Simulasi: hanya Ahli Penerangan dan Admin yang mengubah simulasi/energi.', 'Kirim permintaan revisi', 'edit'],
    setujui: ['Setujui hasil survey & simulasi?', 'Syarat: semua simulasi sudah diverifikasi Ahli Penerangan. Setelah disetujui, <b>titik, simulasi, energi, toleransi, dan jarak standar terkunci</b>.', 'Setujui', 'lock'],
    kunci: ['Kunci laporan final?', 'Nomor laporan diterbitkan dan status menjadi Terkunci. Hanya Super Admin yang bisa membukanya kembali.', 'Kunci Final', 'lock'],
    buka: ['Buka kunci proyek?', 'Status kembali menjadi Revisi sehingga data bisa diubah. Tindakan ini tercatat di log.', 'Buka kunci', 'unlock']
  }[a];
  var tujuan = a === 'revisi' || a === 'buka';
  modal({ judul: teks[0], isi: '<div class="ikon-bulat" style="width:56px;height:56px;margin-bottom:12px">' + I(teks[3]) + '</div><p>' + teks[1] + '</p>' +
      (tujuan ? '<div class="fld"><span>Yang perlu diperbaiki</span><div class="seg" id="segTujuan"><button type="button" class="on" data-v="Survey">' + I('pin-plus') + ' Survei lapangan</button><button type="button" data-v="Simulasi">' + I('sun') + ' Simulasi / energi</button></div></div>' : '') +
      (tujuan ? '<label class="fld"><span>Catatan <i class="wajib">*</i></span><textarea class="inp" id="catSt" rows="3" placeholder="Jelaskan apa yang perlu diperbaiki"></textarea></label>' : ''),
    saatBuka: function (el) { el.addEventListener('click', function (e) { var b = e.target.closest('#segTujuan button'); if (b) $$('#segTujuan button', el).forEach(function (x) { x.classList.toggle('on', x === b); }); }); },
    tombol: [{ teks: 'Batal', kelas: 'ghost' }, { teks: teks[2], kelas: a === 'revisi' ? 'oranye' : a === 'buka' ? 'danger solid' : 'primary', aksi: function (t2, el) {
      var cat = $('#catSt', el), tj = $('#segTujuan .on', el);
      if (tujuan && !cat.value.trim()) return Promise.reject(new Error('Tulis catatan revisi.'));
      return T('proyek.status', { id: id, aksi: a, catatan: cat ? cat.value : '', tujuan: tj ? tj.dataset.v : '' }, { sesudah: [['proyek.get', { id: id }]] }).then(function (r) { toast('Status proyek: ' + r.status + (r.tujuan ? ' (' + r.tujuan.toLowerCase() + ')' : '') + '.'); App.segarkanBoot(); Router.muatUlang(); });
    } }] });
}

/* ================= SIMULASI PENCAHAYAAN ================= */
Router.daftar('simulasi', {
  judul: 'Simulasi Pencahayaan', peran: ['SA', 'AD', 'AP', 'MP'],
  muat: function (c) { return c.args && c.args[0] ? [['proyek.get', { id: c.args[0] }]] : []; },
  render: function (ctx) {
    var id = pilihProyekTeknik(ctx, 'simulasi'); if (!id) return;
    return ambilProyek(id).then(function (b) { if (!ctx.basi()) renderSimulasi(ctx, b); });
  }
});
function nilaiAwalSim(b, h, rs) {
  var tiang = b.titik.filter(function (t) { return t.ID_Ruas === rs.ID_Ruas && t.Jenis_Titik !== 'Panel' && Hitung.aktif(t); });
  var jarak = median(tiang.map(function (t) { return Hitung.num((h.titik[t.ID_Titik] || {}).Jarak_Dari_Tiang_Sebelumnya_m); }));
  return {
    ID_Lampu: modus(tiang.map(function (t) { return t.ID_Lampu; })) || '', Lampu_per_Titik: modus(tiang.map(function (t) { return t.Tipe_Ornamen === 'Double' ? 2 : 1; })) || 1,
    Tinggi_Pasang_m: modus(tiang.map(function (t) { return Hitung.num(t.Tinggi_Tiang_m) || ''; })) || 9, Jarak_m: jarak ? Hitung.r1(jarak) : (Hitung.num(rs.Jarak_Standar_Tiang_m) || Hitung.num(b.proyek.Jarak_Standar_Tiang_m) || Sesi.setelan().jarakStandar),
    Konfigurasi: SISI_KONF[modus(tiang.map(function (t) { return t.Sisi_Jalan; }))] || 'kiri', Overhang_m: 1.5, Tilt_deg: 10, Faktor_Pemeliharaan: Sesi.setelan().mf || 0.8, Metode: 'lumen', tiang: tiang
  };
}
function renderSimulasi(ctx, b) {
  var p = b.proyek, h = hitungBundle(b), st = ctx.st, kat = katalogBy(b), ref = refData(b), set = Sesi.setelan();
  var ruasUrut = b.ruas.slice().sort(function (a, c) { return Hitung.num(a.Urutan) - Hitung.num(c.Urutan); });
  if (!ruasUrut.length) { ctx.el.innerHTML = kosongHtml('Belum ada ruas jalan', 'Tambahkan ruas di halaman proyek terlebih dahulu.', '<a class="btn primary" href="#/proyek/' + encodeURIComponent(p.ID_Proyek) + '">Buka proyek</a>'); return; }
  var idR = ctx.q.ruas || st['ruas_' + p.ID_Proyek] || ruasUrut[0].ID_Ruas;
  var rs = ruasUrut.filter(function (r) { return r.ID_Ruas === idR; })[0] || ruasUrut[0]; st['ruas_' + p.ID_Proyek] = rs.ID_Ruas;
  var simAda = b.simulasi.filter(function (x) { return x.ID_Ruas === rs.ID_Ruas; })[0], awal = nilaiAwalSim(b, h, rs);
  var v = st.draf && st.draf.ID_Ruas === rs.ID_Ruas ? st.draf : (simAda ? { ID_Lampu: simAda.ID_Lampu, Lampu_per_Titik: simAda.Lampu_per_Titik, Tinggi_Pasang_m: simAda.Tinggi_Pasang_m, Jarak_m: simAda.Jarak_m, Konfigurasi: simAda.Konfigurasi, Overhang_m: simAda.Overhang_m, Tilt_deg: simAda.Tilt_deg, Faktor_Pemeliharaan: simAda.Faktor_Pemeliharaan, Alasan_MF: simAda.Alasan_MF, UF: simAda.UF, Metode: simAda.Metode, Catatan_Alasan: simAda.Catatan_Alasan } : awal);
  v.ID_Ruas = rs.ID_Ruas;
  var boleh = !!b.bolehSimulasi, apProyek = Sesi.peran('AP') && String(p.Ahli_Penerangan || '').toLowerCase().indexOf(Sesi.uid()) > -1;
  var dis = boleh ? '' : ' disabled';
  var acuan = Hitung.acuan(ref.acuan, rs.Klasifikasi_Jalan, rs.Konflik_Pejalan, rs.Kelas_R, set.versiAcuan) || Hitung.acuan(ref.acuan, rs.Klasifikasi_Jalan, rs.Konflik_Pejalan, rs.Kelas_R);
  var target = acuan ? { eavg: Hitung.num(acuan.Eavg_Target_lux), rasio: Hitung.num(acuan.Rasio_Eavg_Emin_Maks), lavg: Hitung.num(acuan.Lavg_Target_cd_m2) } : null;
  var katAktif = ref.katalog.filter(function (k) { return k.Aktif !== 'Tidak' || k.ID_Lampu === v.ID_Lampu; });
  var tikung = Hitung.tikungan(awal.tiang.slice().sort(function (a, c) { return Hitung.num((h.titik[a.ID_Titik] || {}).No_Tiang) - Hitung.num((h.titik[c.ID_Titik] || {}).No_Tiang); }), Hitung.num(v.Jarak_m));
  App.judul('Simulasi / ' + esc(p.Nama_Proyek));

  ctx.el.innerHTML = '<div class="hal-h"><div><h1>Simulasi Pencahayaan</h1><p>' + esc(p.Nama_Proyek) + ' · acuan ' + esc((acuan && acuan.Sumber) || set.versiAcuan || '-') + '</p></div><div class="toolbar">' +
    '<select class="inp" id="pilRuas" style="min-width:240px">' + opsiSelect(ruasUrut.map(function (r) { var s = b.simulasi.filter(function (x) { return x.ID_Ruas === r.ID_Ruas; })[0]; return { v: r.ID_Ruas, t: r.Nama_Jalan + ' · ' + (s ? s.Status : 'belum') }; }), rs.ID_Ruas) + '</select>' +
    '<a class="btn outline" href="#/proyek/' + encodeURIComponent(p.ID_Proyek) + '">' + I('folder') + ' Proyek</a><a class="btn outline" href="#/energi/' + encodeURIComponent(p.ID_Proyek) + '">' + I('zap') + ' Energi</a></div></div>' +
    (!boleh ? '<div class="banner">' + I('lock') + ' ' + (Sesi.peran('MP', 'PL') ? 'Hanya dapat dilihat. Simulasi diisi Ahli Penerangan / Admin.' : 'Simulasi bisa diubah saat proyek berstatus Survey, Simulasi, atau Revisi.') + '</div>' : '') +
    '<div class="g-sim"><form id="fSim" class="kol">' +
    '<div class="card"><div class="card-h"><div class="judul-ikon"><span class="ikon-bulat kecil">' + I('lamp') + '</span><h3>Spesifikasi Lampu & Fotometri</h3></div><a class="link" href="#/katalog">Katalog ' + I('chev-right') + '</a></div>' +
    '<label class="fld"><span>Merek / Tipe Luminer <i class="wajib">*</i></span><select class="inp" name="ID_Lampu"' + dis + '>' + opsiSelect(katAktif.map(function (k) { return { v: k.ID_Lampu, t: namaLampu(k) }; }), v.ID_Lampu, katAktif.length ? '— Pilih dari katalog —' : 'Katalog kosong: tambah lampu dulu') + '</select></label>' +
    '<div class="grid3" id="spekLampu"></div>' +
    '<div class="fld"><span>Lampu per titik</span><div class="seg" data-seg="Lampu_per_Titik"><button type="button" data-v="1"' + dis + '>Single (1)</button><button type="button" data-v="2"' + dis + '>Double (2)</button></div></div>' +
    '<div class="fld"><span>Metode simulasi</span><div class="seg" data-seg="Metode"><button type="button" data-v="IES"' + dis + '>' + I('layers') + ' Grid IES / LDT</button><button type="button" data-v="lumen"' + dis + '>' + I('activity') + ' Lumen (estimasi)</button></div><p class="bantu" id="infoIes"></p></div></div>' +

    '<div class="card"><div class="card-h"><div class="judul-ikon"><span class="ikon-bulat kecil biru">' + I('ruler') + '</span><h3>Geometri Jalan</h3></div><span class="badge b-biru">Sinkron survei</span></div>' +
    '<div class="grid2"><label class="fld"><span>Tinggi pasang</span><div class="inp-sat"><input class="inp" type="number" step="0.1" name="Tinggi_Pasang_m" value="' + esc(v.Tinggi_Pasang_m) + '"' + dis + '><b>m</b></div></label>' +
    '<label class="fld"><span>Jarak tiang</span><div class="inp-sat"><input class="inp" type="number" step="0.1" name="Jarak_m" value="' + esc(v.Jarak_m) + '"' + dis + '><b>m</b></div><small class="muted">Median survei: ' + (awal.Jarak_m ? fM(awal.Jarak_m) : '–') + '</small></label></div>' +
    '<div class="fld"><span>Lebar jalan (dari data ruas)</span><div class="inp ro">' + (Hitung.num(rs.Lebar_Jalan_m) ? fM(rs.Lebar_Jalan_m) + ' · ' + (rs.Jumlah_Lajur || '?') + ' lajur' : '<span style="color:var(--danger)">Belum diisi</span>') + (Sesi.peran('SA', 'AD') ? ' <a class="link" href="#/proyek/' + encodeURIComponent(p.ID_Proyek) + '">ubah ruas</a>' : '') + '</div></div>' +
    '<label class="fld"><span>Konfigurasi</span><select class="inp" name="Konfigurasi"' + dis + '>' + opsiSelect(KONFIG, v.Konfigurasi) + '</select></label>' +
    '<div class="grid2"><label class="fld"><span>Overhang</span><div class="inp-sat"><input class="inp" type="number" step="0.1" name="Overhang_m" value="' + esc(v.Overhang_m) + '"' + dis + '><b>m</b></div></label><label class="fld"><span>Tilt</span><div class="inp-sat"><input class="inp" type="number" step="1" name="Tilt_deg" value="' + esc(v.Tilt_deg) + '"' + dis + '><b>°</b></div></label></div></div>' +

    '<div class="card"><div class="card-h"><div class="judul-ikon"><span class="ikon-bulat kecil abu">' + I('filter') + '</span><h3>Permukaan & Faktor</h3></div></div>' +
    '<div class="fld"><span>Klasifikasi · konflik · kelas R</span><div class="inp ro">' + esc([rs.Klasifikasi_Jalan || 'klasifikasi?', rs.Konflik_Pejalan || 'konflik?', rs.Kelas_R ? rs.Kelas_R + ' · Q0 = ' + String(Hitung.Q0[rs.Kelas_R] || '-').replace('.', ',') : 'kelas R?'].join(' · ')) + '</div></div>' +
    '<div class="grid2"><label class="fld"><span>Faktor pemeliharaan (MF)</span><input class="inp" type="number" step="0.01" min="0.3" max="1" name="Faktor_Pemeliharaan" value="' + esc(v.Faktor_Pemeliharaan) + '"' + dis + '></label><label class="fld"><span>Utilization factor (UF)</span><input class="inp" type="number" step="0.01" min="0" max="1" name="UF" value="' + esc(v.UF) + '" placeholder="dari katalog"' + dis + '></label></div>' +
    '<label class="fld" id="fldMf"><span>Alasan MF berbeda dari default ' + String(set.mf || 0.8).replace('.', ',') + ' <i class="wajib">*</i></span><input class="inp" name="Alasan_MF" value="' + esc(v.Alasan_MF) + '"' + dis + '></label>' +
    '<label class="fld"><span>Catatan alasan (wajib bila tidak lulus / perlu IES)</span><textarea class="inp" name="Catatan_Alasan" rows="2"' + dis + '>' + esc(v.Catatan_Alasan) + '</textarea></label>' +
    (boleh ? '<div class="toolbar"><button class="btn primary" type="submit" id="btnSimpanSim">' + I('check') + ' Hitung & Simpan</button><button class="btn ghost" type="button" data-reset>' + I('refresh') + ' Isi ulang dari survei</button></div>' : '') + '</div></form>' +

    '<div class="kol"><div class="card status-sim" id="kartuStatus"></div><div class="g-4" id="kartuHasil"></div>' +
    '<div class="card" id="kartuIsolux"><div class="card-h"><div><h3>Peta Isolux Permukaan Jalan</h3><p id="subIsolux"></p></div></div><div id="wadahIsolux"></div></div>' +
    '<div class="card"><div class="card-h"><div><h3>Profil Iluminansi Sepanjang Jalan</h3><p>Rata-rata melintang tiap titik grid, dari tiang ke tiang</p></div></div><div id="grafikProfil"></div></div>' +
    '<div class="card"><div class="card-h"><div><h3>Rekomendasi & Catatan</h3></div></div><ul class="daftar-poin" id="daftarRek"></ul></div>' +
    '<div class="card"><div class="card-h"><div><h3>Tikungan (Pedoman Gbr 3.6–3.7)</h3><p>Dari 3 tiang berurutan; radius ≤ 1.000 m</p></div></div>' + (tikung.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Tiang</th><th class="r">Radius</th><th>Aturan</th><th class="r">Jarak saran</th><th class="r">Jarak sekarang</th></tr></thead><tbody>' + tikung.map(function (k) { var x = h.titik[k.ID_Titik] || {}; return '<tr' + (Hitung.num(x.Jarak_Dari_Tiang_Sebelumnya_m) > k.jarakSaran ? ' class="lebih"' : '') + '><td>#' + esc(x.No_Tiang) + '</td><td class="r">' + fAngka(k.radius, 0) + ' m</td><td>' + esc(k.aturan) + '</td><td class="r">≤ ' + fM(k.jarakSaran) + '</td><td class="r">' + fM(x.Jarak_Dari_Tiang_Sebelumnya_m || 0) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted" style="margin:0">Tidak ada tikungan tajam di ruas ini.</p>') + '</div>' +
    '<div class="card verif-ahli" id="kartuVerif"></div></div></div>';

  var f = $('#fSim', ctx.el), hasilIes = null, berkasIes = null;
  var segSet = function (nama, nilai) { $$('[data-seg="' + nama + '"] button', ctx.el).forEach(function (x) { x.classList.toggle('on', x.dataset.v === String(nilai)); }); };
  segSet('Lampu_per_Titik', v.Lampu_per_Titik || 1); segSet('Metode', v.Metode || 'lumen');
  var baca = function () {
    var o = nilaiForm(f); o.ID_Ruas = rs.ID_Ruas;
    o.Lampu_per_Titik = +($('[data-seg="Lampu_per_Titik"] .on', ctx.el) || {}).dataset.v || 1;
    o.Metode = (($('[data-seg="Metode"] .on', ctx.el) || {}).dataset || {}).v || 'lumen';
    return o;
  };
  var hitung = function () {
    var o = baca(), k = kat[o.ID_Lampu]; st.draf = o;
    $('#spekLampu', ctx.el).innerHTML = '<div class="fld"><span>Daya</span><div class="inp ro">' + (k ? fAngka(k.Daya_Sistem_W) + ' W' : '–') + '</div></div><div class="fld"><span>Fluks</span><div class="inp ro">' + (k && k.Fluks_lm ? fAngka(k.Fluks_lm, 0) + ' lm' : '–') + '</div></div><div class="fld"><span>Efikasi</span><div class="inp ro">' + (k && k.Efikasi_lm_W ? fAngka(k.Efikasi_lm_W) + ' lm/W' : '–') + '</div></div>';
    var uf = o.UF !== '' ? +o.UF : (k ? Hitung.num(k.UF) : 0);
    if (f.UF && f.UF.value === '' && k && k.UF) f.UF.placeholder = 'katalog: ' + String(k.UF).replace('.', ',');
    $('#fldMf', ctx.el).hidden = Math.abs(Hitung.num(o.Faktor_Pemeliharaan) - (set.mf || 0.8)) < 1e-9;
    $('#infoIes', ctx.el).innerHTML = k ? (k.File_IES_ID ? I('file') + ' File fotometri tersedia' + (berkasIes ? ': ' + esc(berkasIes.nama) : '') : 'Lampu ini belum punya file IES/LDT. Unggah di Katalog Lampu untuk metode grid.') : '';
    var hasil, status, rek = [], lumenObj = null;
    if (o.Metode === 'IES' && hasilIes) {
      hasil = hasilIes; status = /terowongan/i.test(rs.Klasifikasi_Jalan) ? 'Perlu Acuan Klien' : Hitung.nilaiIes(hasil, target);
      if (status === 'Tidak Lulus' && target) {
        if (hasil.eavg < target.eavg) rek.push('Eavg kurang ' + Math.round((1 - hasil.eavg / target.eavg) * 100) + '%: rapatkan jarak ke ≤ ' + Hitung.r1(+o.Jarak_m * hasil.eavg / target.eavg) + ' m atau naikkan fluks.');
        if (target.rasio > 0 && hasil.rasio > target.rasio) rek.push('Kemerataan kurang (rasio ' + fAngka(hasil.rasio) + ' > ' + fAngka(target.rasio) + '): rapatkan jarak, naikkan tinggi pasang, atau pakai optik lebih lebar.');
      }
      if (hasil.lavg != null) rek.push('Lavg diperkirakan dari Q0 × iluminansi (tabel r pabrikan tidak tersedia).');
    } else {
      lumenObj = Hitung.simLumen({ fluks: k && k.Fluks_lm, lampuPerTitik: o.Lampu_per_Titik, uf: uf, mf: o.Faktor_Pemeliharaan, lebar: rs.Lebar_Jalan_m, jarak: o.Jarak_m, konfigurasi: o.Konfigurasi, kelasR: rs.Kelas_R, klasifikasi: rs.Klasifikasi_Jalan, tinggi: o.Tinggi_Pasang_m, target: target });
      hasil = { eavg: lumenObj.eavg, lavg: lumenObj.lavg, emin: null, emax: null, rasio: null }; status = lumenObj.status; rek = lumenObj.rekomendasi.concat(lumenObj.peringatan, lumenObj.galat);
      if (o.Metode === 'IES') rek.unshift(k && k.File_IES_ID ? 'Tekan "Hitung grid IES" untuk menghitung grid dari file fotometri.' : 'Lampu ini belum punya file IES. Ditampilkan hasil metode lumen.');
    }
    var lulus = status === 'Lulus' || status === 'Estimasi';
    $('#kartuStatus', ctx.el).className = 'card status-sim ' + (lulus ? 'ok' : status === 'Tidak Lulus' ? 'gagal' : 'netral');
    $('#kartuStatus', ctx.el).innerHTML = '<div class="pil">' + I(lulus ? 'check-circle' : status === 'Tidak Lulus' ? 'x' : 'alert') + ' ' + esc(status === 'Estimasi' ? 'Estimasi memenuhi' : status === 'Lulus' ? 'Lulus standar' : status) + '</div><div><b>' + (o.Metode === 'IES' && hasilIes ? 'Metode grid IES/LDT · ' + fAngka(hasilIes.titik, 0) + ' titik' : 'Metode lumen (estimasi)') + '</b><div class="muted kecil">Acuan: ' + (acuan ? esc(acuan.Sumber + ' · ' + acuan.Klasifikasi_Jalan + ' · konflik ' + acuan.Konflik_Pejalan + (acuan.Kelas_R && acuan.Kelas_R !== '-' ? ' · ' + acuan.Kelas_R : '')) : 'belum ada (isi klasifikasi/konflik/kelas R ruas)') + '</div>' +
      (simAda ? '<div class="muted kecil">Tersimpan: ' + badgeSim(simAda.Status) + ' ' + fAngka(simAda.Eavg_Hasil) + ' lux · ' + relatif(simAda.Dihitung_Pada) + '</div>' : '') + '</div>';
    var kartu = function (label, nilai, sat, ket, ok) { return '<div class="card nilai-sim"><small>' + label + '</small><b>' + nilai + ' <em>' + sat + '</em></b>' + (ket ? '<span class="badge ' + (ok === true ? 'b-hijau' : ok === false ? 'b-merah' : 'b-abu') + '">' + ket + '</span>' : '') + '</div>'; };
    $('#kartuHasil', ctx.el).innerHTML =
      kartu('Eavg', hasil.eavg == null ? '–' : fAngka(hasil.eavg), 'lux', target ? 'Target ≥ ' + fAngka(target.eavg) : '', hasil.eavg == null || !target ? null : hasil.eavg >= target.eavg) +
      kartu('Rasio Eavg/Emin', hasil.rasio == null ? 'Perlu IES' : fAngka(hasil.rasio), '', target && target.rasio ? 'Maks ≤ ' + fAngka(target.rasio) : '', hasil.rasio == null || !target || !target.rasio ? null : hasil.rasio <= target.rasio) +
      kartu('Lavg', hasil.lavg == null ? '–' : fAngka(hasil.lavg, 2).replace(/^(\d+)$/, '$1'), 'cd/m²', target && target.lavg ? 'Target ≥ ' + String(target.lavg).replace('.', ',') : '', hasil.lavg == null || !target || !target.lavg ? null : hasil.lavg >= target.lavg) +
      kartu('Emin / Emax', hasil.emin == null ? '–' : fAngka(hasil.emin) + ' / ' + fAngka(hasil.emax), 'lux', o.Metode === 'IES' && hasilIes ? 'Grid ' + hasilIes.grid.nx + '×' + hasilIes.grid.ny : 'Perlu grid IES', null);
    $('#daftarRek', ctx.el).innerHTML = rek.length ? rek.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') : '<li class="muted">Tidak ada catatan.</li>';
    $('#grafikProfil', ctx.el).innerHTML = grafikProfil(hasilIes && o.Metode === 'IES' ? hasilIes.profil : (simAda && simAda.Metode === 'IES' ? JSON.parse(simAda.Profil_JSON || '[]') : null), target && target.eavg, hasilIes ? hasilIes.bentang : +o.Jarak_m);
    $('#subIsolux', ctx.el).textContent = 'Bentang ' + fAngka(o.Konfigurasi === 'berselang' ? 2 * o.Jarak_m : o.Jarak_m) + ' m × ' + fAngka(rs.Lebar_Jalan_m || 0) + ' m · ' + (KONFIG.filter(function (x) { return x.v === o.Konfigurasi; })[0] || {}).t;
    if (!(o.Metode === 'IES' && hasilIes)) $('#wadahIsolux', ctx.el).innerHTML = '<div class="isolux-kosong">' + I('layers', 'ilus') + '<p>' + (o.Metode === 'IES' ? (k && k.File_IES_ID ? '<button class="btn primary" type="button" data-grid>' + I('activity') + ' Hitung grid IES</button>' : 'Unggah file IES/LDT di Katalog Lampu.') : 'Peta isolux memerlukan metode grid IES/LDT.') + '</p></div>';
    // verifikasi
    var kv = $('#kartuVerif', ctx.el);
    kv.innerHTML = '<div class="card-h"><div class="judul-ikon"><span class="ikon-bulat kecil kuning">' + I('alert') + '</span><h3>Verifikasi Ahli Penerangan & Batasan</h3></div></div>' +
      '<p class="muted kecil" style="margin:0 0 12px">Batasan metode: grid IES mengasumsikan permukaan jalan kering, rata, tanpa halangan pohon/kendaraan. Metode lumen hanya estimasi rata-rata (tanpa kemerataan). Pengukuran lux di lapangan tetap diperlukan saat komisioning.</p>' +
      (simAda && simAda.Diverifikasi_Oleh ? '<div class="it-verif">' + I('check-circle') + ' Diverifikasi <b>' + esc(namaOrang(b, simAda.Diverifikasi_Oleh)) + '</b> · ' + fTgl(simAda.Diverifikasi_Pada, 1) + (apProyek && boleh ? ' <button class="link" data-verif="batal">batalkan</button>' : '') + '</div>'
        : simAda ? (apProyek && boleh ? '<button class="btn primary" data-verif="ya">' + I('edit') + ' Verifikasi & tanda tangan digital</button>' : '<p class="muted kecil" style="margin:0">Menunggu verifikasi Ahli Penerangan proyek' + (p.Ahli_Penerangan ? ' (' + esc(daftarEmailJs(p.Ahli_Penerangan).map(function (e) { return namaOrang(b, e); }).join(', ')) + ')' : ': belum ditetapkan') + '.</p>') : '<p class="muted kecil" style="margin:0">Simpan simulasi dulu sebelum diverifikasi.</p>');
  };
  var muatIes = function (k) {
    if (berkasIes && berkasIes.id === k.ID_Lampu) return Promise.resolve(berkasIes);
    return Q('katalog.ies', { id: k.ID_Lampu }, { ttl: 3600000 }).then(function (x) { berkasIes = { id: k.ID_Lampu, nama: x.nama, f: Fotometri.baca(x.isi, x.nama) }; return berkasIes; });
  };
  var hitungGrid = function () {
    var o = baca(), k = kat[o.ID_Lampu]; if (!k || !k.File_IES_ID) return toast('Lampu belum punya file IES/LDT.', 'warning');
    var btn = $('[data-grid]', ctx.el); if (btn) btn.classList.add('sibuk');
    return muatIes(k).then(function (x) {
      var skala = x.f.lumen && Hitung.num(k.Fluks_lm) ? 1 : 1; // fotometri absolut dari pabrikan: tidak diskalakan
      hasilIes = Fotometri.hitung(x.f, { jarak: +o.Jarak_m, lebar: Hitung.num(rs.Lebar_Jalan_m), lajur: Hitung.num(rs.Jumlah_Lajur), tinggi: +o.Tinggi_Pasang_m, overhang: +o.Overhang_m || 0, tilt: +o.Tilt_deg || 0, konf: o.Konfigurasi, lpt: o.Lampu_per_Titik, mf: +o.Faktor_Pemeliharaan, skala: skala, maksGrid: set.maksGrid || 3000, q0: Hitung.Q0[rs.Kelas_R] || 0 });
      hitung(); gambarIso();
    }).catch(galatKeToast).then(function () { if (btn) btn.classList.remove('sibuk'); });
  };
  var gambarIso = function () {
    if (!hasilIes) return;
    var w = $('#wadahIsolux', ctx.el); w.innerHTML = '<div class="isolux"><canvas width="560" height="' + Math.max(90, Math.round(560 * Hitung.num(rs.Lebar_Jalan_m) / hasilIes.bentang)) + '"></canvas><div class="skala-iso"><span>' + fAngka(hasilIes.emin) + ' lux</span><i></i><span>' + fAngka(hasilIes.emax) + ' lux</span></div></div>';
    Fotometri.gambarIsolux($('canvas', w), hasilIes);
  };
  hitung();
  if (v.Metode === 'IES' && kat[v.ID_Lampu] && kat[v.ID_Lampu].File_IES_ID) ctx.nanti(function () { hitungGrid(); });

  f.addEventListener('input', debounce(function () { if (hasilIes && baca().Metode === 'IES') hitungGrid(); else hitung(); }, 120));
  f.addEventListener('change', function (e) { if (e.target.name === 'ID_Lampu') { hasilIes = null; berkasIes = null; var k = kat[e.target.value]; if (k && !k.File_IES_ID) segSet('Metode', 'lumen'); hitung(); } });
  $('#pilRuas', ctx.el).addEventListener('change', function () { st.draf = null; location.hash = '#/simulasi/' + encodeURIComponent(p.ID_Proyek) + '?ruas=' + encodeURIComponent(this.value); });
  ctx.el.addEventListener('click', function (e) {
    var sb = e.target.closest('[data-seg] button'); if (sb && boleh) { segSet(sb.parentNode.dataset.seg, sb.dataset.v); if (sb.parentNode.dataset.seg === 'Metode' && sb.dataset.v === 'IES') hitungGrid(); else if (hasilIes && baca().Metode === 'IES') hitungGrid(); else hitung(); return; }
    if (e.target.closest('[data-grid]')) return hitungGrid();
    if (e.target.closest('[data-reset]')) { st.draf = awal; Router.muatUlang(); return; }
    var vb = e.target.closest('[data-verif]'); if (vb && simAda) {
      var batal = vb.dataset.verif === 'batal';
      return konfirmasi(batal ? 'Batalkan verifikasi?' : 'Verifikasi simulasi ini?', batal ? 'Simulasi kembali berstatus belum diverifikasi.' : 'Anda menyatakan hasil simulasi ruas <b>' + esc(rs.Nama_Jalan) + '</b> (' + esc(simAda.Status) + ', Eavg ' + fAngka(simAda.Eavg_Hasil) + ' lux) sudah diperiksa. Nama dan waktu verifikasi tercatat di laporan.', batal ? 'Batalkan' : 'Verifikasi', batal ? 'danger' : '', 'check-circle').then(function (ya) {
        if (ya) T('simulasi.verifikasi', { id: simAda.ID_Simulasi, batal: batal }, { sesudah: [['proyek.get', { id: p.ID_Proyek }]] }).then(function () { toast(batal ? 'Verifikasi dibatalkan.' : 'Simulasi diverifikasi.'); Router.muatUlang(); }, galatKeToast);
      });
    }
  });
  f.addEventListener('submit', function (e) {
    e.preventDefault(); var o = baca(), btn = $('#btnSimpanSim', ctx.el);
    if (!o.ID_Lampu) return toast('Pilih lampu dari katalog.', 'warning');
    if (o.Metode === 'IES' && !hasilIes) return toast('Hitung grid IES dulu, atau pilih metode lumen.', 'warning');
    if (o.Metode === 'IES') o.hasil = { eavg: hasilIes.eavg, emin: hasilIes.emin, emax: hasilIes.emax, rasio: hasilIes.rasio, lavg: hasilIes.lavg, lmin: hasilIes.lmin, lmax: hasilIes.lmax, profil: hasilIes.profil };
    btn.classList.add('sibuk');
    T('simulasi.save', o, { sesudah: [['proyek.get', { id: p.ID_Proyek }]] }).then(function (r) { st.draf = null; toast('Simulasi disimpan: ' + r.status + '.', r.status === 'Tidak Lulus' ? 'warning' : 'success'); Router.muatUlang(); }, galatKeToast).then(function () { btn.classList.remove('sibuk'); });
  });
}

/* ================= ENERGI & DAYA PLN ================= */
Router.daftar('energi', {
  judul: 'Energi & Daya PLN', peran: ['SA', 'AD', 'MP', 'AP'],
  muat: function (c) { return c.args && c.args[0] && c.args[0] !== 'manual' ? [['proyek.get', { id: c.args[0] }]] : []; },
  render: function (ctx) {
    if (ctx.args[0] === 'manual') return renderEnergi(ctx, null);
    var id = pilihProyekTeknik(ctx, 'energi'); if (!id) { $('.hal-h p', ctx.el) && ($('.hal-h p', ctx.el).innerHTML += ' Atau <a href="#/energi/manual">buka kalkulator bebas</a> tanpa proyek.'); return; }
    return ambilProyek(id).then(function (b) { if (!ctx.basi()) renderEnergi(ctx, b); });
  }
});
function defEnergi() { return (Sesi.setelan().energi) || { jam: 12, hari: 30, rugiDriver: 0, cosDefault: 0.9, metode: 'cos_margin', margin: 15, faktor: 1.6, faktorKeb: 1, ambang: 5500, tarif: 0 }; }
function renderEnergi(ctx, b) {
  var st = ctx.st, def = defEnergi(), ref = refData(b), manual = !b, p = b ? b.proyek : {}, h = b ? hitungBundle(b) : null;
  var panel = b ? b.titik.filter(function (t) { return t.Jenis_Titik === 'Panel' && Hitung.aktif(t); }) : [];
  if (b && !panel.length) { ctx.el.innerHTML = '<div class="hal-h"><div><h1>Energi & Daya PLN</h1><p>' + esc(p.Nama_Proyek) + '</p></div></div>' + kosongHtml('Belum ada panel', 'Tandai titik Panel/KWH di Mode Survey, lalu hubungkan ruas ke panel.', '<a class="btn outline" href="#/energi/manual">' + I('zap') + ' Kalkulator bebas</a>'); return; }
  var idPanel = b ? (ctx.q.panel || st['panel_' + p.ID_Proyek] || panel[0].ID_Titik) : 'manual';
  if (b && !panel.some(function (x) { return x.ID_Titik === idPanel; })) idPanel = panel[0].ID_Titik;
  if (b) st['panel_' + p.ID_Proyek] = idPanel;
  var simpan = b ? (b.energi.filter(function (e) { return e.ID_Panel === idPanel; })[0] || {}) : {};
  var auto = b ? (Hitung.barisEnergi(b.ruas, b.titik, ref.katalog)[idPanel] || []) : [];
  var kunciDraf = manual ? 'manual' : p.ID_Proyek + '|' + idPanel;
  var d = st.draf && st.draf.kunci === kunciDraf ? st.draf : null;
  if (!d) {
    var j = {}; try { j = JSON.parse(simpan.Baris_JSON || '{}') || {}; } catch (e) { }
    var biaya = []; try { biaya = JSON.parse(simpan.Biaya_Penyambungan_Rincian || '[]') || []; } catch (e) { }
    d = { kunci: kunciDraf, nonaktif: j.nonaktif || [], spare: j.spare || [], tambahan: j.tambahan || (manual ? [{ nama: 'Rangkaian 1', titik: 10, lpt: 2, w: 120, jenis: 'Aktif', ikut: true }] : []),
      Metode_VA: simpan.Metode_VA || def.metode, Faktor_Daya: simpan.Faktor_Daya === undefined ? '' : simpan.Faktor_Daya, 'Margin_%': simpan['Margin_%'] === undefined ? '' : simpan['Margin_%'], Faktor_VA: simpan.Faktor_VA === undefined ? '' : simpan.Faktor_VA,
      Faktor_Kebutuhan: simpan.Faktor_Kebutuhan === undefined ? '' : simpan.Faktor_Kebutuhan, Jam_Nyala_jam: simpan.Jam_Nyala_jam === undefined ? '' : simpan.Jam_Nyala_jam, Alasan_Jam_Nyala: simpan.Alasan_Jam_Nyala || '',
      Fase_Pilihan: simpan.Fase_Pilihan || '', biaya: biaya.length ? biaya : [{ nama: 'BP / UJL PLN', nilai: 0 }, { nama: 'SLO (Sertifikat Laik Operasi)', nilai: 0 }, { nama: 'Biaya pengurusan', nilai: 0 }, { nama: 'Box & kWh meter', nilai: 0 }],
      tarif: def.tarif || '', batas: { lampu: '', w: '', va: '' }, sumber: '' };
  }
  st.draf = d;
  var boleh = manual || !!b.bolehEnergi, dis = boleh ? '' : ' disabled';
  var nomorPanel = function (t) { return 'KWH ' + ((h.titik[t.ID_Titik] || {}).No_Tiang || '?') + (t.Catatan ? ' · ' + t.Catatan : ''); };
  var pnlAktif = b ? panel.filter(function (x) { return x.ID_Titik === idPanel; })[0] : null;
  if (b) App.judul('Energi / ' + esc(p.Nama_Proyek));
  ctx.el.innerHTML = '<div class="hal-h"><div><h1>Kalkulator Energi & Pengajuan Daya PLN</h1><p>' + (manual ? 'Kalkulator bebas (tidak tersimpan). Untuk pengajuan resmi, buka dari proyek.' : esc(p.Nama_Proyek) + ' · golongan tarif ' + esc(p.Golongan_Tarif || 'P-3/TR')) + '</p></div><div class="toolbar">' +
    (b ? '<select class="inp" id="pilPanel" style="min-width:220px">' + opsiSelect(panel.map(function (t) { var e = b.energi.filter(function (x) { return x.ID_Panel === t.ID_Titik; })[0]; return { v: t.ID_Titik, t: nomorPanel(t) + (e ? ' · ' + fVA(e.Daya_Diajukan_VA) : '') }; }), idPanel) + '</select>' : '') +
    (b ? '<a class="btn outline" href="#/pln/' + encodeURIComponent(p.ID_Proyek) + '/' + encodeURIComponent(idPanel) + '">' + I('printer') + ' Dokumen Pengajuan PLN</a>' : '<a class="btn outline" href="#/energi">' + I('folder') + ' Pilih proyek</a>') + '</div></div>' +
    (b && !boleh ? '<div class="banner">' + I('lock') + ' ' + (b.proyek.Status === 'Disetujui' || b.proyek.Status === 'Terkunci' ? 'Proyek sudah disetujui: angka energi dibekukan.' : 'Hanya dapat dilihat. Diisi oleh Admin.') + '</div>' : '') +
    (b && auto.some(function (r) { return !r.w; }) ? '<div class="banner">' + I('alert') + ' Ada tiang tanpa lampu katalog. Pilih lampu di Mode Survey atau jalankan migrasi lampu di Pengaturan.</div>' : '') +
    '<div class="g-energi"><div class="kol">' +
    '<div class="card"><div class="card-h"><div><h3>Daftar Rangkaian / Baris PJU</h3><p>' + (b ? 'Baris otomatis dari survei (ruas × ornamen × lampu). Centang yang ikut dihitung; tandai Spare bila cadangan.' : 'Isi rangkaian lampu yang dilayani panel.') + '</p></div>' + (boleh ? '<button class="btn outline kecil" data-tambah>' + I('plus') + ' Tambah baris</button>' : '') + '</div>' +
    '<div class="tbl-wrap"><table class="tbl tbl-rangkaian"><thead><tr><th>Ikut</th><th>Nama rangkaian</th><th class="r">Jml titik</th><th>Tipe</th><th class="r">Daya/lampu (W)</th><th>Jenis</th><th class="r">Subtotal</th><th></th></tr></thead><tbody id="tbRangkaian"></tbody></table></div></div>' +
    '<div class="card"><div class="card-h"><div><h3>Metode Daya Semu & Parameter Operasi</h3></div></div>' +
    '<div class="seg seg-wrap" data-seg="Metode_VA"><button type="button" data-v="cos_margin"' + dis + '>Daya real / cos φ + margin (PLN)</button><button type="button" data-v="faktor"' + dis + '>Daya real × faktor</button><button type="button" data-v="cos"' + dis + '>Daya real / cos φ</button></div>' +
    '<form id="fEn" class="grid-param"><label class="fld"><span>cos φ</span><input class="inp" type="number" step="0.01" name="Faktor_Daya" value="' + esc(d.Faktor_Daya) + '" placeholder="per lampu / ' + String(def.cosDefault).replace('.', ',') + '"' + dis + '></label>' +
    '<label class="fld" data-m="cos_margin"><span>Margin (%)</span><input class="inp" type="number" step="1" name="Margin_%" value="' + esc(d['Margin_%']) + '" placeholder="' + def.margin + '"' + dis + '></label>' +
    '<label class="fld" data-m="faktor"><span>Faktor VA</span><input class="inp" type="number" step="0.1" name="Faktor_VA" value="' + esc(d.Faktor_VA) + '" placeholder="' + String(def.faktor).replace('.', ',') + '"' + dis + '></label>' +
    '<label class="fld" data-m="faktor cos"><span>Faktor kebutuhan</span><input class="inp" type="number" step="0.05" name="Faktor_Kebutuhan" value="' + esc(d.Faktor_Kebutuhan) + '" placeholder="' + String(def.faktorKeb).replace('.', ',') + '"' + dis + '></label>' +
    '<label class="fld"><span>Jam nyala / hari</span><input class="inp" type="number" step="0.5" name="Jam_Nyala_jam" value="' + esc(d.Jam_Nyala_jam) + '" placeholder="' + def.jam + '"' + dis + '></label>' +
    '<label class="fld"><span>Tarif / kWh (Rp)</span>' + (manual ? '<input class="inp" type="number" step="0.01" name="tarif" value="' + esc(d.tarif) + '">' : '<div class="inp ro">' + (Hitung.num(p.Tarif_per_kWh) || def.tarif ? fAngka(Hitung.num(p.Tarif_per_kWh) || def.tarif) : '<span class="muted">belum diisi</span>') + '</div>') + '</label>' +
    '<label class="fld lebar" id="fldAlasanJam"><span>Alasan jam nyala berbeda dari default (timer, sensor, dll.) <i class="wajib">*</i></span><input class="inp" name="Alasan_Jam_Nyala" value="' + esc(d.Alasan_Jam_Nyala) + '"' + dis + '></label></form>' +
    '<div class="fld" style="margin-top:6px"><span>Fasa panel</span><div class="seg" data-seg="Fase_Pilihan"><button type="button" data-v=""' + dis + '>Otomatis (ambang ' + fAngka(def.ambang, 0) + ' VA)</button><button type="button" data-v="1"' + dis + '>1 fasa</button><button type="button" data-v="3"' + dis + '>3 fasa</button></div><p class="bantu">Otomatis: kebutuhan di atas ambang memakai daftar 3 fasa. Pilih 1 atau 3 fasa bila kebutuhan lapangan / PLN setempat berbeda.</p></div></div>' +
    '<div class="card"><div class="card-h"><div><h3>Batas Aturan Daerah & kWh Meter</h3><p>' + (manual ? 'Isi bila ada Perda/Perbup. 0 atau kosong = tidak dibatasi.' : 'Diatur di data proyek (Ubah Proyek).') + '</p></div></div><div class="grid4">' +
    [['lampu', 'Maks. lampu/meter', 'Maks_Lampu_per_Meter'], ['w', 'Maks. daya real (W)', 'Maks_W_per_Meter'], ['va', 'Maks. VA/meter', 'Maks_VA_per_Meter']].map(function (x) { return '<label class="fld"><span>' + x[1] + '</span>' + (manual ? '<input class="inp" type="number" data-batas="' + x[0] + '" value="' + esc(d.batas[x[0]]) + '">' : '<div class="inp ro">' + (Hitung.num(p[x[2]]) ? fAngka(p[x[2]], 0) : '–') + '</div>') + '</label>'; }).join('') +
    '<label class="fld"><span>Sumber aturan</span>' + (manual ? '<input class="inp" id="sumberAturan" value="' + esc(d.sumber) + '" placeholder="Perbup …">' : '<div class="inp ro">' + esc(p.Sumber_Aturan_Daerah || '–') + '</div>') + '</label></div></div></div>' +

    '<div class="kol"><div class="card kartu-pln" id="kartuPln"></div><div class="g-2 g-2-tetap" id="statEnergi"></div>' +
    '<div class="card"><div class="card-h"><div><h3>Konsumsi Energi & Estimasi Biaya</h3></div></div><div class="g-2 g-2-tetap" id="konsumsi"></div></div>' +
    '<div class="card"><div class="card-h"><div><h3>Estimasi Biaya Penyambungan</h3><p>Isian manual (nilai dari PLN/vendor)</p></div>' + (boleh ? '<button class="btn ghost kecil" data-biaya-tambah>' + I('plus') + '</button>' : '') + '</div><div id="daftarBiaya"></div></div>' +
    (boleh && b ? '<button class="btn primary lebar-penuh" id="btnSimpanEn">' + I('check') + ' Simpan perhitungan panel</button>' : '') +
    '<div class="info-biru">' + I('alert') + ' Sistem menghasilkan usulan. Penetapan daya tersambung, golongan tarif, dan jenis kWh meter dilakukan oleh PLN.</div></div></div>';

  var segSet = function (nama, nilai) { $$('[data-seg="' + nama + '"] button', ctx.el).forEach(function (x) { x.classList.toggle('on', x.dataset.v === String(nilai)); }); };
  segSet('Metode_VA', d.Metode_VA); segSet('Fase_Pilihan', d.Fase_Pilihan || '');
  var simpanParam = function () { var o = nilaiForm($('#fEn', ctx.el)); Object.keys(o).forEach(function (k) { d[k] = o[k]; }); if (manual) $$('[data-batas]', ctx.el).forEach(function (x) { d.batas[x.dataset.batas] = x.value; }); var sa = $('#sumberAturan', ctx.el); if (sa) d.sumber = sa.value; };
  var baris = function () {
    var non = {}, sp = {}; d.nonaktif.forEach(function (k) { non[k] = 1; }); d.spare.forEach(function (k) { sp[k] = 1; });
    return auto.map(function (r) { var o = {}; for (var k in r) o[k] = r[k]; o.ikut = !non[r.kunci]; if (sp[r.kunci]) o.jenis = 'Spare'; return o; })
      .concat(d.tambahan.map(function (r, i) { return { kunci: 'manual-' + i, nama: r.nama, titik: Hitung.num(r.titik), lpt: +r.lpt || 1, w: Hitung.num(r.w), cos: 0, jenis: r.jenis === 'Spare' ? 'Spare' : 'Aktif', ikut: r.ikut !== false, otomatis: false, idx: i }; }));
  };
  var hitung = function () {
    simpanParam();
    var rows = baris(), par = Hitung.parEnergi({ Fase_Pilihan: d.Fase_Pilihan, Metode_VA: d.Metode_VA, Faktor_Daya: d.Faktor_Daya, 'Margin_%': d['Margin_%'], Faktor_VA: d.Faktor_VA, Faktor_Kebutuhan: d.Faktor_Kebutuhan, Jam_Nyala_jam: d.Jam_Nyala_jam }, def,
      manual ? { Tarif_per_kWh: d.tarif, Maks_Lampu_per_Meter: d.batas.lampu, Maks_W_per_Meter: d.batas.w, Maks_VA_per_Meter: d.batas.va } : p);
    var r = Hitung.dayaPln(rows, par, ref.std);
    $$('[data-m]', ctx.el).forEach(function (x) { x.hidden = x.dataset.m.split(' ').indexOf(d.Metode_VA) === -1; });
    $('#fldAlasanJam', ctx.el).hidden = d.Jam_Nyala_jam === '' || +d.Jam_Nyala_jam === def.jam || manual;
    $('#tbRangkaian', ctx.el).innerHTML = rows.length ? rows.map(function (x, i) {
      var sub = x.titik * x.lpt * x.w;
      return '<tr class="' + (x.ikut ? '' : 'mati') + '"><td><input type="checkbox" class="cek-ikut" data-k="' + esc(x.kunci) + '"' + (x.ikut ? ' checked' : '') + dis + '></td>' +
        (x.otomatis ? '<td><b>' + esc(x.nama) + '</b><div class="muted kecil">dari survei</div></td><td class="r">' + x.titik + '</td><td>' + (x.lpt === 2 ? 'Double (2)' : 'Single (1)') + '</td><td class="r">' + (x.w ? fAngka(x.w) : '<span style="color:var(--danger)">?</span>') + '</td>'
          : '<td><input class="inp kecil" data-t="nama" data-i="' + x.idx + '" value="' + esc(x.nama) + '"' + dis + '></td><td class="r"><input class="inp kecil r" type="number" min="0" data-t="titik" data-i="' + x.idx + '" value="' + esc(x.titik) + '"' + dis + '></td><td><select class="inp kecil" data-t="lpt" data-i="' + x.idx + '"' + dis + '>' + opsiSelect([{ v: 1, t: 'Single (1)' }, { v: 2, t: 'Double (2)' }], x.lpt) + '</select></td><td class="r"><input class="inp kecil r" type="number" min="0" data-t="w" data-i="' + x.idx + '" value="' + esc(x.w) + '"' + dis + '></td>') +
        '<td><select class="inp kecil" data-jenis="' + esc(x.kunci) + '"' + dis + '>' + opsiSelect(['Aktif', 'Spare'], x.jenis) + '</select></td><td class="r"><b>' + fAngka(sub, 0) + ' W</b></td><td>' + (!x.otomatis && boleh ? '<button class="ikon-btn" data-hapus-baris="' + x.idx + '" title="Hapus">' + I('trash') + '</button>' : '') + '</td></tr>';
    }).join('') : '<tr><td colspan="8" class="muted">Belum ada tiang yang terhubung ke panel ini.</td></tr>';
    var alt = r.alternatif ? 'Alternatif daya berikutnya (' + r.fase + ' fasa): ' + fVA(r.alternatif) : 'Tidak ada daya standar lebih besar di daftar ' + (r.fase || '') + ' fasa';
    $('#kartuPln', ctx.el).innerHTML = '<small class="eyebrow">Usulan daya standar PLN</small><div class="besar">' + (r.diajukan ? fAngka(r.diajukan, 0) + ' VA' : '–') + (r.fase ? ' <span class="badge solid">' + r.fase + ' fasa' + (r.faseMode === 'manual' ? ' · dipilih' : '') + '</span>' : '') + '</div><p>' + (r.diajukan ? alt : 'Belum bisa ditentukan') + '</p>' +
      (r.peringatan.length ? '<div class="peringatan">' + r.peringatan.map(function (w) { return '<div>' + I('alert') + ' ' + esc(w) + '</div>'; }).join('') + '</div>' : '');
    var sk = function (l, n) { return '<div class="card nilai-sim"><small>' + l + '</small><b>' + n + '</b></div>'; };
    $('#statEnergi', ctx.el).innerHTML = sk('Total lampu', fAngka(r.totalLampu, 0) + ' <em>lampu (' + fAngka(r.totalTitik, 0) + ' titik)</em>') + sk('Daya terpasang', fAngka(r.real / 1000, 2) + ' <em>kW</em>') +
      sk('Daya semu kebutuhan', fAngka(r.keb, 0) + ' <em>VA</em>') + sk('Usulan kWh meter', fAngka(r.kwhMeter, 0) + ' <em>unit</em>');
    var kk = function (l, n, hijau) { return '<div class="kotak' + (hijau ? ' hijau' : '') + '"><small>' + l + '</small><b>' + n + '</b></div>'; };
    $('#konsumsi', ctx.el).innerHTML = kk('kWh per hari', fAngka(r.kwhHari) + ' kWh') + kk('kWh per bulan', fAngka(r.kwhBulan, 0) + ' kWh') + kk('kWh per tahun', fAngka(r.kwhTahun, 0) + ' kWh') + kk('Estimasi biaya/bulan', r.biayaBulan == null ? 'isi tarif' : fRp(r.biayaBulan), true) +
      (r.lampuSpare ? '<p class="muted kecil" style="grid-column:1/-1;margin:0">' + r.lampuSpare + ' lampu spare ikut dihitung di VA dan kWh meter, tetapi tidak di konsumsi energi.</p>' : '');
    var tot = d.biaya.reduce(function (a, x) { return a + Hitung.num(x.nilai); }, 0);
    $('#daftarBiaya', ctx.el).innerHTML = d.biaya.map(function (x, i) { return '<div class="baris-biaya"><input class="inp" data-bn="' + i + '" value="' + esc(x.nama) + '"' + dis + '><input class="inp r" type="number" min="0" data-bv="' + i + '" value="' + esc(x.nilai) + '"' + dis + '></div>'; }).join('') + '<div class="total-biaya"><span>Total estimasi penyambungan</span><b>' + fRp(tot) + '</b></div>';
    return r;
  };
  hitung();
  var ulang = debounce(hitung, 80);
  ctx.el.addEventListener('input', function (e) {
    var t = e.target;
    if (t.dataset.t) { var x = d.tambahan[+t.dataset.i]; x[t.dataset.t] = t.dataset.t === 'nama' ? t.value : t.value; return ulang(); }
    if (t.dataset.bn !== undefined) { d.biaya[+t.dataset.bn].nama = t.value; return; }
    if (t.dataset.bv !== undefined) { d.biaya[+t.dataset.bv].nilai = t.value; return ulang(); }
    ulang();
  });
  ctx.el.addEventListener('change', function (e) {
    var t = e.target;
    if (t.classList.contains('cek-ikut')) { var k = t.dataset.k; if (/^manual-/.test(k)) d.tambahan[+k.split('-')[1]].ikut = t.checked; else { d.nonaktif = d.nonaktif.filter(function (x) { return x !== k; }); if (!t.checked) d.nonaktif.push(k); } return hitung(); }
    if (t.dataset.jenis) { var kj = t.dataset.jenis; if (/^manual-/.test(kj)) d.tambahan[+kj.split('-')[1]].jenis = t.value; else { d.spare = d.spare.filter(function (x) { return x !== kj; }); if (t.value === 'Spare') d.spare.push(kj); } return hitung(); }
    if (t.dataset.t === 'lpt') { d.tambahan[+t.dataset.i].lpt = +t.value; return hitung(); }
  });
  ctx.el.addEventListener('click', function (e) {
    var sb = e.target.closest('[data-seg] button'); if (sb && boleh) { d[sb.parentNode.dataset.seg] = sb.dataset.v; segSet(sb.parentNode.dataset.seg, sb.dataset.v); return hitung(); }
    if (e.target.closest('[data-tambah]')) { d.tambahan.push({ nama: 'Rangkaian ' + (d.tambahan.length + 1), titik: 1, lpt: 1, w: 0, jenis: 'Aktif', ikut: true }); return hitung(); }
    var hb = e.target.closest('[data-hapus-baris]'); if (hb) { d.tambahan.splice(+hb.dataset.hapusBaris, 1); return hitung(); }
    if (e.target.closest('[data-biaya-tambah]')) { d.biaya.push({ nama: 'Biaya lain', nilai: 0 }); return hitung(); }
    if (e.target.closest('#btnSimpanEn')) {
      var btn = $('#btnSimpanEn', ctx.el); simpanParam(); btn.classList.add('sibuk');
      T('energi.save', { ID_Proyek: p.ID_Proyek, ID_Panel: idPanel, Metode_VA: d.Metode_VA, Faktor_Daya: d.Faktor_Daya, 'Margin_%': d['Margin_%'], Faktor_VA: d.Faktor_VA, Faktor_Kebutuhan: d.Faktor_Kebutuhan, Jam_Nyala_jam: d.Jam_Nyala_jam, Alasan_Jam_Nyala: d.Alasan_Jam_Nyala, Fase_Pilihan: d.Fase_Pilihan,
        Baris: { nonaktif: d.nonaktif, spare: d.spare, tambahan: d.tambahan }, Biaya: d.biaya.filter(function (x) { return x.nama; }) }, { sesudah: [['proyek.get', { id: p.ID_Proyek }]] })
        .then(function (r) { st.draf = null; toast('Panel disimpan: ' + fVA(r.diajukan) + ' · ' + r.fase + ' fasa.'); Router.muatUlang(); }, galatKeToast).then(function () { btn.classList.remove('sibuk'); });
    }
  });
  var pp = $('#pilPanel', ctx.el); if (pp) pp.addEventListener('change', function () { st.draf = null; location.hash = '#/energi/' + encodeURIComponent(p.ID_Proyek) + '?panel=' + encodeURIComponent(this.value); });
  void pnlAktif;
}

/* ================= DOKUMEN PENGAJUAN PLN (cetak per panel) ================= */
Router.daftar('pln', {
  judul: 'Dokumen Pengajuan PLN', peran: ['SA', 'AD', 'MP', 'AP'],
  muat: function (c) { return c.args && c.args[0] ? [['proyek.get', { id: c.args[0] }]] : []; },
  render: function (ctx) {
    var id = ctx.args[0], idPanel = ctx.args[1]; if (!id) { location.replace('#/energi'); return; }
    return ambilProyek(id).then(function (b) {
      if (ctx.basi()) return;
      var p = b.proyek, h = hitungBundle(b), set = Sesi.setelan(), e = b.energi.filter(function (x) { return x.ID_Panel === idPanel; })[0];
      var pnl = b.titik.filter(function (t) { return t.ID_Titik === idPanel; })[0];
      if (!pnl) { ctx.el.innerHTML = kosongHtml('Panel tidak ditemukan', '', '<a class="btn outline" href="#/energi/' + encodeURIComponent(id) + '">Kembali</a>'); return; }
      var rows = Hitung.barisPanel(Hitung.barisEnergi(b.ruas, b.titik, refData(b).katalog)[idPanel] || [], e || {});
      var r = Hitung.dayaPln(rows, Hitung.parEnergi(e || {}, defEnergi(), p), refData(b).std);
      var biaya = []; try { biaya = JSON.parse((e && e.Biaya_Penyambungan_Rincian) || '[]'); } catch (x) { }
      var noPnl = (h.titik[idPanel] || {}).No_Tiang || '?';
      ctx.el.innerHTML = '<div class="lap-toolbar"><a class="btn ghost" href="#/energi/' + encodeURIComponent(id) + '?panel=' + encodeURIComponent(idPanel) + '">' + I('chev-left') + ' Kembali</a><button class="btn primary" onclick="window.print()">' + I('printer') + ' Cetak / Simpan PDF</button></div>' +
        (!e ? '<div class="banner">' + I('alert') + ' Panel ini belum disimpan di halaman Energi. Angka di bawah memakai nilai default.</div>' : '') +
        '<div class="lap"><div class="lap-kop">' + (set.logoUrl ? '<img src="' + esc(set.logoUrl) + '" alt="">' : '') + '<div><b>' + esc(set.namaPerusahaan) + '</b><div class="muted kecil">' + esc(set.alamat || '') + '</div></div></div>' +
        '<h2 class="lap-judul">Usulan Penyambungan Daya PLN · Panel KWH ' + esc(noPnl) + '</h2>' +
        '<table class="tbl identitas"><tbody><tr><td>Proyek</td><td>' + esc(p.Nama_Proyek) + '</td></tr><tr><td>Lokasi</td><td>' + esc(p.Lokasi || '-') + '</td></tr><tr><td>Penyelenggara PJU</td><td>' + esc(p.Penyelenggara || '-') + '</td></tr><tr><td>Koordinat panel</td><td class="mono">' + Hitung.num(pnl.Latitude).toFixed(6) + ', ' + Hitung.num(pnl.Longitude).toFixed(6) + '</td></tr><tr><td>Golongan tarif (usulan)</td><td>' + esc(p.Golongan_Tarif || 'P-3/TR') + '</td></tr><tr><td>Ruas dilayani</td><td>' + esc(((e && e.ID_Ruas_Terkait) || '').split(', ').map(function (idr) { var rr = b.ruas.filter(function (x) { return x.ID_Ruas === idr; })[0]; return rr ? rr.Nama_Jalan : ''; }).filter(String).join(', ') || '-') + '</td></tr></tbody></table>' +
        '<h3>Rincian beban</h3><table class="tbl"><thead><tr><th>Rangkaian</th><th class="r">Titik</th><th class="r">Lampu</th><th class="r">W/lampu</th><th>Jenis</th><th class="r">Daya real</th></tr></thead><tbody>' +
        r.baris.filter(function (x) { return x.ikut; }).map(function (x) { return '<tr><td>' + esc(x.nama) + '</td><td class="r">' + x.titik + '</td><td class="r">' + x.lampu + '</td><td class="r">' + fAngka(x.w) + '</td><td>' + x.jenis + '</td><td class="r">' + fAngka(x.real, 0) + ' W</td></tr>'; }).join('') +
        '<tr class="sub"><td>Total</td><td class="r">' + r.totalTitik + '</td><td class="r">' + r.totalLampu + '</td><td></td><td></td><td class="r">' + fAngka(r.real, 0) + ' W</td></tr></tbody></table>' +
        '<h3>Perhitungan daya</h3><table class="tbl identitas"><tbody><tr><td>Metode</td><td>' + ({ cos_margin: 'Daya real / cos φ + margin', faktor: 'Daya real × faktor', cos: 'Daya real / cos φ' }[(e && e.Metode_VA) || defEnergi().metode]) + '</td></tr><tr><td>Daya semu</td><td>' + fAngka(r.semu, 0) + ' VA</td></tr><tr><td>Kebutuhan</td><td><b>' + fAngka(r.keb, 0) + ' VA</b></td></tr>' +
        '<tr><td>Daya diajukan</td><td><b>' + fVA(r.diajukan) + ' · ' + (r.fase || '-') + ' fasa</b>' + (r.faseMode === 'manual' ? ' (fasa dipilih)' : '') + '</td></tr><tr><td>Alternatif</td><td>' + fVA(r.alternatif) + '</td></tr><tr><td>Usulan kWh meter</td><td>' + r.kwhMeter + ' unit</td></tr>' +
        '<tr><td>Energi</td><td>' + fAngka(r.kwhHari) + ' kWh/hari · ' + fAngka(r.kwhBulan, 0) + ' kWh/bulan · ' + fAngka(r.kwhTahun, 0) + ' kWh/tahun</td></tr>' + (r.biayaBulan != null ? '<tr><td>Estimasi rekening</td><td>' + fRp(r.biayaBulan) + ' / bulan</td></tr>' : '') + '</tbody></table>' +
        (biaya.length ? '<h3>Estimasi biaya penyambungan</h3><table class="tbl"><tbody>' + biaya.map(function (x) { return '<tr><td>' + esc(x.nama) + '</td><td class="r">' + fRp(x.nilai) + '</td></tr>'; }).join('') + '<tr class="sub"><td>Total</td><td class="r">' + fRp(biaya.reduce(function (a, x) { return a + Hitung.num(x.nilai); }, 0)) + '</td></tr></tbody></table>' : '') +
        (r.peringatan.length ? '<p class="kecil" style="color:#B45309">' + r.peringatan.map(esc).join('<br>') + '</p>' : '') +
        '<p class="muted kecil">Dokumen ini usulan teknis. Penetapan daya tersambung, golongan tarif, dan jenis kWh meter dilakukan oleh PLN. Dihitung ' + fTgl((e && e.Dihitung_Pada) || tglLokal(), 1) + '.</p>' +
        '<div class="lap-ttd"><div><small>Disusun oleh</small><div class="ttd-ruang"></div><b>' + esc(Sesi.me.nama) + '</b></div><div><small>Mengetahui, Manajer Proyek</small><div class="ttd-ruang"></div><b>' + esc(namaOrang(b, p.Manajer_Proyek)) + '</b></div></div></div>';
    });
  }
});

/* ================= KATALOG LAMPU ================= */
Router.daftar('katalog', {
  judul: 'Katalog Lampu', kerangka: 'tabel', peran: ['SA', 'AD', 'AP', 'MP'],
  muat: function () { return [['auth.boot', {}]]; },
  render: function (ctx) {
    return Q('auth.boot', {}).then(function (bt) {
      if (ctx.basi()) return;
      Sesi.terapkanBoot(bt);
      var kat = (bt.ref && bt.ref.katalog) || [], boleh = Sesi.peran('SA', 'AD', 'AP'), cari = String(ctx.st.cari || '').toLowerCase();
      var f = kat.filter(function (k) { return !cari || JSON.stringify(k).toLowerCase().indexOf(cari) > -1; });
      ctx.el.innerHTML = '<div class="hal-h"><div><h1>Katalog Lampu</h1><p>Sumber tunggal daya, fluks, faktor daya, dan file fotometri. Perubahan menghitung ulang proyek yang belum disetujui.</p></div>' + (boleh ? '<button class="btn primary" data-baru>' + I('plus') + ' Tambah Lampu</button>' : '') + '</div>' +
        '<div class="toolbar"><div class="inp-ikon cari">' + I('search') + '<input id="cariKat" placeholder="Cari merek, tipe…" value="' + esc(ctx.st.cari || '') + '"></div></div>' +
        (f.length ? '<div class="card" style="padding:0"><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Lampu</th><th class="r">Daya</th><th class="r">Fluks</th><th class="r">Efikasi</th><th class="r">cos φ</th><th class="r">UF</th><th>Redup</th><th>Fotometri</th><th>Status</th><th></th></tr></thead><tbody>' +
          f.map(function (k) { return '<tr><td><b>' + esc((k.Merek ? k.Merek + ' ' : '') + k.Tipe) + '</b><div class="muted kecil mono">' + esc(k.ID_Lampu) + '</div></td><td class="r">' + fAngka(k.Daya_Sistem_W) + ' W</td><td class="r">' + (k.Fluks_lm ? fAngka(k.Fluks_lm, 0) + ' lm' : '–') + '</td><td class="r">' + (k.Efikasi_lm_W ? fAngka(k.Efikasi_lm_W) : '–') + '</td><td class="r">' + (k.Faktor_Daya || '–') + '</td><td class="r">' + (k.UF || '–') + '</td><td class="kecil">' + esc(k.Mode_Redup || '–') + '</td><td>' + (k.File_IES_ID ? '<span class="badge b-hijau">' + I('file') + esc(k.Sumber_Fotometri) + '</span>' : '<span class="badge b-abu">Datasheet</span>') + '</td><td>' + (k.Aktif === 'Tidak' ? '<span class="badge b-abu">Nonaktif</span>' : '<span class="badge b-hijau">Aktif</span>') + '</td><td>' + (boleh ? '<div class="toolbar" style="flex-wrap:nowrap"><button class="ikon-btn" data-ubah="' + esc(k.ID_Lampu) + '" title="Ubah">' + I('edit') + '</button><button class="ikon-btn" data-ies="' + esc(k.ID_Lampu) + '" title="Unggah IES/LDT">' + I('download') + '</button></div>' : '') + '</td></tr>'; }).join('') + '</tbody></table></div></div>'
          : kosongHtml(kat.length ? 'Tidak ada yang cocok' : 'Katalog masih kosong', kat.length ? 'Ubah kata pencarian.' : 'Tambahkan lampu yang dipakai proyek: daya sistem, fluks, faktor daya, dan bila ada file IES/LDT dari pabrikan.', boleh && !kat.length ? '<button class="btn primary" data-baru>' + I('plus') + ' Tambah Lampu</button>' : ''));
      $('#cariKat', ctx.el).addEventListener('input', debounce(function () { ctx.st.cari = this.value; Router.tampilkan({ diam: true }); }, 250));
      ctx.el.addEventListener('click', function (e) {
        if (e.target.closest('[data-baru]')) return formLampu({});
        var u = e.target.closest('[data-ubah]'); if (u) return formLampu(kat.filter(function (k) { return k.ID_Lampu === u.dataset.ubah; })[0]);
        var ie = e.target.closest('[data-ies]'); if (ie) return unggahIes(ie.dataset.ies);
      });
    });
  }
});
function formLampu(k) {
  var baru = !k.ID_Lampu;
  modal({ judul: baru ? 'Tambah Lampu' : 'Ubah Lampu', lebar: true,
    isi: '<form id="fLmp"><div class="grid2"><label class="fld"><span>Merek</span><input class="inp" name="Merek" value="' + esc(k.Merek) + '"></label><label class="fld"><span>Tipe <i class="wajib">*</i></span><input class="inp" name="Tipe" value="' + esc(k.Tipe) + '" placeholder="mis. BRP372 LED 90W"></label></div>' +
      '<div class="grid3"><label class="fld"><span>Daya sistem <i class="wajib">*</i></span><div class="inp-sat"><input class="inp" type="number" step="0.1" name="Daya_Sistem_W" value="' + esc(k.Daya_Sistem_W) + '"><b>W</b></div></label><label class="fld"><span>Fluks</span><div class="inp-sat"><input class="inp" type="number" name="Fluks_lm" value="' + esc(k.Fluks_lm) + '"><b>lm</b></div></label><label class="fld"><span>Faktor daya (cos φ)</span><input class="inp" type="number" step="0.01" min="0.5" max="1" name="Faktor_Daya" value="' + esc(k.Faktor_Daya) + '"></label></div>' +
      '<div class="grid3"><label class="fld"><span>UF (diisi Ahli Penerangan)</span><input class="inp" type="number" step="0.01" min="0" max="1" name="UF" value="' + esc(k.UF) + '"></label><label class="fld"><span>Sumber fotometri</span><select class="inp" name="Sumber_Fotometri">' + opsiSelect(['Datasheet', 'IES', 'LDT'], k.Sumber_Fotometri || 'Datasheet') + '</select></label><label class="fld"><span>Status</span><select class="inp" name="Aktif">' + opsiSelect([{ v: 'Ya', t: 'Aktif' }, { v: 'Tidak', t: 'Nonaktif' }], k.Aktif || 'Ya') + '</select></label></div>' +
      '<label class="fld"><span>Mode redup (opsional)</span><input class="inp" name="Mode_Redup" value="' + esc(k.Mode_Redup) + '" placeholder="18-22:1; 22-5:0,5; 5-6:1"><small class="bantu">Jam-jam:faktor daya. Dipakai untuk jam nyala efektif (kWh). Kosong = nyala penuh sesuai jam default.</small></label>' +
      '<label class="fld"><span>Tautan datasheet (https://)</span><input class="inp" name="Datasheet_URL" value="' + esc(k.Datasheet_URL) + '"></label></form>',
    tombol: [{ teks: 'Batal', kelas: 'ghost' }, { teks: I('check') + ' Simpan', kelas: 'primary', aksi: function (t2, el) {
      var v = nilaiForm($('#fLmp', el)); v.ID_Lampu = k.ID_Lampu || '';
      return T('katalog.save', v, { sesudah: [['auth.boot', {}]], lengkap: true }).then(function (r) { if (r.sesudah && r.sesudah[0] && r.sesudah[0].ok) Sesi.terapkanBoot(r.sesudah[0].data); toast(baru ? 'Lampu ditambahkan.' : 'Lampu disimpan. Proyek yang memakai lampu ini dihitung ulang.'); Router.muatUlang(); });
    } }] });
}
function unggahIes(id) {
  var inp = document.createElement('input'); inp.type = 'file'; inp.accept = '.ies,.IES,.ldt,.LDT';
  inp.onchange = function () {
    var f = inp.files[0]; if (!f) return;
    if (f.size > 400000) return toast('File terlalu besar (maks. ±400 KB).', 'error');
    f.text().then(function (isi) {
      var info; try { var x = Fotometri.baca(isi, f.name); info = x.format + ' · ' + x.V.length + ' sudut vertikal × ' + x.H.length + ' bidang C' + (x.lumen ? ' · ' + fAngka(x.lumen, 0) + ' lm' : '') + (x.watt ? ' · ' + fAngka(x.watt) + ' W' : ''); } catch (e) { return toast('File tidak terbaca: ' + e.message, 'error'); }
      modal({ judul: 'Unggah ' + esc(f.name) + '?', isi: '<p>' + esc(info) + '</p><p class="muted kecil">File disimpan di folder Drive "Katalog Fotometri" dan dipakai untuk grid IES di halaman Simulasi.</p>',
        tombol: [{ teks: 'Batal', kelas: 'ghost' }, { teks: I('check') + ' Unggah', kelas: 'primary', aksi: function () { return T('katalog.uploadIes', { id: id, nama: f.name, isi: isi }, { sesudah: [['auth.boot', {}]], lengkap: true }).then(function (r) { if (r.sesudah && r.sesudah[0] && r.sesudah[0].ok) Sesi.terapkanBoot(r.sesudah[0].data); toast('File fotometri diunggah.'); Router.muatUlang(); }); } }] });
    });
  };
  inp.click();
}
