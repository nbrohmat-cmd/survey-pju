/* hal-utama.js — Dashboard, Daftar & Detail Proyek, Kelola Pengguna, Pengaturan & Log (+ migrasi), Akun, Verifikasi QR. */
'use strict';

/* ---------- pembantu umum halaman */
function ilusLampu() { return '<svg class="ilus" viewBox="0 0 60 80"><path d="M30 78V22M30 22c0-10 8-14 18-14h4"/><path d="M48 4h10v8H48z"/><path d="M20 78h20"/><path d="M53 13l-3 6M57 13l2 6" stroke-dasharray="2 3"/></svg>'; }
function kosongHtml(judul, pesan, cta) { return '<div class="card kosong">' + ilusLampu() + '<h3>' + judul + '</h3><p style="margin:0">' + pesan + '</p>' + (cta || '') + '</div>'; }
function proyekTerakhir(id) { var k = 'pju_proyek_' + Sesi.uid(); if (id) { try { localStorage.setItem(k, id); } catch (e) { } return id; } try { return localStorage.getItem(k) || ''; } catch (e) { return ''; } }
function daftarProyekBoot() { return (Sesi.boot && Sesi.boot.proyek) || []; }
/** Halaman berlingkup proyek tanpa ID → arahkan ke proyek terakhir, atau tampilkan pemilih */
function pastikanProyek(ctx, rute) {
  var id = ctx.args[0];
  if (id) { proyekTerakhir(id); return id; }
  var akhir = proyekTerakhir(), ada = daftarProyekBoot().some(function (p) { return p.id === akhir; });
  if (akhir && ada) { location.replace('#/' + rute + '/' + encodeURIComponent(akhir)); return null; }
  var dp = daftarProyekBoot();
  ctx.el.innerHTML = '<div class="hal-h"><div><h1>Pilih Proyek</h1><p>Pilih proyek yang ingin dibuka.</p></div></div>' + (dp.length ? '<div class="g-kartu">' + dp.map(function (p) {
    return '<a class="card hover kartu-proyek" href="#/' + rute + '/' + encodeURIComponent(p.id) + '"><div class="atas"><h3>' + esc(p.nama) + '</h3>' + badgeStatus(p.status) + '</div><div class="muted kecil">' + esc(p.id) + '</div></a>';
  }).join('') + '</div>' : kosongHtml('Belum ada proyek', Sesi.peran('SA', 'AD') ? 'Buat proyek baru terlebih dahulu.' : 'Anda belum ditugaskan pada proyek mana pun.', Sesi.peran('SA', 'AD') ? '<a class="btn primary" href="#/proyek">' + I('plus') + ' Proyek Baru</a>' : ''));
  return null;
}
function hitungBundle(b) { return Hitung.proyek(b.proyek, b.ruas, b.titik, Sesi.setelan()); }
function namaOrang(b, e) { e = String(e || '').toLowerCase(); return (b && b.nama && b.nama[e]) || e || '-'; }
function opsiSelect(arr, nilai, kosong) { return (kosong !== undefined ? '<option value="">' + esc(kosong) + '</option>' : '') + arr.map(function (x) { var v = typeof x === 'object' ? x.v : x, t = typeof x === 'object' ? x.t : x; return '<option value="' + esc(v) + '"' + (String(v) === String(nilai) ? ' selected' : '') + '>' + esc(t) + '</option>'; }).join(''); }
function petaBersih(ctx, map) { ctx.bersih(function () { try { map.remove(); } catch (e) { } }); }

/* ---------- grafik SVG ringan (tanpa pustaka) */
function grafikGaris(data) {
  var W = 520, H = 170, pad = 24, n = data.length, mx = Math.max(1, Math.max.apply(null, data.map(function (d) { return d.n; })));
  if (!n) return '<p class="muted">Belum ada data.</p>';
  var x = function (i) { return pad + (W - pad * 2) * (n === 1 ? .5 : i / (n - 1)); }, y = function (v) { return H - pad - (H - pad * 2) * v / mx; };
  var pts = data.map(function (d, i) { return x(i).toFixed(1) + ',' + y(d.n).toFixed(1); });
  var area = 'M' + x(0) + ',' + (H - pad) + ' L' + pts.join(' L') + ' L' + x(n - 1) + ',' + (H - pad) + ' Z';
  var grid = [0, .5, 1].map(function (f) { var yy = y(mx * f); return '<line x1="' + pad + '" x2="' + (W - pad) + '" y1="' + yy + '" y2="' + yy + '" stroke="#E5E7EB" stroke-dasharray="4 4"/><text x="0" y="' + (yy + 4) + '">' + Math.round(mx * f) + '</text>'; }).join('');
  var titik = data.map(function (d, i) { return '<circle cx="' + x(i) + '" cy="' + y(d.n) + '" r="' + (d.n ? 3 : 0) + '" fill="#2E7D32"><title>' + fTgl(d.tgl) + ': ' + d.n + ' titik</title></circle>'; }).join('');
  return '<div class="grafik"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Grafik titik per hari"><defs><linearGradient id="gg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2E7D32" stop-opacity=".25"/><stop offset="1" stop-color="#2E7D32" stop-opacity="0"/></linearGradient></defs>' + grid + '<path d="' + area + '" fill="url(#gg)"/><polyline points="' + pts.join(' ') + '" fill="none" stroke="#2E7D32" stroke-width="2.5" stroke-linejoin="round"/>' + titik + '<text x="' + pad + '" y="' + (H - 4) + '">' + fTgl(data[0].tgl) + '</text><text x="' + (W - pad) + '" y="' + (H - 4) + '" text-anchor="end">' + fTgl(data[n - 1].tgl) + '</text></svg></div>';
}
function barBaris(label, nilai, maks, teks, kelas) { var pct = maks > 0 ? Math.min(100, nilai / maks * 100) : 0; return '<div class="bar-row"><div class="lbl"><span>' + label + '</span><span class="muted num">' + teks + '</span></div><div class="bar"><i class="' + (kelas || '') + '" style="width:' + pct.toFixed(1) + '%"></i></div></div>'; }

/* ================= DASHBOARD ================= */
function filterDash(st) {
  var hari = +(st.rentang || 30), s = new Date(), d = new Date(Date.now() - (hari - 1) * 86400000);
  return { dari: tglLokal(d), sampai: tglLokal(s), proyek: st.proyek || '', status: st.status || '', pelaksana: st.pelaksana || '' };
}
Router.daftar('dashboard', {
  judul: 'Dashboard', kerangka: 'dash',
  muat: function (c) { var st = HST.dashboard || {}; return [['dash.data', filterDash(st)]]; },
  render: function (ctx) {
    var st = ctx.st; st.rentang = st.rentang || '30';
    return Promise.all([Q('dash.data', filterDash(st)), Offline.jumlah()]).then(function (h) {
      if (ctx.basi()) return;
      var d = h[0], nOff = h[1], k = d.kartu, me = Sesi.me, b = Sesi.boot || {};
      var jam = new Date().getHours(), salam = jam < 11 ? 'Selamat Pagi' : jam < 15 ? 'Selamat Siang' : jam < 19 ? 'Selamat Sore' : 'Selamat Malam';
      var opsiPr = daftarProyekBoot().map(function (p) { return { v: p.id, t: p.nama }; });
      var pel = (b.pelaksana || []).map(function (p) { return { v: p.email, t: p.nama }; });
      ctx.el.innerHTML =
        '<div class="hal-h"><div><h1>' + salam + ', ' + esc(String(me.nama).split(' ')[0]) + '</h1><p>Ringkasan progres survey PJU, status lapangan, dan validasi titik tiang.</p></div>' +
        '<span class="badge b-abu" style="padding:8px 12px">' + I('calendar') + ' ' + fTgl(d.rentang.dari) + ' – ' + fTgl(d.rentang.sampai) + '</span></div>' +
        '<form class="card filterbar" id="fDash">' +
        '<label class="fld"><span>Rentang tanggal</span><select class="inp" name="rentang">' + opsiSelect([{ v: '7', t: '7 Hari Terakhir' }, { v: '30', t: '30 Hari Terakhir' }, { v: '90', t: '90 Hari Terakhir' }], st.rentang) + '</select></label>' +
        '<label class="fld"><span>Proyek</span><select class="inp" name="proyek">' + opsiSelect(opsiPr, st.proyek, 'Semua Proyek (' + opsiPr.length + ')') + '</select></label>' +
        '<label class="fld"><span>Status</span><select class="inp" name="status">' + opsiSelect(['Draft', 'Survey', 'Simulasi', 'Diajukan', 'Revisi', 'Disetujui', 'Terkunci'], st.status, 'Semua Status') + '</select></label>' +
        (pel.length ? '<label class="fld"><span>Pelaksana</span><select class="inp" name="pelaksana">' + opsiSelect(pel, st.pelaksana, 'Semua Pelaksana') + '</select></label>' : '<div></div>') +
        '<button class="btn primary" type="submit">' + I('filter') + ' Terapkan</button></form>' +
        '<div class="stat-row">' +
        statKartu('folder', 'Proyek Aktif', fAngka(k.proyekAktif, 0)) + statKartu('pin-plus', 'Titik Hari Ini', fAngka(k.titikHariIni, 0)) +
        statKartu('review', 'Menunggu Persetujuan', fAngka(k.menunggu, 0), k.menunggu ? 'kuning' : '') + statKartu('cable', 'Total Kabel', fAngka(k.totalKabel, 0) + ' <em>m</em>') + '</div>' +
        '<div class="stat-row">' +
        statKartu('route', 'Total Panjang Jalur', fAngka(k.totalJarak, 0) + ' <em>m</em>', '', 1) + statKartu('zap', 'Jumlah Panel', fAngka(k.panel, 0), '', 1) +
        statKartu('lamp', 'Tiang Single / Double', fAngka(k.single, 0) + ' <em>/</em> ' + fAngka(k.double, 0), '', 1) + statKartu('lamp', 'Total Lampu', fAngka(k.lampu, 0), '', 1) + '</div>' +
        (k.simulasi ? '<div class="stat-row">' + statKartu('sun', 'Simulasi Lulus / Estimasi', fAngka(k.simulasi.lulus, 0) + (k.simulasi.perluVerif ? ' <em>(' + k.simulasi.perluVerif + ' belum diverifikasi)</em>' : ''), '', 1) +
          statKartu('alert', 'Simulasi Tidak Lulus / Perlu IES', fAngka(k.simulasi.tidakLulus, 0) + ' <em>/</em> ' + fAngka(k.simulasi.perluIes, 0), k.simulasi.tidakLulus ? 'merah' : '', 1) +
          statKartu('zap', 'Daya PLN Diajukan', fAngka(k.energi.va / 1000, 1) + ' <em>kVA · ' + k.energi.panel + ' panel</em>', '', 1) +
          statKartu('activity', 'Energi / Bulan', fAngka(k.energi.kwhBulan, 0) + ' <em>kWh' + (k.energi.biayaBulan ? ' · Rp ' + fAngka(k.energi.biayaBulan / 1e6, 1) + ' jt' : '') + '</em>', '', 1) + '</div>' : '') +
        '<div class="g-dash"><div class="card"><div class="card-h"><div><h3>Lokasi Pekerjaan</h3><p>Penanda proyek berdasarkan status survey. Klik untuk membuka layout.</p></div></div>' +
        '<div class="legenda">' + ['Survey', 'Simulasi', 'Diajukan', 'Revisi', 'Disetujui'].map(function (s) { return '<span class="badge st-' + s + '">' + s + '</span>'; }).join('') + '</div><div class="peta-kecil" id="petaDash"></div></div>' +
        '<div class="card"><div class="card-h"><div><h3>Perlu Perhatian</h3><p>Temuan lapangan yang perlu tindak lanjut</p></div><span class="badge b-kuning">' + (d.perhatian.nLebih + d.perhatian.nGps + d.perhatian.nRevisi + nOff) + ' item</span></div><div class="daftar">' +
        perhatian('ruler', 'kuning', 'Bentang Melebihi Standar', d.perhatian.lebih.slice(0, 2).map(function (x) { return x.ruas + ' ' + x.bentang + ' (' + fM(x.jarak) + ')'; }).join(' • ') || 'Tidak ada', d.perhatian.nLebih, '#/tabel?masalah=1') +
        perhatian('gps-off', 'merah', 'Titik GPS Akurasi Rendah (>15 m)', d.perhatian.nGps ? 'Perlu pengambilan ulang' : 'Tidak ada', d.perhatian.nGps, '#/tabel?masalah=1') +
        perhatian('edit', 'oranye', 'Revisi Terbuka', d.perhatian.revisi.slice(0, 1).map(function (x) { return x.proyek + ' • ' + x.isi; }).join('') || 'Tidak ada', d.perhatian.nRevisi, d.perhatian.revisi[0] ? '#/review/' + encodeURIComponent(d.perhatian.revisi[0].idProyek) : '') +
        (d.perhatian.simulasi ? perhatian('sun', 'merah', 'Simulasi Belum Memenuhi', d.perhatian.simulasi.slice(0, 1).map(function (x) { return x.proyek + ' • ' + x.ruas + ' (' + x.status + ')'; }).join('') || 'Tidak ada', d.perhatian.nSimulasi, d.perhatian.simulasi[0] ? '#/simulasi/' + encodeURIComponent(d.perhatian.simulasi[0].idProyek) : '') : '') +
        perhatian('cloud-off', 'merah', 'Data Offline Belum Sinkron', nOff ? 'Tersimpan di HP ini, terkirim otomatis saat online' : 'Semua data sudah terkirim', nOff, '#/akun') +
        '</div></div></div>' +
        '<div class="g-3"><div class="card"><div class="card-h"><div><h3>Progres Titik per Proyek</h3><p>Tersurvey dibanding target</p></div></div><div style="display:grid;gap:14px">' +
        (d.progres.length ? d.progres.slice(0, 8).map(function (p) { return barBaris('<a href="#/proyek/' + encodeURIComponent(p.id) + '" style="color:inherit;text-decoration:none">' + esc(p.nama) + '</a>', p.titik, p.target || p.titik || 1, p.titik + ' / ' + (p.target || '–')); }).join('') : '<p class="muted">Belum ada proyek.</p>') + '</div></div>' +
        '<div class="card"><div class="card-h"><div><h3>Titik per Hari</h3><p>Rata-rata ' + fAngka(d.harian.reduce(function (a, x) { return a + x.n; }, 0) / Math.max(1, d.harian.length)) + ' titik/hari</p></div></div>' + grafikGaris(d.harian) + '</div>' +
        '<div class="card"><div class="card-h"><div><h3>Aktivitas Terbaru</h3></div></div><div class="daftar">' + (d.aktivitas.length ? d.aktivitas.slice(0, 6).map(aktivitasHtml).join('') : '<p class="muted">Belum ada aktivitas.</p>') + '</div></div></div>' +
        '<div class="g-2"><div class="card"><div class="card-h"><div><h3>Progres per Pelaksana</h3><p>Titik tersurvey pada periode terpilih</p></div></div><div style="display:grid;gap:14px">' +
        (d.perPelaksana.length ? d.perPelaksana.slice(0, 8).map(function (p, i, a) { return barBaris(esc(p.nama), p.titik, a[0].titik, p.titik + ' titik · ' + p.proyek + ' proyek'); }).join('') : '<p class="muted">Belum ada titik pada periode ini.</p>') + '</div></div>' +
        '<div class="card"><div class="card-h"><div><h3>Kebutuhan Kabel per Proyek</h3><p><span class="badge b-hijau">Kabel</span> <span class="badge b-abu">Jarak</span></p></div></div><div style="display:grid;gap:14px">' +
        (d.progres.length ? (function () { var mx = Math.max.apply(null, d.progres.map(function (p) { return p.kabel; }).concat([1])); return d.progres.slice(0, 8).map(function (p) { return '<div class="bar-row"><div class="lbl"><span>' + esc(p.nama) + '</span><span class="muted num">' + fM(p.jarak, 0) + ' → <b style="color:var(--primary-dark)">' + fM(p.kabel, 0) + '</b></span></div><div class="bar"><i style="width:' + (p.kabel / mx * 100).toFixed(1) + '%"></i><i class="b2" style="width:' + (p.jarak / mx * 100).toFixed(1) + '%"></i></div></div>'; }).join(''); })() : '<p class="muted">Belum ada data.</p>') + '</div></div></div>';

      $('#fDash', ctx.el).addEventListener('submit', function (e) { e.preventDefault(); Object.assign(st, nilaiForm(this)); Router.tampilkan({ diam: true, redup: true }); });
      ctx.nanti(function () {
        var map = Peta.buat($('#petaDash'), { toggle: false }); petaBersih(ctx, map);
        var pts = [];
        d.lokasi.forEach(function (p) {
          var m = L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', iconSize: null, html: '<div class="mk-proyek"><i style="background:' + (WARNA_STATUS[p.status] || '#666') + '"></i>' + esc(p.nama) + '</div>' }) }).addTo(map);
          m.on('click', function () { location.hash = '#/peta/' + encodeURIComponent(p.id); });
          pts.push([p.lat, p.lon]);
        });
        if (pts.length === 1) map.setView(pts[0], 15); else if (pts.length) map.fitBounds(pts, { padding: [60, 60], maxZoom: 16 });
        L.control.zoom({ position: 'bottomright' }).addTo(map);
      });
    });
  }
});
function statKartu(ik, label, nilai, warna, mini) { return '<div class="card stat' + (mini ? ' mini' : '') + '"><span class="ikon-bulat ' + (warna || '') + '">' + I(ik) + '</span><div><small>' + label + '</small><b>' + nilai + '</b></div></div>'; }
function perhatian(ik, w, judul, sub, n, href) { return '<a class="it" ' + (href ? 'href="' + href + '"' : '') + '><span class="ikon-bulat ' + w + '">' + I(ik) + '</span><div style="min-width:0"><b>' + judul + '</b><small>' + esc(sub) + '</small></div><span class="kanan" style="color:' + (n ? (w === 'kuning' ? '#B45309' : 'var(--danger)') : 'var(--muted)') + '">' + n + '</span></a>'; }
var LABEL_AKSI = { STATUS_SIMULASI: 'menyelesaikan survei (lanjut simulasi)', SIMPAN_SIMULASI: 'menyimpan simulasi pencahayaan', VERIFIKASI_SIMULASI: 'memverifikasi simulasi', BATAL_VERIFIKASI: 'membatalkan verifikasi simulasi', SIMPAN_ENERGI: 'menghitung daya PLN panel', TAMBAH_KATALOG: 'menambah lampu katalog', UBAH_KATALOG: 'mengubah lampu katalog', UNGGAH_IES: 'mengunggah file fotometri', TAMBAH_DOKUMEN: 'menambah data dukung', HAPUS_DOKUMEN: 'menghapus data dukung', MIGRASI_LAMPU: 'memigrasikan data lampu', HITUNG_ULANG_SIMULASI: 'menghitung ulang simulasi', TAMBAH_TITIK: 'menandai titik baru', UBAH_TITIK: 'mengubah titik', HAPUS_TITIK: 'menghapus titik', FOTO_TITIK: 'mengunggah foto tiang', BUAT_PROYEK: 'membuat proyek', UBAH_PROYEK: 'mengubah proyek', BUAT_RUAS: 'menambah ruas', UBAH_RUAS: 'mengubah ruas', HAPUS_RUAS: 'menghapus ruas', UBAH_PARAMETER: 'mengubah toleransi/jarak standar', STATUS_AJUKAN: 'mengajukan survey', STATUS_REVISI: 'meminta revisi', STATUS_SETUJUI: 'menyetujui survey', STATUS_KUNCI: 'mengunci laporan final', STATUS_MULAI: 'memulai survey', STATUS_BUKA: 'membuka kunci proyek', CATATAN_REVIEW: 'menulis catatan review', LOGIN: 'masuk', EKSPOR_KML: 'mengunduh KML', PENGATURAN: 'mengubah pengaturan', TAMBAH_PENGGUNA: 'menambah pengguna', UBAH_PENGGUNA: 'mengubah pengguna', MIGRASI: 'menjalankan migrasi data', TABEL_R: 'mengubah tabel r permukaan jalan' };
function aktivitasHtml(a) {
  var ik = /TITIK/.test(a.aksi) ? 'pin-plus' : /SETUJUI|KUNCI/.test(a.aksi) ? 'check-circle' : /REVISI|CATATAN/.test(a.aksi) ? 'message' : 'activity';
  return '<div class="it"><span class="ikon-bulat">' + I(ik) + '</span><div><b>' + esc(a.nama) + '</b> ' + esc(LABEL_AKSI[a.aksi] || a.aksi.toLowerCase().replace(/_/g, ' ')) + '<small>' + relatif(a.waktu) + '</small></div></div>';
}

/* ================= DAFTAR PROYEK ================= */
Router.daftar('proyek', {
  judul: function (c) { return c.args[0] ? 'Detail Proyek' : 'Daftar Proyek'; }, kerangka: 'tabel',
  muat: function (c) { return c.args && c.args[0] ? [['proyek.get', { id: c.args[0] }]] : [['proyek.list', {}]]; },
  render: function (ctx) { return ctx.args[0] ? renderDetailProyek(ctx) : renderDaftarProyek(ctx); }
});
function renderDaftarProyek(ctx) {
  var st = ctx.st;
  return Q('proyek.list', {}).then(function (list) {
    if (ctx.basi()) return;
    var admin = Sesi.peran('SA', 'AD'), desktop = window.matchMedia('(min-width: 901px)').matches;
    var gambar = function () {
      var cari = String(st.cari || '').toLowerCase();
      var f = list.filter(function (p) { return (!st.status || p.Status === st.status) && (!cari || (p.Nama_Proyek + ' ' + p.Lokasi + ' ' + p.Klien_Instansi + ' ' + p.ID_Proyek).toLowerCase().indexOf(cari) > -1); });
      var wadah = $('#daftarPr', ctx.el);
      if (!f.length) { wadah.innerHTML = kosongHtml(list.length ? 'Tidak ada proyek yang cocok' : 'Belum ada proyek', list.length ? 'Ubah pencarian atau filter status.' : (admin ? 'Mulai dengan membuat proyek dan ruas jalan.' : 'Anda belum ditugaskan pada proyek.'), admin && !list.length ? '<button class="btn primary" data-baru>' + I('plus') + ' Proyek Baru</button>' : ''); return; }
      if (desktop) {
        wadah.innerHTML = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Proyek</th><th>Lokasi</th><th>Status</th><th class="r">Tiang</th><th class="r">Lampu</th><th class="r">Total Jarak</th><th class="r">Total Kabel</th><th>Progres</th><th></th></tr></thead><tbody>' +
          f.map(function (p) {
            var pct = p.Target_Titik ? Math.min(100, (p.Total_Titik || 0) / p.Target_Titik * 100) : 0;
            return '<tr class="klik" data-href="#/proyek/' + encodeURIComponent(p.ID_Proyek) + '"><td><b>' + esc(p.Nama_Proyek) + '</b><div class="muted kecil">' + esc(p.Klien_Instansi || p.ID_Proyek) + '</div></td><td>' + esc(p.Lokasi) + '</td><td>' + badgeStatus(p.Status) + '</td><td class="r">' + fAngka(p.Total_Titik, 0) + '</td><td class="r">' + fAngka(p.Jumlah_Lampu, 0) + '</td><td class="r">' + fM(p.Total_Jarak_m) + '</td><td class="r"><b>' + fM(p.Total_Kabel_m, 0) + '</b></td><td style="min-width:120px"><div class="bar"><i style="width:' + pct + '%"></i></div><small class="muted">' + (p.Total_Titik || 0) + ' / ' + (p.Target_Titik || '–') + '</small></td>' +
              '<td><div class="toolbar" style="flex-wrap:nowrap">' + (Sesi.peran('SA', 'AD', 'PL') ? '<a class="ikon-btn" title="Mode Survey" href="#/survey/' + encodeURIComponent(p.ID_Proyek) + '">' + I('pin-plus') + '</a>' : '') + '<a class="ikon-btn" title="Layout Peta" href="#/peta/' + encodeURIComponent(p.ID_Proyek) + '">' + I('map') + '</a><a class="ikon-btn" title="Laporan" href="#/laporan/' + encodeURIComponent(p.ID_Proyek) + '">' + I('file') + '</a></div></td></tr>';
          }).join('') + '</tbody></table></div>';
      } else {
        wadah.innerHTML = '<div class="g-kartu">' + f.map(function (p) {
          var pct = p.Target_Titik ? Math.min(100, (p.Total_Titik || 0) / p.Target_Titik * 100) : 0;
          return '<a class="card hover kartu-proyek" href="#/proyek/' + encodeURIComponent(p.ID_Proyek) + '"><div class="atas"><div><h3>' + esc(p.Nama_Proyek) + '</h3><div class="lok">' + esc(p.Lokasi || '-') + '</div></div>' + badgeStatus(p.Status) + '</div>' +
            '<div class="mini-stat"><div><small>Tiang</small><b>' + fAngka(p.Total_Titik, 0) + '</b></div><div><small>Jarak</small><b>' + fM(p.Total_Jarak_m, 0) + '</b></div><div><small>Kabel</small><b>' + fM(p.Total_Kabel_m, 0) + '</b></div></div>' +
            '<div><div class="bar"><i style="width:' + pct + '%"></i></div><small class="muted">Progres ' + (p.Total_Titik || 0) + ' / ' + (p.Target_Titik || '–') + ' titik</small></div></a>';
        }).join('') + '</div>';
      }
    };
    ctx.el.innerHTML = '<div class="hal-h"><div><h1>Daftar Proyek</h1><p>' + list.length + ' proyek' + (admin ? '' : ' yang ditugaskan kepada Anda') + '</p></div>' + (admin && desktop ? '<button class="btn primary" data-baru>' + I('plus') + ' Proyek Baru</button>' : '') + '</div>' +
      '<div class="toolbar"><div class="inp-ikon cari">' + I('search') + '<input id="cariPr" placeholder="Cari nama proyek, lokasi, klien…" value="' + esc(st.cari || '') + '"></div><div class="chips" id="chipSt">' +
      ['', 'Draft', 'Survey', 'Simulasi', 'Diajukan', 'Revisi', 'Disetujui', 'Terkunci'].map(function (s) { return '<button class="chip' + ((st.status || '') === s ? ' on' : '') + '" data-s="' + s + '">' + (s || 'Semua') + '</button>'; }).join('') + '</div></div><div id="daftarPr"></div>' +
      (admin && !desktop ? '<button class="btn primary fab" data-baru>' + I('plus') + ' Proyek Baru</button>' : '');
    gambar();
    $('#cariPr', ctx.el).addEventListener('input', debounce(function () { st.cari = this.value; gambar(); }, 150));
    ctx.el.addEventListener('click', function (e) {
      var c = e.target.closest('[data-s]'); if (c) { st.status = c.dataset.s; $$('#chipSt .chip', ctx.el).forEach(function (x) { x.classList.toggle('on', x === c); }); gambar(); return; }
      if (e.target.closest('[data-baru]')) return formProyek();
      var tr = e.target.closest('tr[data-href]'); if (tr && !e.target.closest('a')) location.hash = tr.dataset.href;
    });
  });
}

function formProyek(p) {
  p = p || {}; var b = Sesi.boot || {}, baru = !p.ID_Proyek;
  var pel = daftarEmailJs(p.Pelaksana);
  modal({
    judul: baru ? 'Proyek Baru' : 'Ubah Proyek', lebar: true,
    isi: '<form id="fPr"><label class="fld"><span>Nama Proyek <i class="wajib">*</i></span><input class="inp" name="Nama_Proyek" required maxlength="150" value="' + esc(p.Nama_Proyek) + '" placeholder="mis. PJU Kec. Sleman 2027"></label>' +
      '<div class="grid2"><label class="fld"><span>Lokasi (desa/kecamatan/kabupaten)</span><input class="inp" name="Lokasi" value="' + esc(p.Lokasi) + '"></label><label class="fld"><span>Klien / Instansi</span><input class="inp" name="Klien_Instansi" value="' + esc(p.Klien_Instansi) + '"></label></div>' +
      '<div class="grid3"><label class="fld"><span>Target Titik</span><input class="inp" type="number" min="0" name="Target_Titik" value="' + esc(p.Target_Titik) + '"></label><label class="fld"><span>Toleransi Kabel (%)</span><div class="inp-sat"><input class="inp" type="number" min="0" max="100" step="0.1" name="Toleransi_Kabel_%" value="' + esc(p['Toleransi_Kabel_%']) + '" placeholder="Default ' + Sesi.setelan().toleransi + '"><b>%</b></div></label><label class="fld"><span>Jarak Standar Tiang</span><div class="inp-sat"><input class="inp" type="number" min="10" max="100" step="0.5" name="Jarak_Standar_Tiang_m" value="' + esc(p.Jarak_Standar_Tiang_m) + '" placeholder="Default ' + Sesi.setelan().jarakStandar + '"><b>m</b></div></label></div>' +
      '<p class="bantu" style="margin-top:-6px">Kosongkan toleransi/jarak standar untuk memakai nilai default dari Pengaturan.</p>' +
      '<label class="fld"><span>Manajer Proyek</span><select class="inp" name="Manajer_Proyek">' + opsiSelect((b.manajer || []).map(function (m) { return { v: m.email, t: m.nama + ' (' + m.email + ')' }; }), p.Manajer_Proyek, '— Pilih Manajer Proyek —') + '</select></label>' +
      '<div class="fld"><span>Pelaksana (tim survey)</span><div class="chips">' + ((b.pelaksana || []).map(function (x) { return '<label class="chip' + (pel.indexOf(x.email) > -1 ? ' on' : '') + '"><input type="checkbox" hidden data-multi="1" name="pel" value="' + esc(x.email) + '"' + (pel.indexOf(x.email) > -1 ? ' checked' : '') + '>' + esc(x.nama) + '</label>'; }).join('') || '<span class="muted">Belum ada akun Pelaksana. Tambahkan di Kelola Pengguna.</span>') + '</div></div>' +
      '<div class="fld"><span>Ahli Penerangan (verifikasi simulasi)</span><div class="chips">' + ((b.ahli || []).map(function (x) { var on = daftarEmailJs(p.Ahli_Penerangan).indexOf(x.email) > -1; return '<label class="chip' + (on ? ' on' : '') + '"><input type="checkbox" hidden data-multi="1" name="ap" value="' + esc(x.email) + '"' + (on ? ' checked' : '') + '>' + esc(x.nama) + '</label>'; }).join('') || '<span class="muted">Belum ada akun Ahli Penerangan. Tambahkan di Kelola Pengguna.</span>') + '</div></div>' +
      '<details class="lipat"><summary>' + I('zap') + ' Energi, tarif & aturan daerah</summary><div class="grid3"><label class="fld"><span>Penyelenggara PJU</span><select class="inp" name="Penyelenggara">' + opsiSelect(['Menteri', 'Gubernur', 'Bupati', 'Walikota'], p.Penyelenggara, '—') + '</select></label><label class="fld"><span>Golongan tarif</span><input class="inp" name="Golongan_Tarif" value="' + esc(p.Golongan_Tarif || 'P-3/TR') + '"></label><label class="fld"><span>Tarif per kWh (Rp)</span><input class="inp" type="number" step="0.01" min="0" name="Tarif_per_kWh" value="' + esc(p.Tarif_per_kWh) + '" placeholder="default Pengaturan"></label></div>' +
      '<div class="grid3"><label class="fld"><span>Maks. lampu / kWh meter</span><input class="inp" type="number" min="0" name="Maks_Lampu_per_Meter" value="' + esc(p.Maks_Lampu_per_Meter) + '"></label><label class="fld"><span>Maks. daya real (W) / meter</span><input class="inp" type="number" min="0" name="Maks_W_per_Meter" value="' + esc(p.Maks_W_per_Meter) + '"></label><label class="fld"><span>Maks. VA / meter</span><input class="inp" type="number" min="0" name="Maks_VA_per_Meter" value="' + esc(p.Maks_VA_per_Meter) + '"></label></div>' +
      '<label class="fld"><span>Sumber aturan daerah</span><input class="inp" name="Sumber_Aturan_Daerah" value="' + esc(p.Sumber_Aturan_Daerah) + '" placeholder="mis. Perbup No. … Tahun …"></label><p class="bantu">Kosong/0 = tidak dibatasi. Dipakai untuk usulan jumlah kWh meter per panel.</p></details>' +
      (baru ? '<label class="fld"><span>Ruas jalan awal (satu per baris, opsional)</span><textarea class="inp" name="ruasTeks" placeholder="Jl. Magelang&#10;Jl. Kaliurang"></textarea></label>' : '') + '</form>',
    saatBuka: function (el) { el.addEventListener('change', function (e) { var c = e.target.closest('input[name=pel], input[name=ap]'); if (c) c.parentNode.classList.toggle('on', c.checked); }); },
    tombol: [{ teks: 'Batal', kelas: 'ghost' }, {
      teks: I('check') + (baru ? ' Buat Proyek' : ' Simpan'), kelas: 'primary', aksi: function (tutup, el) {
        var v = nilaiForm($('#fPr', el));
        if (!v.Nama_Proyek) return Promise.reject(new Error('Nama proyek wajib diisi.'));
        var data = { ID_Proyek: p.ID_Proyek || '', Nama_Proyek: v.Nama_Proyek, Lokasi: v.Lokasi, Klien_Instansi: v.Klien_Instansi, Target_Titik: v.Target_Titik, Manajer_Proyek: v.Manajer_Proyek, Pelaksana: (v.pel || []).join(', '), 'Toleransi_Kabel_%': v['Toleransi_Kabel_%'], Jarak_Standar_Tiang_m: v.Jarak_Standar_Tiang_m, Ahli_Penerangan: (v.ap || []).join(', '), Penyelenggara: v.Penyelenggara, Golongan_Tarif: v.Golongan_Tarif, Tarif_per_kWh: v.Tarif_per_kWh, Maks_Lampu_per_Meter: v.Maks_Lampu_per_Meter, Maks_W_per_Meter: v.Maks_W_per_Meter, Maks_VA_per_Meter: v.Maks_VA_per_Meter, Sumber_Aturan_Daerah: v.Sumber_Aturan_Daerah, ruas: String(v.ruasTeks || '').split('\n').map(function (s) { return s.trim(); }).filter(String) };
        return T('proyek.save', data, { sesudah: [['auth.boot', {}], ['proyek.list', {}]], lengkap: true }).then(function (res) {
          if (res.sesudah && res.sesudah[0] && res.sesudah[0].ok) Sesi.terapkanBoot(res.sesudah[0].data);
          toast(baru ? 'Proyek dibuat.' : 'Proyek disimpan.');
          if (baru) location.hash = '#/proyek/' + encodeURIComponent(res.data.id); else Router.muatUlang();
        });
      }
    }]
  });
}
function klasifikasiAcuan() { var m = {}, out = []; (((Sesi.boot || {}).ref || {}).acuan || []).forEach(function (a) { if (a.Klasifikasi_Jalan && !m[a.Klasifikasi_Jalan]) { m[a.Klasifikasi_Jalan] = 1; out.push(a.Klasifikasi_Jalan); } }); if (!m.Terowongan) out.push('Terowongan'); return out; }
function daftarEmailJs(v) { return String(v || '').split(/[,;\s]+/).map(function (s) { return s.trim().toLowerCase(); }).filter(String); }

/* ---------- detail proyek: info, parameter, ruas, ringkasan, aksi */
function renderDetailProyek(ctx) {
  var id = ctx.args[0]; proyekTerakhir(id);
  return ambilProyek(id).then(function (b) {
    if (ctx.basi()) return;
    var p = b.proyek, h = hitungBundle(b), admin = Sesi.peran('SA', 'AD'), kunci = p.Status === 'Disetujui' || p.Status === 'Terkunci';
    var bolehParam = !kunci && (admin || (Sesi.peran('MP') && String(p.Manajer_Proyek).toLowerCase() === Sesi.uid()));
    var ef = Hitung.efektif({}, p, Sesi.setelan()), panel = b.titik.filter(function (t) { return t.Jenis_Titik === 'Panel'; });
    App.judul('Proyek / ' + esc(p.Nama_Proyek));
    var t = h.total;
    ctx.el.innerHTML = (b._offline ? '<div class="banner">' + I('cloud-off') + ' Mode offline: menampilkan salinan terakhir di HP ini</div>' : '') +
      '<div class="hal-h"><div><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h1>' + esc(p.Nama_Proyek) + '</h1>' + badgeStatus(p.Status) + '</div><p>' + esc([p.Lokasi, p.Klien_Instansi].filter(String).join(' · ') || p.ID_Proyek) + '</p></div>' +
      '<div class="toolbar">' + (Sesi.peran('SA', 'AD', 'PL') && b.bolehTulis ? '<a class="btn primary" href="#/survey/' + encodeURIComponent(id) + '">' + I('pin-plus') + ' Mode Survey</a>' : '') +
      '<a class="btn outline" href="#/peta/' + encodeURIComponent(id) + '">' + I('map') + ' Layout Peta</a><a class="btn outline" href="#/tabel?proyek=' + encodeURIComponent(id) + '">' + I('table') + ' Tabel</a>' +
      (Sesi.peran('SA', 'AD', 'MP') ? '<a class="btn outline" href="#/review/' + encodeURIComponent(id) + '">' + I('review') + ' Review</a>' : '') + '<a class="btn outline" href="#/laporan/' + encodeURIComponent(id) + '">' + I('file') + ' Laporan</a>' +
      (Sesi.peran('SA', 'AD', 'MP', 'AP') ? '<a class="btn outline" href="#/simulasi/' + encodeURIComponent(id) + '">' + I('sun') + ' Simulasi</a><a class="btn outline" href="#/energi/' + encodeURIComponent(id) + '">' + I('zap') + ' Energi</a>' : '') +
      (admin ? '<button class="btn" data-ubah>' + I('edit') + ' Ubah</button>' : '') + tombolStatus(b) + '</div></div>' +
      (p.Status === 'Revisi' && p.Revisi_Tujuan ? '<div class="banner">' + I('edit') + ' Revisi ' + esc(p.Revisi_Tujuan.toLowerCase()) + ' diminta. Lihat catatan di halaman Review.</div>' : '') +
      '<div class="stat-row">' + statKartu('lamp', 'Tiang (Single / Double)', fAngka(t.Jumlah_Tiang, 0) + ' <em>(' + t.Jumlah_Single + ' / ' + t.Jumlah_Double + ')</em>') + statKartu('lamp', 'Total Lampu', fAngka(t.Jumlah_Lampu, 0)) + statKartu('route', 'Total Jarak', fAngka(t.Total_Jarak_m) + ' <em>m</em>') + statKartu('cable', 'Total Kabel', fAngka(t.Total_Kabel_m, 0) + ' <em>m</em>') + '</div>' +
      '<div class="g-2"><div class="card"><div class="card-h"><div><h3>Parameter Perhitungan</h3><p>Urutan berlaku: Ruas → Proyek → Default sistem</p></div>' + (kunci ? '<span class="badge st-Terkunci">' + I('lock') + 'Terkunci</span>' : '') + '</div>' +
      '<form id="fParam"><div class="grid2"><label class="fld"><span>Toleransi Kabel (%)</span><div class="inp-sat"><input class="inp angka-besar" type="number" step="0.1" min="0" max="100" name="toleransi" value="' + esc(p['Toleransi_Kabel_%']) + '" placeholder="' + Sesi.setelan().toleransi + '"' + (bolehParam ? '' : ' disabled') + '><b>%</b></div></label>' +
      '<label class="fld"><span>Jarak Standar Tiang</span><div class="inp-sat"><input class="inp angka-besar" type="number" step="0.5" min="10" max="100" name="jarakStandar" value="' + esc(p.Jarak_Standar_Tiang_m) + '" placeholder="' + Sesi.setelan().jarakStandar + '"' + (bolehParam ? '' : ' disabled') + '><b>m</b></div></label></div>' +
      '<p class="contoh" id="contohParam"></p>' + (bolehParam ? '<button class="btn primary" type="submit">' + I('refresh') + ' Simpan & hitung ulang</button>' : '') + '</form></div>' +
      '<div class="card"><div class="card-h"><div><h3>Tim & Info</h3></div></div><div class="daftar">' +
      '<div class="it"><span class="ikon-bulat">' + I('user') + '</span><div><small>Manajer Proyek</small><b>' + esc(namaOrang(b, p.Manajer_Proyek)) + '</b></div></div>' +
      '<div class="it"><span class="ikon-bulat">' + I('users') + '</span><div><small>Pelaksana</small><b>' + (daftarEmailJs(p.Pelaksana).map(function (e) { return esc(namaOrang(b, e)); }).join(', ') || '-') + '</b></div></div>' +
      '<div class="it"><span class="ikon-bulat">' + I('sun') + '</span><div><small>Ahli Penerangan</small><b>' + (daftarEmailJs(p.Ahli_Penerangan).map(function (e) { return esc(namaOrang(b, e)); }).join(', ') || '<span class="muted">belum ditetapkan</span>') + '</b></div></div>' +
      '<div class="it"><span class="ikon-bulat">' + I('zap') + '</span><div><small>Panel / KWH</small><b>' + panel.length + ' panel</b></div><span class="kanan">' + fM(t.Kabel_Panel_m) + ' <small class="muted">kabel panel→tiang 1</small></span></div>' +
      '<div class="it"><span class="ikon-bulat">' + I('calendar') + '</span><div><small>Dibuat</small><b>' + fTgl(p.Dibuat_Pada, 1) + '</b>' + (p.Disetujui_Pada ? '<small>Disetujui ' + fTgl(p.Disetujui_Pada, 1) + ' oleh ' + esc(namaOrang(b, p.Disetujui_Oleh)) + '</small>' : '') + '</div></div>' +
      '</div>' + (Sesi.peran('SA') ? '<button class="btn danger kecil" data-hapus style="margin-top:12px">' + I('trash') + ' Hapus permanen</button>' : '') + '</div></div>' +
      '<div class="card"><div class="card-h"><div><h3>Ruas Jalan</h3><p>' + b.ruas.length + ' ruas · panel sumber & penimpaan toleransi per ruas</p></div>' + (admin && !kunci ? '<button class="btn primary kecil" data-ruas="">' + I('plus') + ' Tambah Ruas</button>' : '') + '</div>' +
      (b.ruas.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>Nama Jalan</th><th>Klasifikasi · lebar</th><th>Simulasi</th><th>Panel Sumber</th><th class="r">Tiang</th><th class="r">Lampu</th><th class="r">Jarak</th><th class="r">Kabel</th><th>Toleransi / Standar</th><th></th></tr></thead><tbody>' +
        b.ruas.slice().sort(function (a, c) { return Hitung.num(a.Urutan) - Hitung.num(c.Urutan); }).map(function (r) {
          var x = h.ruas[r.ID_Ruas] || {}, pn = panel.filter(function (q) { return q.ID_Titik === r.ID_Panel_Sumber; })[0];
          var sm = b.simulasi.filter(function (q) { return q.ID_Ruas === r.ID_Ruas; })[0];
          return '<tr><td>' + esc(r.Urutan) + '</td><td><b>' + esc(r.Nama_Jalan) + '</b></td><td class="kecil">' + (r.Klasifikasi_Jalan ? esc(r.Klasifikasi_Jalan + ' · ' + (r.Konflik_Pejalan || '?') + ' · ' + (r.Kelas_R || '?')) : '<span class="muted">–</span>') + '<div class="muted">' + (Hitung.num(r.Lebar_Jalan_m) ? fM(r.Lebar_Jalan_m) + (r.Jumlah_Lajur ? ' · ' + r.Jumlah_Lajur + ' lajur' : '') : 'lebar belum diisi') + '</div></td><td><a href="#/simulasi/' + encodeURIComponent(id) + '?ruas=' + encodeURIComponent(r.ID_Ruas) + '">' + badgeSim(sm && sm.Status) + '</a>' + (sm && sm.Diverifikasi_Oleh ? ' ' + I('check-circle') : '') + '</td><td>' + (pn ? 'KWH ' + (h.titik[pn.ID_Titik] || {}).No_Tiang : '<span class="muted">–</span>') + '</td><td class="r">' + (x.Jumlah_Tiang || 0) + '</td><td class="r">' + (x.Jumlah_Lampu || 0) + '</td><td class="r">' + fM(x.Total_Jarak_m || 0) + '</td><td class="r"><b>' + fM(x.Total_Kabel_m || 0) + '</b></td><td>' + fAngka(x.Toleransi) + '% / ' + fAngka(x.Jarak_Standar) + ' m ' + (x.Sumber === 'Ruas' ? '<span class="badge b-biru">ruas</span>' : '') + '</td><td>' + (admin && !kunci ? '<button class="ikon-btn" data-ruas="' + esc(r.ID_Ruas) + '" title="Ubah">' + I('edit') + '</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>' : kosongHtml('Belum ada ruas jalan', 'Tambahkan minimal satu ruas sebelum menandai tiang.', admin ? '<button class="btn primary" data-ruas="">' + I('plus') + ' Tambah Ruas</button>' : '')) + '</div>' +
      '<div class="g-2"><div class="card"><div class="card-h"><div><h3>Energi & Daya PLN per Panel</h3><p>' + b.energi.length + ' dari ' + panel.length + ' panel sudah dihitung</p></div><a class="link" href="#/energi/' + encodeURIComponent(id) + '">Buka ' + I('chev-right') + '</a></div>' +
      (panel.length ? '<div class="daftar">' + panel.map(function (q) { var e = b.energi.filter(function (x) { return x.ID_Panel === q.ID_Titik; })[0]; return '<a class="it" href="#/energi/' + encodeURIComponent(id) + '?panel=' + encodeURIComponent(q.ID_Titik) + '"><span class="ikon-bulat">' + I('zap') + '</span><div><b>KWH ' + esc((h.titik[q.ID_Titik] || {}).No_Tiang) + '</b><small>' + (e ? fAngka(e.Jumlah_Lampu, 0) + ' lampu · ' + fAngka(e.kWh_per_Bulan, 0) + ' kWh/bulan' : 'belum dihitung') + '</small></div><span class="kanan">' + (e ? '<b>' + fAngka(e.Daya_Diajukan_VA, 0) + ' VA</b> <span class="badge b-hijau">' + e.Fase + ' fasa</span>' : '') + '</span></a>'; }).join('') + '</div>' : '<p class="muted">Belum ada panel.</p>') + '</div>' +
      '<div class="card"><div class="card-h"><div><h3>Data Dukung</h3><p>Spesifikasi, merek & nomor seri, gambar teknis, koordinat, manual book</p></div>' + (admin ? '<button class="btn outline kecil" data-dok>' + I('plus') + ' Tambah</button>' : '') + '</div>' +
      (function () { var dd = []; try { dd = JSON.parse(p.Data_Dukung || '[]'); } catch (x) { } return dd.length ? '<div class="dok-list">' + dd.map(function (x) { return '<div class="it">' + I('file') + '<div><b>' + esc(x.nama) + '</b><small class="muted">' + esc(x.jenis) + ' · ' + fTgl(x.waktu) + '</small></div><a class="ikon-btn" href="' + esc(x.url) + '" target="_blank" rel="noopener" title="Buka">' + I('eye') + '</a>' + (admin ? '<button class="ikon-btn" data-hapus-dok="' + esc(x.id) + '" title="Hapus">' + I('trash') + '</button>' : '') + '</div>'; }).join('') + '</div>' : '<p class="muted" style="margin:0">Belum ada dokumen.</p>'; })() + '</div></div>';

    var contoh = function () {
      var f = $('#fParam', ctx.el), tol = f.toleransi.value === '' ? Sesi.setelan().toleransi : +f.toleransi.value, std = f.jarakStandar.value === '' ? Sesi.setelan().jarakStandar : +f.jarakStandar.value;
      $('#contohParam', ctx.el).textContent = 'Contoh: ' + fAngka(std) + ' m × (1 + ' + fAngka(tol) + '%) = ' + fAngka(Hitung.kabel(std, tol)) + ' m kabel per bentang';
    };
    contoh(); $('#fParam', ctx.el).addEventListener('input', contoh);
    $('#fParam', ctx.el).addEventListener('submit', function (e) {
      e.preventDefault(); var btn = $('button[type=submit]', this); btn.classList.add('sibuk');
      T('proyek.param', { id: id, toleransi: this.toleransi.value, jarakStandar: this.jarakStandar.value }, { sesudah: [['proyek.get', { id: id }]] }).then(function (r) { toast('Parameter disimpan. Total kabel kini ' + fM(r.total.Total_Kabel_m, 0) + '.'); Router.muatUlang(); }, galatKeToast).then(function () { btn.classList.remove('sibuk'); });
    });
    ctx.el.addEventListener('click', function (e) {
      if (e.target.closest('[data-ubah]')) return formProyek(p);
      var rb = e.target.closest('[data-ruas]'); if (rb) return formRuas(b, rb.dataset.ruas, h);
      var sb = e.target.closest('[data-st]'); if (sb) return ubahStatus(id, sb.dataset.st);
      if (e.target.closest('[data-dok]')) return formDokumen(id);
      var hd = e.target.closest('[data-hapus-dok]'); if (hd) return konfirmasi('Hapus dokumen?', 'Tautan dihapus dari daftar. File di Drive tidak ikut terhapus.', 'Hapus', 'danger', 'trash').then(function (ya) { if (ya) T('proyek.dokumen', { id: id, aksi: 'hapus', idDok: hd.dataset.hapusDok }, { sesudah: [['proyek.get', { id: id }]] }).then(function () { toast('Dokumen dihapus.'); Router.muatUlang(); }, galatKeToast); });
      if (e.target.closest('[data-hapus]')) {
        modal({ judul: 'Hapus permanen proyek?', isi: '<p>Semua ruas, titik, dan catatan proyek ini akan dihapus dari spreadsheet. Foto di Drive tidak ikut terhapus. Ketik nama proyek untuk konfirmasi:</p><p><b>' + esc(p.Nama_Proyek) + '</b></p><input class="inp" id="konfHapus">',
          tombol: [{ teks: 'Batal', kelas: 'ghost' }, { teks: I('trash') + ' Hapus permanen', kelas: 'danger solid', aksi: function (t2, el) { return T('proyek.hapus', { id: id, konfirmasi: $('#konfHapus', el).value }).then(function () { toast('Proyek dihapus.'); App.segarkanBoot(); location.hash = '#/proyek'; }); } }] });
      }
    });
  });
}
function formDokumen(id) {
  modal({ judul: 'Tambah Data Dukung', isi: '<form id="fDok"><label class="fld"><span>Jenis</span><select class="inp" name="jenis">' + opsiSelect(['Spesifikasi teknis', 'Daftar merek & nomor seri', 'Gambar teknis', 'Koordinat global', 'Manual book', 'Lainnya']) + '</select></label><label class="fld"><span>Nama</span><input class="inp" name="nama" placeholder="mis. Datasheet lampu BRP372"></label>' +
    '<label class="fld"><span>Tautan (https://)</span><input class="inp" name="url" placeholder="https://drive.google.com/…"></label><label class="fld"><span>…atau unggah file (maks. 10 MB)</span><input class="inp" type="file" name="berkas"></label></form>',
    tombol: [{ teks: 'Batal', kelas: 'ghost' }, { teks: I('check') + ' Simpan', kelas: 'primary', aksi: function (t2, el) {
      var f = $('#fDok', el), file = f.berkas.files[0], v = { id: id, aksi: 'tambah', jenis: f.jenis.value, nama: f.nama.value, url: f.url.value };
      if (file && file.size > 10 * 1024 * 1024) return Promise.reject(new Error('File terlalu besar (maks. 10 MB).'));
      var baca = file ? new Promise(function (ok, gagal) { var r = new FileReader(); r.onload = function () { ok(r.result); }; r.onerror = gagal; r.readAsDataURL(file); }) : Promise.resolve('');
      return baca.then(function (data) { if (data) { v.data = data; v.mime = file.type; v.namaFile = file.name; } return T('proyek.dokumen', v, { sesudah: [['proyek.get', { id: id }]], batasMs: 120000 }); }).then(function () { toast('Dokumen ditambahkan.'); Router.muatUlang(); });
    } }] });
}
function formRuas(b, idRuas, h) {
  var r = b.ruas.filter(function (x) { return x.ID_Ruas === idRuas; })[0] || {}, baru = !r.ID_Ruas;
  var panel = b.titik.filter(function (t) { return t.Jenis_Titik === 'Panel'; }).map(function (t) { return { v: t.ID_Titik, t: 'KWH ' + ((h.titik[t.ID_Titik] || {}).No_Tiang || '?') + (t.Catatan ? ' · ' + t.Catatan : '') }; });
  var adaTiang = !baru && b.titik.some(function (t) { return t.ID_Ruas === r.ID_Ruas && t.Jenis_Titik !== 'Panel'; });
  modal({
    judul: baru ? 'Tambah Ruas Jalan' : 'Ubah Ruas: ' + esc(r.Nama_Jalan),
    isi: '<form id="fRs"><div class="grid2"><label class="fld" style="grid-column:span 2"><span>Nama Jalan <i class="wajib">*</i></span><input class="inp" name="Nama_Jalan" value="' + esc(r.Nama_Jalan) + '" placeholder="mis. Jl. Ahmad Yani"></label></div>' +
      '<div class="grid2"><label class="fld"><span>Urutan</span><input class="inp" type="number" min="1" name="Urutan" value="' + esc(r.Urutan) + '"></label><label class="fld"><span>Panel Sumber</span><select class="inp" name="ID_Panel_Sumber">' + opsiSelect(panel, r.ID_Panel_Sumber, panel.length ? '— Pilih panel —' : 'Belum ada panel (tandai di Mode Survey)') + '</select></label></div>' +
      '<div class="grid2"><label class="fld"><span>Toleransi khusus ruas (%)</span><div class="inp-sat"><input class="inp" type="number" min="0" max="100" step="0.1" name="Toleransi_Kabel_%" value="' + esc(r['Toleransi_Kabel_%']) + '" placeholder="ikut proyek"><b>%</b></div></label><label class="fld"><span>Jarak standar khusus ruas</span><div class="inp-sat"><input class="inp" type="number" min="10" max="100" step="0.5" name="Jarak_Standar_Tiang_m" value="' + esc(r.Jarak_Standar_Tiang_m) + '" placeholder="ikut proyek"><b>m</b></div></label></div>' +
      '<p class="bantu">Kosongkan agar mengikuti nilai proyek. Kabel dari panel ke tiang pertama ikut dihitung.</p>' +
      '<h4 class="sub-judul">' + I('sun') + ' Data untuk simulasi pencahayaan</h4>' +
      '<div class="grid2"><label class="fld"><span>Klasifikasi jalan</span><select class="inp" name="Klasifikasi_Jalan">' + opsiSelect(klasifikasiAcuan(), r.Klasifikasi_Jalan, '— Pilih —') + '</select></label><label class="fld"><span>Konflik pejalan kaki</span><select class="inp" name="Konflik_Pejalan">' + opsiSelect(['Tinggi', 'Sedang', 'Rendah', 'Tanpa konflik'], r.Konflik_Pejalan, '— Pilih —') + '</select></label></div>' +
      '<div class="grid3"><label class="fld"><span>Kelas R permukaan</span><select class="inp" name="Kelas_R">' + opsiSelect([{ v: 'R1', t: 'R1 · beton (Q0 0,10)' }, { v: 'R2', t: 'R2 · aspal kasar (Q0 0,07)' }, { v: 'R3', t: 'R3 · aspal standar (Q0 0,07)' }, { v: 'R4', t: 'R4 · aspal halus (Q0 0,08)' }], r.Kelas_R, '—') + '</select></label><label class="fld"><span>Lebar jalan</span><div class="inp-sat"><input class="inp" type="number" step="0.1" min="0.5" max="100" name="Lebar_Jalan_m" value="' + esc(r.Lebar_Jalan_m) + '"><b>m</b></div></label><label class="fld"><span>Jumlah lajur</span><input class="inp" type="number" min="1" max="20" name="Jumlah_Lajur" value="' + esc(r.Jumlah_Lajur) + '"></label></div>' +
      '<p class="bantu">Target Eavg, rasio, dan Lavg diambil dari tabel Acuan Standar sesuai klasifikasi, konflik, dan kelas R.</p></form>',
    tombol: [].concat(!baru && !adaTiang ? [{ teks: I('trash') + ' Hapus ruas', kelas: 'danger', aksi: function () { return T('ruas.hapus', { id: r.ID_Ruas }, { sesudah: [['proyek.get', { id: b.proyek.ID_Proyek }]] }).then(function () { toast('Ruas dihapus.'); Router.muatUlang(); }); } }] : [],
      [{ teks: 'Batal', kelas: 'ghost' }, { teks: I('check') + ' Simpan', kelas: 'primary', aksi: function (t2, el) {
        var v = nilaiForm($('#fRs', el)); v.ID_Ruas = r.ID_Ruas || ''; v.ID_Proyek = b.proyek.ID_Proyek;
        if (!v.Nama_Jalan) return Promise.reject(new Error('Nama jalan wajib diisi.'));
        return T('ruas.save', v, { sesudah: [['proyek.get', { id: b.proyek.ID_Proyek }]] }).then(function () { toast('Ruas disimpan.'); Router.muatUlang(); });
      } }])
  });
}

/* ================= KELOLA PENGGUNA ================= */
Router.daftar('pengguna', {
  judul: 'Kelola Pengguna', kerangka: 'tabel', peran: ['SA', 'AD'],
  muat: function () { return [['pengguna.list', {}]]; },
  render: function (ctx) {
    return Q('pengguna.list', {}).then(function (list) {
      if (ctx.basi()) return;
      var warnaPeran = { 'Super Admin': 'st-Terkunci', Admin: 'b-biru', Pelaksana: 'b-hijau', 'Ahli Penerangan': 'b-ungu', 'Manajer Proyek': 'b-kuning' };
      ctx.el.innerHTML = '<div class="hal-h"><div><h1>Kelola Pengguna</h1><p>Akun hanya dibuat oleh admin. PIN awal ditampilkan sekali setelah akun dibuat.</p></div><button class="btn primary" data-baru>' + I('plus') + ' Tambah Pengguna</button></div>' +
        '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Nama</th><th>Email</th><th>Peran</th><th>Status</th><th>Login Terakhir</th><th></th></tr></thead><tbody>' +
        list.map(function (u) {
          return '<tr><td><div style="display:flex;gap:10px;align-items:center"><span class="avatar">' + inisial(u.Nama) + '</span><b>' + esc(u.Nama) + '</b></div></td><td>' + esc(u.Email) + '</td><td><span class="badge ' + (warnaPeran[u.Peran] || '') + '">' + esc(u.Peran) + '</span></td><td><span class="badge ' + (u.Status === 'Aktif' ? 'b-hijau' : 'b-abu') + '">' + esc(u.Status) + '</span></td><td>' + (u.Login_Terakhir ? relatif(u.Login_Terakhir) : '<span class="muted">Belum pernah</span>') + '</td>' +
            '<td>' + (u.bolehUbah ? '<div class="toolbar" style="flex-wrap:nowrap"><button class="ikon-btn" title="Ubah" data-ubah="' + esc(u.Email) + '">' + I('edit') + '</button><button class="ikon-btn" title="Reset PIN" data-pin="' + esc(u.Email) + '">' + I('key') + '</button></div>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div>';
      ctx.el.addEventListener('click', function (e) {
        if (e.target.closest('[data-baru]')) return formPengguna({});
        var u = e.target.closest('[data-ubah]'); if (u) return formPengguna(list.filter(function (x) { return x.Email === u.dataset.ubah; })[0]);
        var pn = e.target.closest('[data-pin]');
        if (pn) konfirmasi('Reset PIN?', 'PIN baru akan dibuat untuk <b>' + esc(pn.dataset.pin) + '</b>. PIN lama tidak berlaku lagi.', 'Reset PIN', '', 'key').then(function (ya) {
          if (ya) T('pengguna.resetPin', { Email: pn.dataset.pin }).then(function (r) { tampilPin(r.email, r.pin); }, galatKeToast);
        });
      });
    });
  }
});
function tampilPin(email, pin) { modal({ judul: 'PIN untuk ' + esc(email), isi: '<p>Berikan PIN ini kepada pengguna secara langsung. PIN <b>hanya tampil sekali</b>.</p><div class="pin-besar">' + esc(pin) + '</div>', tombol: [{ teks: 'Salin PIN', kelas: 'outline', aksi: function () { try { navigator.clipboard.writeText(pin); toast('PIN tersalin.'); } catch (e) { } return false; } }, { teks: 'Selesai', kelas: 'primary' }] }); }
function formPengguna(u) {
  var baru = !u.Email, peran = Sesi.peran('SA') ? ['Super Admin', 'Admin', 'Pelaksana', 'Ahli Penerangan', 'Manajer Proyek'] : ['Pelaksana', 'Ahli Penerangan', 'Manajer Proyek'];
  modal({
    judul: baru ? 'Tambah Pengguna' : 'Ubah Pengguna',
    isi: '<form id="fUs"><label class="fld"><span>Nama <i class="wajib">*</i></span><input class="inp" name="Nama" value="' + esc(u.Nama) + '"></label><label class="fld"><span>Email <i class="wajib">*</i></span><input class="inp" type="email" name="Email" value="' + esc(u.Email) + '"' + (baru ? '' : ' readonly') + '></label>' +
      '<div class="grid2"><label class="fld"><span>Peran</span><select class="inp" name="Peran">' + opsiSelect(peran, u.Peran || 'Pelaksana') + '</select></label><label class="fld"><span>Status</span><select class="inp" name="Status">' + opsiSelect(['Aktif', 'Nonaktif'], u.Status || 'Aktif') + '</select></label></div></form>',
    tombol: [{ teks: 'Batal', kelas: 'ghost' }, { teks: I('check') + ' Simpan', kelas: 'primary', aksi: function (t2, el) {
      return T('pengguna.save', nilaiForm($('#fUs', el)), { sesudah: [['pengguna.list', {}], ['auth.boot', {}]], lengkap: true }).then(function (res) {
        if (res.sesudah && res.sesudah[1] && res.sesudah[1].ok) Sesi.terapkanBoot(res.sesudah[1].data);
        toast('Pengguna disimpan.'); Router.muatUlang(); if (res.data.pin) tampilPin(res.data.email, res.data.pin);
      });
    } }]
  });
}

/* ================= PENGATURAN & LOG & MIGRASI ================= */
Router.daftar('pengaturan', {
  judul: 'Pengaturan & Log', kerangka: 'dash', peran: ['SA'],
  muat: function () { return [['pengaturan.get', {}]]; },
  render: function (ctx) {
    var st = ctx.st; st.tab = st.tab || 'umum';
    return (st.tab === 'log' ? Promise.all([Q('pengaturan.get', {}), Q('log.list', { limit: 300 }, { ttl: 10000 })]) : st.tab === 'teknik' ? Promise.all([Q('pengaturan.get', {}), muatTabelR()]) : Promise.all([Q('pengaturan.get', {})])).then(function (h) {
      if (ctx.basi()) return;
      var s = h[0];
      var tabs = '<div class="tabs">' + [['umum', 'Pengaturan'], ['teknik', 'Simulasi & Energi'], ['referensi', 'Acuan & Daya PLN'], ['log', 'Log Aktivitas'], ['migrasi', 'Migrasi Data']].map(function (t) { return '<button class="' + (st.tab === t[0] ? 'on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
      var isi = '';
      if (st.tab === 'umum') isi = '<form id="fSet" class="g-2"><div class="card"><div class="card-h"><div><h3>Parameter Perhitungan Default</h3><p>Bisa ditimpa per proyek dan per ruas jalan.</p></div><span class="ikon-bulat">' + I('cable') + '</span></div>' +
        '<div class="grid2"><label class="fld"><span>Toleransi Kabel Default (%)</span><div class="inp-sat"><input class="inp angka-besar" type="number" step="0.1" min="0" max="100" name="Toleransi_Kabel_Default_%" value="' + esc(s['Toleransi_Kabel_Default_%']) + '"><b>%</b></div></label><label class="fld"><span>Jarak Standar Tiang Default (m)</span><div class="inp-sat"><input class="inp angka-besar" type="number" step="0.5" min="10" max="100" name="Jarak_Standar_Tiang_Default_m" value="' + esc(s['Jarak_Standar_Tiang_Default_m']) + '"><b>m</b></div></label></div>' +
        '<p class="contoh" id="contohSet"></p><p class="bantu">Mengubah nilai ini menghitung ulang semua proyek yang belum disetujui dan tercatat di log.</p>' +
        '<label class="fld"><span>Pilihan Jenis Tiang (pisahkan koma)</span><input class="inp" name="Pilihan_Jenis_Tiang" value="' + esc(s.Pilihan_Jenis_Tiang) + '"></label><label class="fld"><span>Pilihan Jenis/Watt Lampu (pisahkan koma)</span><input class="inp" name="Pilihan_Jenis_Lampu" value="' + esc(s.Pilihan_Jenis_Lampu) + '"></label></div>' +
        '<div class="card"><div class="card-h"><div><h3>Perusahaan & Integrasi</h3><p>Dipakai di kop laporan dan email notifikasi.</p></div><span class="ikon-bulat">' + I('settings') + '</span></div>' +
        '<label class="fld"><span>Nama Perusahaan</span><input class="inp" name="Nama_Perusahaan" value="' + esc(s.Nama_Perusahaan) + '"></label><label class="fld"><span>Alamat Perusahaan</span><input class="inp" name="Alamat_Perusahaan" value="' + esc(s.Alamat_Perusahaan) + '"></label>' +
        '<label class="fld"><span>URL Logo (gambar publik)</span><input class="inp" name="Logo_URL" value="' + esc(s.Logo_URL) + '" placeholder="https://…/logo.png"></label><label class="fld"><span>URL Aplikasi (GitHub Pages)</span><input class="inp" name="URL_Aplikasi" value="' + esc(s.URL_Aplikasi) + '" placeholder="https://username.github.io/survey-pju"><span class="bantu">Dipakai untuk tautan di email.</span></label>' +
        '<label class="fld"><span>ID Folder Google Drive (foto & berkas)</span><input class="inp mono" name="ID_Folder_Drive" value="' + esc(s.ID_Folder_Drive) + '"></label><label class="fld"><span>Email Notifikasi Tambahan</span><input class="inp" name="Email_Notifikasi" value="' + esc(s.Email_Notifikasi) + '" placeholder="kantor@perusahaan.co.id"><span class="bantu">Ikut menerima email saat survey disetujui.</span></label>' +
        '<div class="toolbar"><button class="btn primary" type="submit">' + I('check') + ' Simpan Pengaturan</button><button class="btn" type="button" data-segar>' + I('refresh') + ' Muat ulang data dari Sheets</button></div></div></form>';
      if (st.tab === 'teknik') {
        var ang = function (k, lbl, sat, step, bantu) { return '<label class="fld"><span>' + lbl + '</span>' + (sat ? '<div class="inp-sat">' : '') + '<input class="inp" type="number" step="' + (step || 'any') + '" name="' + k + '" value="' + esc(s[k]) + '">' + (sat ? '<b>' + sat + '</b></div>' : '') + (bantu ? '<span class="bantu">' + bantu + '</span>' : '') + '</label>'; };
        isi = '<form id="fTek" class="g-2"><div class="card"><div class="card-h"><div><h3>Simulasi Pencahayaan</h3><p>Nilai awal saat simulasi baru dibuat. Bisa diubah per ruas.</p></div><span class="ikon-bulat">' + I('sun') + '</span></div>' +
          '<div class="grid2">' + ang('Faktor_Pemeliharaan_Default', 'Faktor Pemeliharaan (MF)', '', '0.01', 'Umumnya 0,7–0,9.') + ang('Maks_Grid_IES', 'Maks. titik grid IES', 'titik', '1', 'Batas hitung di perangkat agar tetap ringan.') + '</div>' +
          '<label class="fld"><span>Versi acuan aktif</span><input class="inp" name="Versi_Acuan_Aktif" value="' + esc(s.Versi_Acuan_Aktif) + '"><span class="bantu">Tercatat di setiap simulasi. Tabel acuan diubah di tab Acuan & Daya PLN.</span></label></div>' +
          '<div class="card"><div class="card-h"><div><h3>Energi & Daya PLN</h3><p>Default perhitungan per panel. Admin bisa menimpa per panel.</p></div><span class="ikon-bulat">' + I('zap') + '</span></div>' +
          '<label class="fld"><span>Metode VA default</span><select class="inp" name="Metode_VA_Default">' + opsiSelect([{ v: 'cos_margin', t: 'Faktor daya + margin (disarankan)' }, { v: 'cos', t: 'Faktor daya saja' }, { v: 'faktor', t: 'Faktor pengali tetap' }], s.Metode_VA_Default || 'cos_margin') + '</select></label>' +
          '<div class="grid2">' + ang('Faktor_Daya_Default', 'Faktor daya (cos φ)', '', '0.01') + ang('Margin_VA_Default_%', 'Margin VA', '%', '1') + ang('Faktor_VA_Default', 'Faktor pengali VA', '×', '0.01', 'Dipakai bila metode "faktor".') + ang('Faktor_Kebutuhan_Default', 'Faktor kebutuhan', '', '0.01') + ang('Faktor_Rugi_Driver_Default', 'Rugi driver', '%', '0.1') + ang('Ambang_3_Fasa_VA', 'Ambang 3 fasa', 'VA', '100', 'Di atas ini usulan otomatis 3 fasa (bisa dipaksa 1/3 fasa per panel).') + ang('Jam_Nyala_Default_jam', 'Jam nyala per hari', 'jam', '0.5') + ang('Hari_Per_Bulan', 'Hari per bulan', 'hari', '1') + '</div>' +
          ang('Tarif_PLN_per_kWh', 'Tarif PLN default', 'Rp/kWh', '0.01', 'Kosongkan bila belum diketahui. Tarif proyek menimpa nilai ini.') +
          '<div class="toolbar"><button class="btn primary" type="submit">' + I('check') + ' Simpan</button></div></div></form>' +
          '<div class="card" style="margin-top:16px"><div class="card-h"><div><h3>Tabel r permukaan jalan</h3><p>Koefisien luminansi tereduksi per kelas. Dipakai menghitung luminansi (Lavg, Uo, Ul), TI, dan iso kontur luminansi di Simulasi & Laporan.</p></div><span class="ikon-bulat">' + I('layers') + '</span></div>' +
          '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Kelas</th><th>Sumber</th><th class="r">Q0</th><th>Ukuran</th><th>Diunggah</th><th></th></tr></thead><tbody>' +
          ['R1', 'R2', 'R3', 'R4'].map(function (k) { var t = (h[1] || {})[k]; return '<tr><td><b>' + k + '</b></td><td>' + (t ? esc(t.nama) : '<span class="muted">belum ada (Lavg memakai perkiraan Q0 × E)</span>') + '</td><td class="r">' + (t ? fAngka(t.q0, 3) : '–') + '</td><td>' + (t ? t.tan.length + ' tanγ × ' + t.beta.length + ' β' : '–') + '</td><td>' + (t ? fTgl(t.diubah, 1) : '–') + '</td><td class="r" style="white-space:nowrap"><button class="btn btn-sm" type="button" data-unggahr="' + k + '">' + I('upload') + ' ' + (t ? 'Ganti' : 'Unggah') + '</button>' + (t ? ' <button class="btn btn-sm" type="button" data-hapusr="' + k + '" aria-label="Hapus tabel ' + k + '">' + I('trash') + '</button>' : '') + '</td></tr>'; }).join('') +
          '</tbody></table></div><input type="file" id="fileR" accept=".csv,.txt,.tab,.rtb,.dat,text/plain" hidden>' +
          '<p class="bantu" style="margin-top:8px">Format: CSV/TXT (bisa disalin dari Excel). Baris pertama sudut β 0 … 180, lalu tiap baris tan γ diikuti nilai r (boleh r×10⁴ seperti tabel CIE). Tanpa baris judul juga bisa: 20 nilai per baris mengikuti β dan tan γ standar CIE. Ambil dari tabel CIE 144 / DIALux / data pabrikan atau hasil ukur. Q0 dihitung dari tabel sebagai pengecekan (R1 ≈ 0,10, R2 ≈ 0,07, R3 ≈ 0,07, R4 ≈ 0,08).</p></div>';
      }
      if (st.tab === 'referensi') {
        var R0 = refData(null), cols = st.refTab === 'daya' ? [['Daya_VA', 'Daya (VA)', 'number'], ['Fase', 'Fasa', 'number'], ['Arus_MCB_A', 'MCB (A)', 'number'], ['Aktif', 'Aktif', 'text']] : [['Sumber', 'Sumber', 'text'], ['Klasifikasi_Jalan', 'Klasifikasi Jalan', 'text'], ['Konflik_Pejalan', 'Konflik', 'text'], ['Kelas_R', 'Kelas R', 'text'], ['Eavg_Target_lux', 'Eavg (lux)', 'number'], ['Rasio_Eavg_Emin_Maks', 'Rasio maks', 'number'], ['Lavg_Target_cd_m2', 'Lavg (cd/m²)', 'number'], ['Catatan', 'Catatan', 'text']];
        var rowsR = st.refTab === 'daya' ? R0.std.slice().sort(function (a, c) { return a.Fase - c.Fase || a.Daya_VA - c.Daya_VA; }) : R0.acuan;
        st.refRows = st.refRows && st.refRowsTab === (st.refTab || 'acuan') ? st.refRows : rowsR.map(function (r) { return Object.assign({}, r); }); st.refRowsTab = st.refTab || 'acuan';
        isi = '<div class="card"><div class="card-h"><div><h3>' + (st.refTab === 'daya' ? 'Daftar Daya Standar PLN' : 'Tabel Acuan Standar Pencahayaan') + '</h3><p>' + (st.refTab === 'daya' ? 'Pilihan daya yang dipakai kalkulator untuk membulatkan kebutuhan VA.' : 'Target Eavg, rasio, dan Lavg per klasifikasi jalan. Simulasi yang sudah ada ditandai perlu hitung ulang bila acuannya berubah.') + '</p></div><div class="seg"><button class="' + (st.refTab !== 'daya' ? 'on' : '') + '" data-rt="acuan">Acuan</button><button class="' + (st.refTab === 'daya' ? 'on' : '') + '" data-rt="daya">Daya PLN</button></div></div>' +
          '<div class="tbl-wrap"><table class="tbl"><thead><tr>' + cols.map(function (c) { return '<th>' + c[1] + '</th>'; }).join('') + '<th></th></tr></thead><tbody id="refBody">' + st.refRows.map(function (r, i) { return '<tr>' + cols.map(function (c) { return '<td><input class="inp" style="min-width:' + (c[2] === 'number' ? 80 : 120) + 'px" type="' + c[2] + '" step="any" data-r="' + i + '" data-k="' + c[0] + '" value="' + esc(r[c[0]] == null ? '' : r[c[0]]) + '"></td>'; }).join('') + '<td><button class="btn kecil" type="button" data-hapusref="' + i + '" aria-label="Hapus baris">' + I('trash') + '</button></td></tr>'; }).join('') + '</tbody></table></div>' +
          '<div class="toolbar" style="margin-top:12px"><button class="btn outline" type="button" data-tambahref>' + I('plus') + ' Tambah baris</button><button class="btn primary" type="button" data-simpanref>' + I('check') + ' Simpan tabel</button><button class="btn" type="button" data-batalref>Batalkan perubahan</button></div></div>';
      }
      if (st.tab === 'log') isi = '<div class="card"><div class="toolbar" style="margin-bottom:12px"><div class="inp-ikon cari">' + I('search') + '<input id="cariLog" placeholder="Cari email, aksi, ID…" value="' + esc(st.cari || '') + '"></div><button class="btn" data-segarlog>' + I('refresh') + ' Segarkan</button></div><div class="timeline" id="logList"></div></div>';
      if (st.tab === 'migrasi') isi = '<div class="card" style="max-width:820px"><div class="card-h"><div><h3>Migrasi dari spreadsheet versi lama</h3><p>Spreadsheet lama hanya dibaca. Data dicocokkan per nama kolom dan kunci (ID), aman diulang tanpa data dobel.</p></div><span class="ikon-bulat">' + I('database') + '</span></div>' +
        '<label class="fld"><span>ID atau URL spreadsheet lama</span><input class="inp mono" id="sumberMig" placeholder="https://docs.google.com/spreadsheets/d/…"></label>' +
        '<ol class="muted" style="margin:0 0 14px;padding-left:18px"><li>Tekan <b>Pindai</b> untuk melihat jumlah baris yang akan ditambah/diperbarui (belum menulis apa pun).</li><li>Tekan <b>Jalankan Migrasi</b>. Ulangi sesaat sebelum pindah ke versi baru untuk menangkap data terbaru.</li><li>Peran, status, dan PIN pengguna di aplikasi ini tidak ditimpa data lama.</li></ol>' +
        '<div class="toolbar"><button class="btn outline" data-pindai>' + I('search') + ' Pindai (dry-run)</button><button class="btn primary" data-jalan>' + I('database') + ' Jalankan Migrasi</button></div><div id="hasilMig" style="margin-top:14px"></div></div>' +
        '<div class="card" style="max-width:820px;margin-top:16px"><div class="card-h"><div><h3>Hubungkan jenis lampu lama ke Katalog Lampu</h3><p>Titik dari versi 1.0 menyimpan jenis lampu sebagai teks. Pilih lampu katalog yang sesuai agar simulasi & energi memakai data daya yang benar. Spreadsheet dicadangkan otomatis sebelum diterapkan; proyek terkunci tidak diubah.</p></div><span class="ikon-bulat">' + I('lamp') + '</span></div>' +
        '<div class="toolbar"><button class="btn outline" data-lpindai>' + I('search') + ' Pindai jenis lampu</button></div><div id="hasilLampu" style="margin-top:14px"></div></div>';
      ctx.el.innerHTML = '<div class="hal-h"><div><h1>Pengaturan & Log</h1><p>Nilai default sistem, integrasi, jejak perubahan, dan migrasi data.</p></div></div>' + tabs + isi;
      $$('[data-tab]', ctx.el).forEach(function (b) { b.onclick = function () { st.tab = b.dataset.tab; Router.tampilkan({ diam: true }); }; });
      if (st.tab === 'umum') {
        var f = $('#fSet', ctx.el), contoh = function () { var tol = +f['Toleransi_Kabel_Default_%'].value || 0, std = +f.Jarak_Standar_Tiang_Default_m.value || 0; $('#contohSet', ctx.el).textContent = fAngka(std) + ' m × (1 + ' + fAngka(tol) + '%) = ' + fAngka(Hitung.kabel(std, tol)) + ' m'; };
        contoh(); f.addEventListener('input', contoh);
        f.addEventListener('submit', function (e) { e.preventDefault(); var btn = $('button[type=submit]', f); btn.classList.add('sibuk'); T('pengaturan.save', nilaiForm(f), { sesudah: [['pengaturan.get', {}], ['auth.boot', {}]], lengkap: true }).then(function (r) { if (r.sesudah[1] && r.sesudah[1].ok) Sesi.terapkanBoot(r.sesudah[1].data); toast('Pengaturan disimpan' + (r.data.dihitungUlang ? '. ' + r.data.dihitungUlang + ' proyek dihitung ulang.' : '.')); App.gambarShell(); }, galatKeToast).then(function () { btn.classList.remove('sibuk'); }); });
        $('[data-segar]', ctx.el).onclick = function () { Data.hapusSemua(); Q('pengaturan.get', { _fresh: true }).then(function () { toast('Data dimuat ulang. Bila Anda mengedit langsung di Sheets, jalankan juga bersihkanCache() di Apps Script.', 'info', 6000); }); };
      }
      if (st.tab === 'teknik') {
        var kelasR = '', inR = $('#fileR', ctx.el);
        inR.onchange = function () {
          var fl = inR.files && inR.files[0]; inR.value = ''; if (!fl) return;
          if (fl.size > 200000) return toast('File tabel r terlalu besar.', 'warning');
          var rd = new FileReader();
          rd.onload = function () {
            var teks = String(rd.result || ''), t;
            try { t = Fotometri.bacaTabelR(teks); } catch (er) { return toast('Tabel r tidak terbaca: ' + er.message, 'error', 6000); }
            konfirmasi('Simpan tabel r ' + kelasR + '?', esc(fl.name) + ': ' + t.tan.length + ' baris tan γ × ' + t.beta.length + ' sudut β (' + t.skala + '). Q0 dari tabel = <b>' + fAngka(t.q0, 3) + '</b>' + (Hitung.Q0[kelasR] && Math.abs(t.q0 - Hitung.Q0[kelasR]) > 0.03 ? '<br><span style="color:#B45309">Q0 berbeda jauh dari nilai standar ' + kelasR + ' (' + fAngka(Hitung.Q0[kelasR], 2) + '). Periksa kembali file.</span>' : '') + '<br>Semua simulasi ruas kelas ' + kelasR + ' memakai tabel ini saat dihitung ulang.', 'Simpan', '', 'database').then(function (ya) {
              if (!ya) return;
              T('tabelr.save', { kelas: kelasR, teks: teks, nama: fl.name }, { sesudah: [['tabelr.list', {}]] }).then(function () { toast('Tabel r ' + kelasR + ' disimpan.'); Router.tampilkan({ diam: true }); }, galatKeToast);
            });
          };
          rd.readAsText(fl);
        };
        ctx.el.addEventListener('click', function (e) {
          var u = e.target.closest('[data-unggahr]'); if (u) { kelasR = u.dataset.unggahr; inR.click(); return; }
          var d = e.target.closest('[data-hapusr]'); if (d) {
            var k = d.dataset.hapusr;
            konfirmasi('Hapus tabel r ' + k + '?', 'Luminansi kelas ' + k + ' kembali memakai perkiraan Q0 × E.', 'Hapus', 'danger', 'trash').then(function (ya) { if (ya) T('tabelr.save', { kelas: k, teks: '' }, { sesudah: [['tabelr.list', {}]] }).then(function () { toast('Tabel r ' + k + ' dihapus.'); Router.tampilkan({ diam: true }); }, galatKeToast); });
          }
        });
        var ft = $('#fTek', ctx.el);
        ft.addEventListener('submit', function (e) { e.preventDefault(); var btn = $('button[type=submit]', ft); btn.classList.add('sibuk'); T('pengaturan.save', nilaiForm(ft), { sesudah: [['pengaturan.get', {}], ['auth.boot', {}]], lengkap: true }).then(function (r) { if (r.sesudah[1] && r.sesudah[1].ok) Sesi.terapkanBoot(r.sesudah[1].data); toast('Pengaturan simulasi & energi disimpan' + (r.data.dihitungUlang ? '. ' + r.data.dihitungUlang + ' proyek dihitung ulang.' : '.')); }, galatKeToast).then(function () { btn.classList.remove('sibuk'); }); });
      }
      if (st.tab === 'referensi') {
        ctx.el.addEventListener('input', function (e) { var t = e.target; if (t.dataset && t.dataset.k) st.refRows[+t.dataset.r][t.dataset.k] = t.value; });
        ctx.el.addEventListener('click', function (e) {
          var rt = e.target.closest('[data-rt]'); if (rt) { st.refTab = rt.dataset.rt; st.refRows = null; return Router.tampilkan({ diam: true }); }
          var hp = e.target.closest('[data-hapusref]'); if (hp) { st.refRows.splice(+hp.dataset.hapusref, 1); return Router.tampilkan({ diam: true }); }
          if (e.target.closest('[data-tambahref]')) { st.refRows.push(st.refTab === 'daya' ? { Fase: 1, Aktif: 'Ya' } : { Sumber: s.Versi_Acuan_Aktif || '' }); return Router.tampilkan({ diam: true }); }
          if (e.target.closest('[data-batalref]')) { st.refRows = null; return Router.tampilkan({ diam: true }); }
          var sv = e.target.closest('[data-simpanref]'); if (sv) {
            sv.classList.add('sibuk');
            T('referensi.save', { tab: st.refTab === 'daya' ? 'Daya_Standar_PLN' : 'Acuan_Standar', rows: st.refRows }, { sesudah: [['auth.boot', {}]], lengkap: true }).then(function (r) { if (r.sesudah && r.sesudah[0] && r.sesudah[0].ok) Sesi.terapkanBoot(r.sesudah[0].data); st.refRows = null; toast(r.data.n + ' baris disimpan.'); Router.tampilkan({ diam: true }); }, galatKeToast).then(function () { sv.classList.remove('sibuk'); });
          }
        });
      }
      if (st.tab === 'log') {
        var gambarLog = function () {
          var c = String(st.cari || '').toLowerCase(), L = h[1].filter(function (r) { return !c || JSON.stringify(r).toLowerCase().indexOf(c) > -1; }).slice(0, 300);
          $('#logList', ctx.el).innerHTML = L.length ? L.map(function (r) { return '<div class="t"><div><b>' + esc(r.Email) + '</b> · ' + esc(LABEL_AKSI[r.Aksi] || r.Aksi) + ' <span class="mono muted">' + esc(r.Objek) + '</span><br><small>' + fTgl(r.Waktu, 1) + '</small>' + (r.Nilai_Lama || r.Nilai_Baru ? '<div class="nilai">' + esc(r.Nilai_Lama || '–') + ' → ' + esc(r.Nilai_Baru || '–') + '</div>' : '') + '</div></div>'; }).join('') : '<p class="muted">Tidak ada log.</p>';
        };
        gambarLog();
        $('#cariLog', ctx.el).addEventListener('input', debounce(function () { st.cari = this.value; gambarLog(); }, 150));
        $('[data-segarlog]', ctx.el).onclick = function () { Q('log.list', { limit: 300 }, { paksa: true }).then(function () { Router.tampilkan({ diam: true }); }); };
      }
      if (st.tab === 'migrasi') {
        var jalankan = function (kering) {
          var s2 = $('#sumberMig', ctx.el).value.trim(); if (!s2) return toast('Isi ID/URL spreadsheet lama.', 'warning');
          var p = kering ? Q('migrasi.pindai', { sumber: s2 }, { paksa: true }) : konfirmasi('Jalankan migrasi?', 'Data dari spreadsheet lama akan ditulis ke spreadsheet aktif. Spreadsheet lama tidak diubah.', 'Jalankan', '', 'database').then(function (ya) { return ya ? T('migrasi.jalankan', { sumber: s2 }) : null; });
          p.then(function (r) {
            if (!r) return;
            $('#hasilMig', ctx.el).innerHTML = '<p><b>' + (r.dryRun ? 'Hasil pindai (belum ditulis)' : 'Migrasi selesai') + '</b> · sumber: ' + esc(r.sumber) + '</p><div class="tbl-wrap"><table class="tbl"><thead><tr><th>Tab</th><th class="r">Ditambah</th><th class="r">Diperbarui</th><th class="r">Dilewati</th></tr></thead><tbody>' +
              Object.keys(r.laporan).map(function (k) { var x = r.laporan[k]; return '<tr><td>' + esc(k) + '</td>' + (x.catatan ? '<td colspan="3" class="muted">' + esc(x.catatan) + '</td>' : '<td class="r">' + x.tambah + '</td><td class="r">' + x.perbarui + '</td><td class="r">' + x.lewati + '</td>') + '</tr>'; }).join('') + '</tbody></table></div>';
            if (!r.dryRun) { toast('Migrasi selesai.'); App.segarkanBoot(); }
          }, galatKeToast);
        };
        $('[data-pindai]', ctx.el).onclick = function () { jalankan(true); };
        $('[data-jalan]', ctx.el).onclick = function () { jalankan(false); };
        $('[data-lpindai]', ctx.el).onclick = function () {
          var btn = this; btn.classList.add('sibuk');
          Q('lampu.pindai', {}, { paksa: true }).then(function (r) {
            var el = $('#hasilLampu', ctx.el);
            if (!r.kelompok.length) { el.innerHTML = '<p class="info-biru">Semua titik sudah terhubung ke katalog. Tidak ada yang perlu dimigrasi.</p>'; return; }
            if (!r.katalog.length) { el.innerHTML = '<p class="muted">Katalog Lampu masih kosong. Tambahkan lampu di menu Katalog Lampu dulu.</p>'; return; }
            el.innerHTML = '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Jenis lampu tercatat</th><th class="r">Titik</th><th>Lampu katalog</th></tr></thead><tbody>' + r.kelompok.map(function (g, i) { return '<tr><td>' + esc(g.nilai) + (g.terkunci ? '<br><small class="muted">' + g.terkunci + ' di proyek terkunci (tidak diubah)</small>' : '') + '</td><td class="r">' + g.jumlah + '</td><td><select class="inp" data-lk="' + i + '">' + opsiSelect(r.katalog.map(function (k) { return { v: k.ID_Lampu, t: k.nama }; }), g.usulan, '— Lewati —') + '</select></td></tr>'; }).join('') + '</tbody></table></div><div class="toolbar" style="margin-top:12px"><button class="btn primary" data-lterap>' + I('check') + ' Terapkan</button></div>';
            $('[data-lterap]', el).onclick = function () {
              var peta = {}; $$('[data-lk]', el).forEach(function (sel) { if (sel.value) peta[r.kelompok[+sel.dataset.lk].nilai] = sel.value; });
              if (!Object.keys(peta).length) return toast('Pilih lampu katalog untuk minimal satu baris.', 'warning');
              var b2 = this;
              konfirmasi('Terapkan ke titik?', 'Spreadsheet dicadangkan dulu, lalu kolom lampu katalog diisi. Kolom teks lama tetap disimpan.', 'Terapkan', '', 'lamp').then(function (ya) {
                if (!ya) return; b2.classList.add('sibuk');
                T('lampu.terapkan', { peta: peta }, { batasMs: 120000 }).then(function (x) { el.innerHTML = '<p class="info-biru">' + x.titik + ' titik di ' + x.proyek + ' proyek terhubung ke katalog. <a class="link" href="' + esc(x.cadangan) + '" target="_blank" rel="noopener">Buka cadangan spreadsheet</a></p>'; toast('Migrasi lampu selesai.'); }, galatKeToast).then(function () { b2.classList.remove('sibuk'); });
              });
            };
          }, galatKeToast).then(function () { btn.classList.remove('sibuk'); });
        };
      }
    });
  }
});

/* ================= AKUN ================= */
Router.daftar('akun', {
  judul: 'Akun Saya', kerangka: 'dash',
  render: function (ctx) {
    return Offline.semua().then(function (antre) {
      if (ctx.basi()) return;
      var me = Sesi.me, nT = antre.filter(function (x) { return x.jenis === 'titik'; }).length, nF = antre.length - nT;
      ctx.el.innerHTML = '<div class="hal-h"><div><h1>Akun Saya</h1><p>Profil, keamanan, dan data offline di perangkat ini.</p></div></div><div class="g-2">' +
        '<div class="card"><div style="display:flex;gap:14px;align-items:center;margin-bottom:16px"><span class="avatar" style="width:56px;height:56px;font-size:18px">' + inisial(me.nama) + '</span><div><h3>' + esc(me.nama) + '</h3><div class="muted">' + esc(me.email) + '</div><span class="badge b-hijau" style="margin-top:6px">' + esc(me.peran) + '</span></div></div>' +
        '<form id="fPin"><h3 style="margin-bottom:10px">Ganti PIN</h3><div class="grid2"><label class="fld"><span>PIN lama</span><input class="inp" type="password" inputmode="numeric" maxlength="6" name="pinLama" autocomplete="current-password"></label><label class="fld"><span>PIN baru (6 digit)</span><input class="inp" type="password" inputmode="numeric" maxlength="6" name="pinBaru" autocomplete="new-password"></label></div><button class="btn outline" type="submit">' + I('key') + ' Simpan PIN</button></form></div>' +
        '<div class="card"><h3 style="margin-bottom:12px">Perangkat ini</h3><div class="daftar">' +
        '<div class="it"><span class="ikon-bulat ' + (antre.length ? 'kuning' : '') + '">' + I(antre.length ? 'cloud-off' : 'check-circle') + '</span><div><b>' + (antre.length ? nT + ' titik & ' + nF + ' foto belum terkirim' : 'Semua data terkirim') + '</b><small>' + (navigator.onLine === false ? 'Sedang offline. Data terkirim otomatis saat ada sinyal.' : 'Sinkron otomatis saat online.') + '</small></div>' + (antre.length ? '<button class="btn kecil kanan" data-sinkron>' + I('sync') + ' Kirim sekarang</button>' : '') + '</div>' +
        '<div class="it"><span class="ikon-bulat">' + I('install') + '</span><div><b>Pasang di layar utama</b><small>Android: menu ⋮ → Instal aplikasi. iPhone: Bagikan → Tambahkan ke Layar Utama.</small></div>' + (App.pasangPrompt ? '<button class="btn kecil kanan primary" data-pasang>Pasang</button>' : '') + '</div>' +
        '<div class="it"><span class="ikon-bulat">' + I('settings') + '</span><div><b>Versi aplikasi ' + VERSI_APP + '</b><small>Server ' + esc(API.versiServer || (Sesi.boot && Sesi.boot.versi) || '-') + ' · respons terakhir ' + API.lastMs + ' ms</small></div></div></div>' +
        '<button class="btn danger blok" data-keluar style="margin-top:16px">' + I('logout') + ' Keluar</button></div></div>';
      $('#fPin', ctx.el).addEventListener('submit', function (e) { e.preventDefault(); var v = nilaiForm(this), f = this; if (!/^\d{6}$/.test(v.pinBaru)) return toast('PIN baru harus 6 digit angka.', 'warning'); T('akun.gantiPin', v).then(function () { toast('PIN diganti.'); f.reset(); }, galatKeToast); });
      ctx.el.addEventListener('click', function (e) {
        if (e.target.closest('[data-sinkron]')) { Offline.sinkron().then(function () { Router.tampilkan({ diam: true }); }); toast('Mengirim data offline…', 'info'); }
        if (e.target.closest('[data-pasang]')) { App.pasangPrompt.prompt(); App.pasangPrompt = null; }
        if (e.target.closest('[data-keluar]')) {
          (antre.length ? konfirmasi('Keluar?', 'Masih ada <b>' + antre.length + '</b> data yang belum terkirim. Data tetap tersimpan di HP ini dan terkirim setelah Anda masuk lagi dengan akun yang sama.', 'Keluar', 'danger', 'cloud-off') : Promise.resolve(true)).then(function (ya) { if (ya) { Sesi.hapus(); location.hash = ''; App.tampilLogin(); } });
        }
      });
    });
  }
});

/* ================= VERIFIKASI QR (publik) ================= */
Router.daftar('verif', {
  judul: 'Verifikasi Laporan',
  render: function () {
    var r = Router.urai(), wadah = document.createElement('div');
    $('#awal').hidden = true; $('#login').hidden = true; $('#app').hidden = true;
    wadah.className = 'verif'; wadah.innerHTML = '<div class="card" style="width:min(520px,100%)"><div class="sk" style="height:200px"></div></div>';
    document.body.appendChild(wadah);
    return API.panggil('laporan.verif', { id: r.q.id, k: r.q.k }).then(function (d) {
      wadah.innerHTML = '<div class="card" style="width:min(520px,100%);display:grid;gap:14px">' + (d.valid ?
        '<div style="display:flex;gap:12px;align-items:center"><span class="ikon-bulat" style="width:52px;height:52px">' + I('check-circle') + '</span><div><h2>Laporan Asli</h2><div class="muted">Terverifikasi oleh sistem ' + esc(d.perusahaan) + '</div></div></div>' +
        '<table class="tbl"><tbody>' + [['No. Laporan', d.noLaporan], ['Proyek', d.nama], ['Lokasi', d.lokasi], ['Klien', d.klien], ['Status', d.status], ['Jumlah Tiang', d.tiang], ['Total Lampu', d.lampu], ['Jumlah Panel', d.panel], ['Total Jarak', fM(d.jarak)], ['Total Kabel', fM(d.kabel, 0)], ['Disetujui oleh', d.disetujuiOleh], ['Disetujui pada', fTgl(d.disetujuiPada, 1)]].map(function (x) { return '<tr><td class="muted">' + x[0] + '</td><td><b>' + esc(x[1]) + '</b></td></tr>'; }).join('') + '</tbody></table>'
        : '<div style="display:flex;gap:12px;align-items:center"><span class="ikon-bulat merah" style="width:52px;height:52px">' + I('alert') + '</span><div><h2>Tidak terverifikasi</h2><div class="muted">Kode QR tidak cocok dengan laporan yang disetujui di sistem.</div></div></div>') + '</div>';
    }, function (e) { wadah.innerHTML = '<div class="card">' + esc(e.message) + '</div>'; });
  }
});
