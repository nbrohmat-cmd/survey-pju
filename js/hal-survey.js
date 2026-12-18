/* hal-survey.js — Mode Survey (HP, offline-first), Layout Peta, Review & Persetujuan. */
'use strict';

/* ---------- pembantu bundle lokal (data server + operasi yang belum terkirim) */
function salinBundle(b) { return JSON.parse(JSON.stringify(b)); }
function terapkanOp(b, op) {
  var i = -1; b.titik.forEach(function (t, j) { if (t.ID_Titik === op.t.ID_Titik) i = j; });
  if (op.op === 'hapus') { if (i > -1) b.titik.splice(i, 1); return; }
  var baru = Object.assign({}, i > -1 ? b.titik[i] : { ID_Proyek: b.proyek.ID_Proyek, Surveyor: Sesi.uid(), Foto_URL: '' }, op.t, { Dihapus: '' });
  if (i > -1) b.titik[i] = baru; else b.titik.push(baru);
}
function bundleKerja(id) {
  return Promise.all([ambilProyek(id), Offline.untukProyek(id)]).then(function (h) {
    var b = salinBundle(h[0]), lokal = {};
    h[1].forEach(function (x) { if (x.jenis === 'titik') { terapkanOp(b, x); lokal[x.t.ID_Titik] = 1; } if (x.jenis === 'foto') { var t = b.titik.filter(function (q) { return q.ID_Titik === x.idTitik; })[0]; if (t) t._fotoLokal = x.data; } });
    b._lokal = lokal; b._offline = h[0]._offline;
    return b;
  });
}
function kelasGps(acc) { return acc == null ? 'gps-abu' : acc < 5 ? 'gps-hijau' : acc <= 15 ? 'gps-kuning' : 'gps-merah'; }
function ingatAtribut(t) { try { localStorage.setItem('pju_atribut', JSON.stringify({ Tipe_Ornamen: t.Tipe_Ornamen, Sisi_Jalan: t.Sisi_Jalan, Jenis_Tiang: t.Jenis_Tiang, Tinggi_Tiang_m: t.Tinggi_Tiang_m, Jenis_Watt_Lampu: t.Jenis_Watt_Lampu, ID_Lampu: t.ID_Lampu })); } catch (e) { } }
function atributTerakhir() { try { return JSON.parse(localStorage.getItem('pju_atribut') || '{}'); } catch (e) { return {}; } }

/* ================= MODE SURVEY ================= */
Router.daftar('survey', {
  judul: 'Mode Survey', penuh: true, tanpaSegarDiam: true, kerangka: 'peta', peran: ['SA', 'AD', 'PL'],
  muat: function (c) { return c.args && c.args[0] ? [['proyek.get', { id: c.args[0] }]] : []; },
  render: function (ctx) {
    var id = pastikanProyek(ctx, 'survey'); if (!id) { document.body.classList.remove('peta-penuh'); return; }
    return bundleKerja(id).then(function (b) { if (ctx.basi()) return; mulaiSurvey(ctx, id, b); });
  }
});

function mulaiSurvey(ctx, id, b) {
  var S = { b: b, h: null, mode: 'normal', gps: null, map: null, lapis: null, undo: [], ruas: '', pertamaGps: true };
  var urutRuas = b.ruas.slice().sort(function (a, c) { return Hitung.num(a.Urutan) - Hitung.num(c.Urutan); });
  var simpanRuas = 'pju_ruas_' + id;
  S.ruas = localStorage.getItem(simpanRuas) || (urutRuas[0] && urutRuas[0].ID_Ruas) || '';
  if (!urutRuas.some(function (r) { return r.ID_Ruas === S.ruas; })) S.ruas = (urutRuas[0] && urutRuas[0].ID_Ruas) || '';
  var boleh = b.bolehTulis !== false;
  App.judul('Survey / ' + esc(b.proyek.Nama_Proyek));
  ctx.el.innerHTML = '<div class="survey"><div id="petaSurvey"></div>' +
    '<div class="sv-atas"><div class="sv-kartu"><div class="baris1"><div style="min-width:0;flex:1"><small>' + esc(b.proyek.Nama_Proyek) + ' · Ruas aktif</small>' +
    '<select id="svRuas" aria-label="Ruas aktif">' + (urutRuas.length ? urutRuas.map(function (r) { return '<option value="' + esc(r.ID_Ruas) + '"' + (r.ID_Ruas === S.ruas ? ' selected' : '') + '>' + esc(r.Nama_Jalan) + '</option>'; }).join('') : '<option value="">Belum ada ruas</option>') + (Sesi.peran('SA', 'AD') ? '<option value="__baru">+ Tambah ruas…</option>' : '') + '</select></div>' +
    '<span class="gps-chip gps-abu" id="svGps">GPS …</span></div><div class="sv-stat" id="svStat"></div></div>' +
    '<div style="display:flex;gap:8px;flex-wrap:wrap"><button class="banner" id="svOff" hidden></button><button class="banner mode" id="svMode" hidden></button>' +
    (!boleh ? '<span class="banner">' + I('lock') + ' Proyek ' + esc(b.proyek.Status) + ': hanya lihat</span>' : '') +
    (boleh && (b.proyek.Status === 'Survey' || b.proyek.Status === 'Revisi') ? '<button class="banner" id="svAjukan" style="background:#fff;color:var(--primary-dark)">' + I('send') + ' Survei selesai → Simulasi</button>' : '') + '</div></div>' +
    '<div class="peta-kontrol"><div class="grp"><button id="svLokasi" title="Lokasi saya" class="hijau">' + I('target') + '</button></div><div class="grp"><button id="svZin" title="Perbesar">' + I('plus') + '</button><button id="svZout" title="Perkecil">' + I('minus') + '</button></div><div class="grp"><button id="svUndo" title="Batalkan">' + I('undo') + '</button></div></div>' +
    (boleh ? '<div class="sv-bawah"><button class="sv-alat" data-mode="manual">' + I('pin-plus') + 'Tandai Tiang</button><button class="sv-alat" id="svPanel">' + I('zap') + 'Tandai Panel</button>' +
      '<button class="sv-utama" id="svTandai"><span class="b">' + I('plus') + '</span>Tandai Tiang<br>di Sini</button>' +
      '<button class="sv-alat" data-mode="geser">' + I('move') + 'Geser</button><button class="sv-alat" data-mode="sisip">' + I('insert') + 'Sisipkan</button><button class="sv-alat merah" data-mode="hapus">' + I('trash') + 'Hapus</button></div>' : '') + '</div>';

  function hitung() { S.h = hitungBundle(S.b); }
  function statRuas() {
    var R = S.h.ruas[S.ruas] || { Jumlah_Tiang: 0, Jumlah_Single: 0, Jumlah_Double: 0, Jumlah_Lampu: 0, Total_Jarak_m: 0, Total_Kabel_m: 0, Toleransi: Sesi.setelan().toleransi };
    $('#svStat', ctx.el).innerHTML = '<div><small>Tiang</small><b>' + R.Jumlah_Tiang + '</b><em>S:' + R.Jumlah_Single + ' / D:' + R.Jumlah_Double + '</em></div><div><small>Lampu</small><b>' + R.Jumlah_Lampu + '</b><em>titik</em></div><div><small>Panel</small><b>' + S.h.total.Jumlah_Panel + '</b><em>KWH</em></div><div><small>Jarak</small><b>' + fAngka(R.Total_Jarak_m, 0) + ' m</b><em>ruas</em></div><div class="hijau"><small>Kabel</small><b>' + fAngka(R.Total_Kabel_m, 0) + ' m</b><em>+' + fAngka(R.Toleransi) + '%</em></div>';
  }
  function gambar() {
    hitung(); statRuas();
    if (S.lapis) S.map.removeLayer(S.lapis);
    var catatanTitik = {}; (S.b.catatan || []).forEach(function (c) { if (c.ID_Titik && c.Status === 'Terbuka') catatanTitik[c.ID_Titik] = 1; });
    S.lapis = Peta.gambar(S.map, S.b, S.h, {
      geser: S.mode === 'geser', lokal: S.b._lokal, catatanTitik: catatanTitik,
      klikTitik: function (t) { if (S.mode === 'hapus') return hapusTitik(t); if (S.mode === 'sisip' || S.mode === 'manual') return; formTitik(t); },
      geserTitik: function (t, ll) { var lama = { Latitude: t.Latitude, Longitude: t.Longitude }; kirim({ op: 'simpan', t: Object.assign(bersihkanT(t), { Latitude: +ll.lat.toFixed(7), Longitude: +ll.lng.toFixed(7) }) }, { op: 'simpan', t: Object.assign(bersihkanT(t), lama) }); toast('Posisi tiang digeser.'); },
      klikBentang: S.mode === 'sisip' ? function (bt, ll) { sisipkan(bt, ll); } : null
    });
  }
  function bersihkanT(t) { var o = {}; ['ID_Titik', 'Jenis_Titik', 'ID_Ruas', 'No_Tiang', 'Latitude', 'Longitude', 'Akurasi_GPS_m', 'Tipe_Ornamen', 'ID_Panel_Sumber', 'Sisi_Jalan', 'Jenis_Tiang', 'Tinggi_Tiang_m', 'Jenis_Watt_Lampu', 'ID_Lampu', 'Kondisi_Lokasi', 'Catatan', 'Waktu_Survey'].forEach(function (k) { if (t[k] !== undefined) o[k] = t[k]; }); return o; }
  /** Terapkan lokal (instan) + antre ke outbox; balik = operasi kebalikan untuk Undo */
  function kirim(op, balik, foto) {
    terapkanOp(S.b, op); S.b._lokal[op.t.ID_Titik] = 1;
    if (balik !== false) S.undo.push(balik); if (S.undo.length > 30) S.undo.shift();
    gambar();
    var p = Offline.antre({ jenis: 'titik', idProyek: id, op: op.op, t: op.t });
    if (foto) p = p.then(function () { return Offline.antre({ jenis: 'foto', idProyek: id, idTitik: op.t.ID_Titik, data: foto }); });
    return p;
  }
  function setMode(m) {
    S.mode = S.mode === m ? 'normal' : m;
    $$('.sv-alat[data-mode]', ctx.el).forEach(function (x) { x.classList.toggle('on', x.dataset.mode === S.mode); });
    var teks = { manual: 'Ketuk peta untuk menandai tiang', geser: 'Seret tiang ke posisi baru', sisip: 'Ketuk garis antara dua tiang', hapus: 'Ketuk tiang yang akan dihapus' }[S.mode];
    var bm = $('#svMode', ctx.el); bm.hidden = !teks; bm.innerHTML = teks ? I('x') + ' ' + teks : '';
    gambar();
  }
  function noBerikut(idRuas) { var mx = 0; S.b.titik.forEach(function (t) { if (t.Jenis_Titik !== 'Panel' && t.ID_Ruas === idRuas) mx = Math.max(mx, Hitung.num((S.h.titik[t.ID_Titik] || {}).No_Tiang, 0)); }); return mx + 1; }
  function panelRuas(idRuas) { var r = S.b.ruas.filter(function (x) { return x.ID_Ruas === idRuas; })[0]; return (r && r.ID_Panel_Sumber) || ''; }
  function cekRuas() { if (!S.ruas) { toast('Pilih atau tambahkan ruas jalan dulu.', 'warning'); return false; } return true; }
  function titikBaru(lat, lon, acc, ekstra) {
    var a = atributTerakhir();
    return Object.assign({ ID_Titik: uuid(), Jenis_Titik: 'Tiang', ID_Ruas: S.ruas, No_Tiang: noBerikut(S.ruas), Latitude: +lat.toFixed(7), Longitude: +lon.toFixed(7), Akurasi_GPS_m: acc == null ? '' : Math.round(acc * 10) / 10, Tipe_Ornamen: a.Tipe_Ornamen || 'Single', ID_Panel_Sumber: panelRuas(S.ruas), Sisi_Jalan: a.Sisi_Jalan || 'Kiri', Jenis_Tiang: a.Jenis_Tiang || '', Tinggi_Tiang_m: a.Tinggi_Tiang_m || '', Jenis_Watt_Lampu: a.Jenis_Watt_Lampu || '', ID_Lampu: a.ID_Lampu || '', Kondisi_Lokasi: 'Bebas', Catatan: '', Waktu_Survey: waktuLokal() }, ekstra || {});
  }
  function peringatanLokasi(lat, lon) {
    var p = S.b.titik.filter(Hitung.aktif)[0]; if (!p) return [];
    var ck = Hitung.cekKoordinat(lat, lon, { lat: Hitung.num(p.Latitude), lon: Hitung.num(p.Longitude) }); return ck.peringatan || [];
  }
  function tandaiGps(jenis) {
    if (jenis !== 'Panel' && !cekRuas()) return;
    if (!S.gps) return toast('Menunggu sinyal GPS… Pastikan izin lokasi aktif, atau pakai "Tandai Tiang" lalu ketuk peta.', 'warning', 5000);
    var g = S.gps, lanjut = g.acc > 15 ? konfirmasi('Akurasi GPS buruk', 'Akurasi saat ini <b>' + fAngka(g.acc) + ' m</b> (merah). Tunggu beberapa detik di tempat terbuka agar lebih akurat, atau tetap simpan?', 'Tetap simpan', '', 'gps-off') : Promise.resolve(true);
    lanjut.then(function (ya) { if (!ya) return; formTitik(jenis === 'Panel' ? titikBaru(g.lat, g.lon, g.acc, { Jenis_Titik: 'Panel', ID_Ruas: '', No_Tiang: '', Tipe_Ornamen: '', Catatan: '' }) : titikBaru(g.lat, g.lon, g.acc), true); });
  }
  function sisipkan(bt, ll) {
    if (!cekRuas()) return;
    var noDari = bt.Panel ? 0 : Hitung.num((S.h.titik[bt.ID_Dari] || {}).No_Tiang, 0);
    formTitik(titikBaru(ll.lat, ll.lng, null, { ID_Ruas: bt.ID_Ruas, No_Tiang: noDari + 0.5, ID_Panel_Sumber: panelRuas(bt.ID_Ruas) }), true);
    setMode('sisip');
  }
  function hapusTitik(t) {
    var h = S.h.titik[t.ID_Titik] || {};
    konfirmasi('Hapus ' + (t.Jenis_Titik === 'Panel' ? 'panel KWH ' : 'tiang #') + h.No_Tiang + '?', 'Nomor tiang setelahnya akan menyesuaikan. Bisa dibatalkan dengan tombol Undo.', 'Hapus', 'danger', 'trash').then(function (ya) {
      if (ya) { kirim({ op: 'hapus', t: { ID_Titik: t.ID_Titik } }, { op: 'simpan', t: bersihkanT(t) }); toast('Titik dihapus.'); }
    });
  }

  /* ---------- lembar atribut tiang/panel */
  function formTitik(t, baru) {
    var panel = t.Jenis_Titik === 'Panel', s = Sesi.setelan(), kondisi = String(t.Kondisi_Lokasi || '').split(',').map(function (x) { return x.trim(); }).filter(String);
    var panelOps = S.b.titik.filter(function (x) { return x.Jenis_Titik === 'Panel' && Hitung.aktif(x); }).map(function (x) { return { v: x.ID_Titik, t: 'Panel KWH ' + ((S.h.titik[x.ID_Titik] || {}).No_Tiang || '?') + (x.Catatan ? ' · ' + x.Catatan : '') }; });
    var jt = s.jenisTiang.length ? s.jenisTiang : ['Oktagonal Galvanis', 'Bulat Galvanis', 'Besi Cat', 'Beton'];
    var jl = s.jenisLampu.length ? s.jenisLampu : ['LED 40W', 'LED 60W', 'LED 90W', 'LED 120W'];
    var katLampu = refData(S.b).katalog.filter(function (k) { return k.Aktif !== 'Tidak' || k.ID_Lampu === t.ID_Lampu; }), katMap = katalogBy(S.b);
    var foto = null, kerja = Object.assign({}, t);
    var pratinjau = function () {
      var c = salinBundle({ proyek: S.b.proyek, ruas: S.b.ruas, titik: S.b.titik }); terapkanOp(c, { op: 'simpan', t: kerja });
      var hh = Hitung.proyek(c.proyek, c.ruas, c.titik, s), x = hh.titik[kerja.ID_Titik] || {}, ef = Hitung.efektif(S.b.ruas.filter(function (r) { return r.ID_Ruas === kerja.ID_Ruas; })[0], S.b.proyek, s);
      return { x: x, ef: ef };
    };
    var chipInfo = function () {
      if (panel) return '';
      var p = pratinjau(), lebih = p.x.Melebihi_Standar === 'Ya';
      return '<span class="chip-info' + (lebih ? ' kuning' : '') + '">' + I(lebih ? 'alert' : 'ruler') + ' Jarak: ' + fAngka(p.x.Jarak_Dari_Tiang_Sebelumnya_m || 0) + ' m</span><span class="chip-info">' + I('cable') + ' Kabel: ' + fAngka(p.x.Panjang_Kabel_m || 0) + ' m (+' + fAngka(p.ef.tol) + '%)</span>' + (lebih ? '<span class="chip-info kuning">Melebihi standar ' + fAngka(p.ef.std) + ' m</span>' : '');
    };
    var no = panel ? 'Panel KWH ' + ((S.h.titik[t.ID_Titik] || {}).No_Tiang || (S.h.total.Jumlah_Panel + 1)) : 'Tiang #' + (baru ? (t.No_Tiang % 1 ? 'sisipan' : t.No_Tiang) : (S.h.titik[t.ID_Titik] || {}).No_Tiang);
    var isi = '<div class="mono muted" style="margin:-6px 0 12px">' + Hitung.num(t.Latitude).toFixed(6) + ', ' + Hitung.num(t.Longitude).toFixed(6) + (t.Akurasi_GPS_m !== '' && t.Akurasi_GPS_m != null ? ' · ±' + fAngka(t.Akurasi_GPS_m) + ' m' : '') + '</div>' +
      '<div class="chips" id="ftInfo" style="margin-bottom:16px">' + chipInfo() + '</div><form id="fTitik">' +
      (panel ? '<label class="fld"><span>Nama / keterangan panel</span><input class="inp" name="Catatan" value="' + esc(t.Catatan) + '" placeholder="mis. KWH dekat pos ronda"></label>' :
        '<div class="fld"><span class="fld-lbl">Tipe Ornamen <i class="wajib">*</i></span><div class="seg" data-seg="Tipe_Ornamen">' + ['Single', 'Double'].map(function (o) { return '<button type="button" data-v="' + o + '" class="' + (t.Tipe_Ornamen === o ? 'on' : '') + '">' + o + '<span class="lb">' + (o === 'Single' ? 1 : 2) + ' lampu</span></button>'; }).join('') + '</div></div>' +
        '<div class="grid2"><label class="fld"><span>Ruas Jalan <i class="wajib">*</i></span><select class="inp" name="ID_Ruas">' + opsiSelect(urutRuas.map(function (r) { return { v: r.ID_Ruas, t: r.Nama_Jalan }; }), t.ID_Ruas) + '</select></label>' +
        '<label class="fld"><span>Panel Sumber</span><select class="inp" name="ID_Panel_Sumber">' + opsiSelect(panelOps, t.ID_Panel_Sumber, panelOps.length ? '— Pilih panel —' : 'Belum ada panel') + '</select></label></div>' +
        '<div class="fld"><span class="fld-lbl">Sisi Jalan</span><div class="seg" data-seg="Sisi_Jalan">' + ['Kiri', 'Kanan', 'Median', 'Berselang', 'Berhadapan'].map(function (o) { return '<button type="button" data-v="' + o + '" class="' + (t.Sisi_Jalan === o ? 'on' : '') + '">' + o + '</button>'; }).join('') + '</div></div>' +
        '<div class="grid2"><label class="fld"><span>Jenis Tiang</span><select class="inp" name="Jenis_Tiang">' + opsiSelect(jt, t.Jenis_Tiang, '— Pilih —') + '</select></label><label class="fld"><span>Tinggi Tiang</span><div class="inp-sat"><input class="inp" type="number" inputmode="decimal" step="0.5" min="0" max="50" name="Tinggi_Tiang_m" value="' + esc(t.Tinggi_Tiang_m) + '"><b>m</b></div></label></div>' +
        (katLampu.length ? '<label class="fld"><span>Lampu (Katalog)</span><select class="inp" name="ID_Lampu">' + opsiSelect(katLampu.map(function (k) { return { v: k.ID_Lampu, t: namaLampu(k) }; }), t.ID_Lampu, '— Pilih lampu —') + '</select>' + (t.Jenis_Watt_Lampu && !t.ID_Lampu ? '<small class="bantu">Data lama: ' + esc(t.Jenis_Watt_Lampu) + '</small>' : '') + '</label>'
          : '<label class="fld"><span>Jenis/Watt Lampu</span><select class="inp" name="Jenis_Watt_Lampu">' + opsiSelect(jl, t.Jenis_Watt_Lampu, '— Pilih —') + '</select><small class="bantu">Katalog lampu masih kosong. Admin/Ahli Penerangan bisa mengisinya di menu Katalog Lampu.</small></label>') +
        '<div class="fld"><span class="fld-lbl">Kondisi Lokasi</span><div class="chips" id="ftKondisi">' + ['Bebas', 'Pohon', 'Kabel', 'Saluran', 'Bangunan'].map(function (k) { return '<button type="button" class="chip' + (kondisi.indexOf(k) > -1 ? ' on' : '') + '" data-k="' + k + '">' + k + '</button>'; }).join('') + '</div></div>' +
        '<label class="fld"><span>Catatan</span><textarea class="inp" name="Catatan" rows="2">' + esc(t.Catatan) + '</textarea></label>') +
      '<div class="fld"><span class="fld-lbl">Foto lokasi</span><label class="foto-drop" id="ftFoto">' + (t._fotoLokal || t.Foto_URL ? '<img src="' + esc(t._fotoLokal || t.Foto_URL) + '" alt="Foto tiang">' : '<span>' + I('camera') + '<br>Ambil foto (kamera)</span>') + '<input type="file" accept="image/*" capture="environment"></label></div></form>' +
      (!baru ? '<div class="toolbar" style="margin-top:4px"><a class="btn kecil outline" target="_blank" rel="noopener" href="' + Peta.gmaps(t.Latitude, t.Longitude) + '">' + I('nav') + ' Navigasi ke titik</a><button class="btn kecil" type="button" id="ftRiwayat">' + I('history') + ' Riwayat</button></div><div id="ftRiwayatIsi"></div>' : '');
    var m = modal({
      sheet: true, judul: no, isi: isi,
      tombol: boleh ? [{ teks: I('check-circle') + ' Simpan Titik', kelas: 'primary besar', aksi: function (tutup, el) {
        var v = nilaiForm($('#fTitik', el));
        Object.assign(kerja, v);
        if (v.ID_Lampu !== undefined && katMap[v.ID_Lampu]) kerja.Jenis_Watt_Lampu = namaLampu(katMap[v.ID_Lampu]);
        if (!panel) { $$('.seg', el).forEach(function (sg) { var on = $('button.on', sg); kerja[sg.dataset.seg] = on ? on.dataset.v : ''; }); kerja.Kondisi_Lokasi = $$('#ftKondisi .chip.on', el).map(function (c) { return c.dataset.k; }).join(', '); }
        if (!panel && !kerja.ID_Ruas) { toast('Pilih ruas jalan.', 'warning'); return false; }
        if (!panel && kerja.ID_Ruas !== t.ID_Ruas && !baru) kerja.No_Tiang = noBerikut(kerja.ID_Ruas);
        var w = baru ? peringatanLokasi(kerja.Latitude, kerja.Longitude) : [];
        var simpan = function () {
          if (!panel) ingatAtribut(kerja);
          kirim({ op: 'simpan', t: bersihkanT(kerja) }, baru ? { op: 'hapus', t: { ID_Titik: kerja.ID_Titik } } : { op: 'simpan', t: bersihkanT(t) }, foto).then(function () {
            var x = S.h.titik[kerja.ID_Titik] || {};
            toast((panel ? 'Panel' : 'Tiang #' + x.No_Tiang) + ' tersimpan' + (navigator.onLine === false ? ' di HP (offline).' : '.') + (x.Melebihi_Standar === 'Ya' ? ' Bentang melebihi standar.' : ''), x.Melebihi_Standar === 'Ya' ? 'warning' : 'success');
          });
          tutup();
        };
        if (w.length) { konfirmasi('Periksa lokasi', esc(w.join(' ')) + ' Tetap simpan?', 'Tetap simpan', '', 'alert').then(function (ya) { if (ya) simpan(); }); return false; }
        simpan(); return false;
      } }, { teks: 'Batal', kelas: 'ghost' }].concat(!baru ? [{ teks: I('trash') + ' Hapus titik', kelas: 'danger', aksi: function (tutup) { tutup(); hapusTitik(t); return false; } }] : []) : [{ teks: 'Tutup', kelas: 'ghost' }],
      saatBuka: function (el) {
        var segarInfo = function () { if (panel) return; var v = nilaiForm($('#fTitik', el)); kerja.ID_Ruas = v.ID_Ruas; $$('.seg', el).forEach(function (sg) { var on = $('button.on', sg); if (on) kerja[sg.dataset.seg] = on.dataset.v; }); $('#ftInfo', el).innerHTML = chipInfo(); };
        el.addEventListener('click', function (e) {
          var sb = e.target.closest('.seg button'); if (sb) { $$('button', sb.parentNode).forEach(function (x) { x.classList.toggle('on', x === sb); }); segarInfo(); }
          var ck = e.target.closest('#ftKondisi .chip'); if (ck) { ck.classList.toggle('on'); if (ck.dataset.k === 'Bebas' && ck.classList.contains('on')) $$('#ftKondisi .chip', el).forEach(function (x) { if (x !== ck) x.classList.remove('on'); }); else if (ck.classList.contains('on')) { var bb = $('#ftKondisi [data-k=Bebas]', el); if (bb) bb.classList.remove('on'); } }
          if (e.target.closest('#ftRiwayat')) {
            var w2 = $('#ftRiwayatIsi', el); w2.innerHTML = '<div class="sk" style="height:60px;margin-top:10px"></div>';
            Q('titik.riwayat', { id: t.ID_Titik }, { ttl: 5000 }).then(function (r) { w2.innerHTML = '<div class="timeline" style="margin-top:8px">' + (r.length ? r.map(function (x) { return '<div class="t"><div><b>' + esc(LABEL_AKSI[x.Aksi] || x.Aksi) + '</b> · ' + esc(x.Email) + '<br><small>' + fTgl(x.Waktu, 1) + '</small><div class="nilai">' + esc(x.Nilai_Baru) + '</div></div></div>'; }).join('') : '<p class="muted">Belum ada riwayat di server.</p>') + '</div>'; }, function (e2) { w2.innerHTML = '<p class="err">' + esc(e2.message) + '</p>'; });
          }
        });
        var sel = $('select[name=ID_Ruas]', el); if (sel) sel.addEventListener('change', segarInfo);
        $('#ftFoto input', el).addEventListener('change', function () {
          var f = this.files[0]; if (!f) return;
          kompresFoto(f).then(function (d) { foto = d; $('#ftFoto', el).firstChild.outerHTML = '<img src="' + d + '" alt="Foto tiang">'; if (!$('#ftFoto img', el)) $('#ftFoto', el).insertAdjacentHTML('afterbegin', '<img src="' + d + '">'); }, galatKeToast);
        });
      }
    });
    return m;
  }

  /* ---------- peta, GPS, kontrol */
  ctx.nanti(function () {
    S.map = Peta.buat($('#petaSurvey', ctx.el), { toggle: false, paksaLapis: 'satelit' });
    gambar();
    if (!Peta.pas(S.map, S.b.titik, 80)) S.map.setView([-2.5, 118], 5);
    S.map.on('click', function (e) {
      if (S.mode === 'manual' && boleh) { if (!cekRuas()) return; formTitik(titikBaru(e.latlng.lat, e.latlng.lng, null), true); }
    });
    var mSaya = null, cSaya = null;
    if (navigator.geolocation) {
      var wid = navigator.geolocation.watchPosition(function (p) {
        S.gps = { lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy };
        var chip = $('#svGps', ctx.el); if (chip) { chip.className = 'gps-chip ' + kelasGps(S.gps.acc); chip.textContent = 'GPS ' + fAngka(S.gps.acc, 0) + ' m'; }
        var ll = [S.gps.lat, S.gps.lon];
        if (!mSaya) { mSaya = L.marker(ll, { icon: L.divIcon({ className: '', iconSize: [18, 18], iconAnchor: [9, 9], html: '<div class="mk-saya"></div>' }), interactive: false, zIndexOffset: 1000 }).addTo(S.map); cSaya = L.circle(ll, { radius: S.gps.acc, color: '#2563EB', weight: 1, fillOpacity: .08, interactive: false }).addTo(S.map); }
        else { mSaya.setLatLng(ll); cSaya.setLatLng(ll).setRadius(S.gps.acc); }
        if (S.pertamaGps) { S.pertamaGps = false; if (!S.b.titik.length) S.map.setView(ll, 18); }
      }, function (er) { var chip = $('#svGps', ctx.el); if (chip) { chip.className = 'gps-chip gps-merah'; chip.textContent = er.code === 1 ? 'GPS ditolak' : 'GPS tidak ada'; } }, { enableHighAccuracy: true, maximumAge: 0, timeout: 25000 });
      ctx.bersih(function () { navigator.geolocation.clearWatch(wid); });
    }
    ctx.bersih(function () { try { S.map.remove(); } catch (e) { } });
  });
  var lepas = Offline.dengar(function (n, sibuk, idP, idTitik, url) {
    if (n === -1 && idP === id) { // titik terkirim → ambil data server terbaru + operasi yang masih antre
      bundleKerja(id).then(function (nb) { if (ctx.basi()) return; nb.catatan = nb.catatan || []; S.b = nb; if (S.map) gambar(); });
      return;
    }
    if (n === -2 && idP === id) { S.b.titik.forEach(function (t) { if (t.ID_Titik === idTitik) { t.Foto_URL = url; delete t._fotoLokal; } }); return; }
    var off = $('#svOff', ctx.el); if (!off) return;
    off.hidden = !(n > 0 || navigator.onLine === false);
    off.innerHTML = I(sibuk ? 'sync' : 'cloud-off') + ' ' + (navigator.onLine === false ? 'Offline · ' + n + ' data belum terkirim' : sibuk ? 'Menyinkron ' + n + ' data…' : n + ' data belum terkirim · ketuk untuk kirim');
  });
  ctx.bersih(lepas); Offline.kabar();

  ctx.el.addEventListener('click', function (e) {
    var md = e.target.closest('.sv-alat[data-mode]'); if (md) return setMode(md.dataset.mode);
    if (e.target.closest('#svMode')) return setMode(S.mode);
    if (e.target.closest('#svTandai')) { if (S.mode !== 'normal') setMode(S.mode); return tandaiGps('Tiang'); }
    if (e.target.closest('#svPanel')) return tandaiGps('Panel');
    if (e.target.closest('#svLokasi')) { if (S.gps) S.map.setView([S.gps.lat, S.gps.lon], Math.max(S.map.getZoom(), 18)); else toast('Menunggu sinyal GPS…', 'info'); return; }
    if (e.target.closest('#svZin')) return S.map.zoomIn();
    if (e.target.closest('#svZout')) return S.map.zoomOut();
    if (e.target.closest('#svOff')) { Offline.sinkron(); return; }
    if (e.target.closest('#svUndo')) { var u = S.undo.pop(); if (!u) return toast('Tidak ada yang bisa dibatalkan.', 'info'); kirim(u, false); toast('Dibatalkan.', 'info'); return; }
    if (e.target.closest('#svAjukan')) {
      Offline.jumlah().then(function (n) {
        if (n) return toast('Masih ada ' + n + ' data belum terkirim. Tunggu sinkron selesai.', 'warning');
        konfirmasi('Survei selesai?', 'Proyek pindah ke tahap Simulasi. Ahli Penerangan menerima email untuk mengisi simulasi pencahayaan, lalu mengajukannya ke Manajer Proyek.', 'Lanjut ke Simulasi', '', 'send').then(function (ya) {
          if (ya) T('proyek.status', { id: id, aksi: 'simulasi' }, { sesudah: [['proyek.get', { id: id }]] }).then(function () { toast('Survei selesai. Proyek masuk tahap Simulasi.'); App.segarkanBoot(); location.hash = '#/proyek/' + encodeURIComponent(id); }, galatKeToast);
        });
      });
    }
  });
  $('#svRuas', ctx.el).addEventListener('change', function () {
    if (this.value === '__baru') { this.value = S.ruas; formRuas(S.b, '', S.h); return; }
    S.ruas = this.value; localStorage.setItem(simpanRuas, S.ruas); statRuas();
    var ts = S.b.titik.filter(function (t) { return t.ID_Ruas === S.ruas; }); if (ts.length) Peta.pas(S.map, ts, 80);
  });
}

/* ================= LAYOUT PETA ================= */
Router.daftar('peta', {
  judul: 'Layout Peta', kerangka: 'peta',
  muat: function (c) { return c.args && c.args[0] ? [['proyek.get', { id: c.args[0] }]] : []; },
  render: function (ctx) {
    var id = pastikanProyek(ctx, 'peta'); if (!id) return;
    return ambilProyek(id).then(function (b) {
      if (ctx.basi()) return;
      var h = hitungBundle(b), p = b.proyek, t = h.total, ef = Hitung.efektif({}, p, Sesi.setelan());
      var urut = b.ruas.slice().sort(function (a, c) { return Hitung.num(a.Urutan) - Hitung.num(c.Urutan); });
      App.judul('Layout Peta / ' + esc(p.Nama_Proyek) + ' ' + badgeStatus(p.Status));
      ctx.el.innerHTML = '<div class="hal-h" style="margin-bottom:-4px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap"><h2>' + esc(p.Nama_Proyek) + '</h2>' + badgeStatus(p.Status) + '</div><div class="toolbar">' +
        (Sesi.peran('SA', 'AD', 'MP') ? '<button class="btn outline kecil" data-kml>' + I('download') + ' KML</button>' : '') + '<a class="btn kecil" href="#/laporan/' + encodeURIComponent(id) + '">' + I('printer') + ' Cetak Peta</a></div></div>' +
        '<div class="g-peta"><div class="peta-besar"><div class="lf" id="petaLayout"></div><div class="legenda-peta"><span><i style="background:#2E7D32"></i>Normal</span><span><i style="background:#F59E0B"></i>Melebihi standar</span><span><i style="background:#A5D6A7"></i>Panel → tiang 1</span></div></div>' +
        '<div class="panel-kanan"><div class="grid2"><div class="card"><div class="lbl-up">Jumlah Tiang</div><div class="angka-besar" style="min-height:0">' + t.Jumlah_Tiang + '</div><small class="muted">S ' + t.Jumlah_Single + ' · D ' + t.Jumlah_Double + ' · ' + t.Jumlah_Lampu + ' lampu</small></div><div class="card"><div class="lbl-up">Total Jarak</div><div class="angka-besar" style="min-height:0">' + fM(t.Total_Jarak_m, 0) + '</div><small class="muted">' + t.Jumlah_Panel + ' panel KWH</small></div></div>' +
        '<div class="card kartu-hijau" style="display:flex;justify-content:space-between;gap:12px;align-items:center"><div><div class="lbl-up">Total Kabel (termasuk toleransi)</div><div class="big">' + fM(t.Total_Kabel_m, 0) + '</div></div><div style="text-align:right;font-size:13px">Toleransi: <b>' + fAngka(ef.tol) + '%</b><br>Jarak standar: <b>' + fAngka(ef.std) + ' m</b></div></div>' +
        '<div class="card"><div class="card-h"><h3>Daftar Ruas Jalan</h3><span class="muted">' + urut.length + ' ruas</span></div><div style="display:grid;gap:10px">' +
        (urut.length ? urut.map(function (r, i) {
          var R = h.ruas[r.ID_Ruas], bt = h.bentang.filter(function (x) { return x.ID_Ruas === r.ID_Ruas; });
          return '<details class="ruas-acc"' + (i === 0 ? ' open' : '') + ' data-ruas="' + esc(r.ID_Ruas) + '"><summary><div><b>' + esc(r.Nama_Jalan) + '</b><small>' + R.Jumlah_Tiang + ' tiang · ' + fM(R.Total_Jarak_m, 0) + ' · ' + fM(R.Total_Kabel_m, 0) + ' kabel</small></div>' + I('chev-down') + '</summary>' +
            bt.map(function (x, j) { return '<div class="bt-row' + (x.Melebihi ? ' lebih' : '') + '" data-bt="' + esc(x.ID_Ke) + '"><span class="no">' + (x.Panel ? '⚡' : j + (bt[0] && bt[0].Panel ? 0 : 1)) + '</span>' + esc(x.Dari) + ' → ' + esc(x.Ke) + '<span class="kanan">' + (x.Melebihi ? '⚠ ' : '') + fM(x.Jarak_m) + '</span></div>'; }).join('') +
            '<div class="bt-sub"><span>Subtotal</span><span>' + fM(R.Total_Jarak_m) + ' (Kabel: ' + fM(R.Total_Kabel_m) + ')</span></div></details>';
        }).join('') : '<p class="muted">Belum ada ruas.</p>') + '</div></div></div></div>';
      ctx.nanti(function () {
        var map = Peta.buat($('#petaLayout', ctx.el), { toggle: true }); petaBersih(ctx, map);
        L.control.zoom({ position: 'topright' }).addTo(map);
        var lapis = Peta.gambar(map, b, h, { klikTitik: function (tt, hh) { infoTitik(b, tt, hh); } });
        if (!Peta.pas(map, b.titik, 50)) map.setView([-2.5, 118], 5);
        ctx.el.addEventListener('click', function (e) {
          var r = e.target.closest('.bt-row'); if (r) { var m = lapis._penanda[r.dataset.bt]; if (m) { map.setView(m.getLatLng(), 19); } return; }
          var sm = e.target.closest('.ruas-acc summary'); if (sm) { var ts = b.titik.filter(function (x) { return x.ID_Ruas === sm.parentNode.dataset.ruas; }); if (ts.length) Peta.pas(map, ts, 50); }
          if (e.target.closest('[data-kml]')) unduhKml(id);
        });
      });
    });
  }
});
function unduhKml(id) { Q('kml.proyek', { id: id }, { paksa: true }).then(function (k) { unduhBerkas(k.nama, k.isi, 'application/vnd.google-earth.kml+xml'); toast('KML diunduh. Buka di Google Earth atau My Maps.'); }, galatKeToast); }
function infoTitik(b, t, h) {
  var panel = t.Jenis_Titik === 'Panel', r = b.ruas.filter(function (x) { return x.ID_Ruas === t.ID_Ruas; })[0];
  modal({ sheet: window.innerWidth < 900, judul: panel ? 'Panel KWH ' + h.No_Tiang : 'Tiang #' + h.No_Tiang + (r ? ' · ' + esc(r.Nama_Jalan) : ''),
    isi: '<div class="mono muted">' + Hitung.num(t.Latitude).toFixed(6) + ', ' + Hitung.num(t.Longitude).toFixed(6) + (t.Akurasi_GPS_m !== '' ? ' · ±' + fAngka(t.Akurasi_GPS_m) + ' m' : '') + '</div>' +
      (t.Foto_URL ? '<img src="' + esc(t.Foto_URL) + '" alt="Foto" style="width:100%;max-height:240px;object-fit:cover;border-radius:10px;margin:12px 0">' : '') +
      '<table class="tbl" style="margin-top:10px"><tbody>' + (panel ? [['Keterangan', t.Catatan]] : [['Jarak dari sebelumnya', fM(h.Jarak_Dari_Tiang_Sebelumnya_m)], ['Panjang kabel', fM(h.Panjang_Kabel_m)], ['Melebihi standar', h.Melebihi_Standar], ['Ornamen', t.Tipe_Ornamen + ' (' + h.Jumlah_Lampu + ' lampu)'], ['Sisi jalan', t.Sisi_Jalan], ['Jenis / tinggi tiang', (t.Jenis_Tiang || '-') + ' / ' + (t.Tinggi_Tiang_m ? t.Tinggi_Tiang_m + ' m' : '-')], ['Lampu', t.ID_Lampu && katalogBy(b)[t.ID_Lampu] ? namaLampu(katalogBy(b)[t.ID_Lampu]) : t.Jenis_Watt_Lampu], ['Kondisi lokasi', t.Kondisi_Lokasi], ['Catatan', t.Catatan]]).concat([['Surveyor', namaOrang(b, t.Surveyor)], ['Waktu', fTgl(t.Waktu_Survey, 1)]]).map(function (x) { return '<tr><td class="muted">' + x[0] + '</td><td><b>' + esc(x[1] || '-') + '</b></td></tr>'; }).join('') + '</tbody></table>',
    tombol: [{ teks: I('nav') + ' Navigasi ke titik', kelas: 'outline', aksi: function () { window.open(Peta.gmaps(t.Latitude, t.Longitude), '_blank', 'noopener'); return false; } }, { teks: 'Tutup', kelas: 'primary' }] });
}

/* ================= REVIEW & PERSETUJUAN ================= */
Router.daftar('review', {
  judul: 'Review & Persetujuan', kerangka: 'peta', peran: ['SA', 'AD', 'MP', 'AP'],
  muat: function (c) { return c.args && c.args[0] ? [['proyek.get', { id: c.args[0] }]] : []; },
  render: function (ctx) {
    var id = ctx.args[0];
    if (!id) { // tampilkan dulu proyek yang menunggu persetujuan
      var tunggu = daftarProyekBoot().filter(function (p) { return p.status === (Sesi.peran('AP') ? 'Simulasi' : 'Diajukan'); });
      if (tunggu.length === 1) { location.replace('#/review/' + encodeURIComponent(tunggu[0].id)); return; }
      if (!tunggu.length) { pastikanProyek(ctx, 'review'); return; }
      ctx.el.innerHTML = '<div class="hal-h"><div><h1>Menunggu Persetujuan</h1><p>' + tunggu.length + ' proyek diajukan.</p></div></div><div class="g-kartu">' + tunggu.map(function (p) { return '<a class="card hover kartu-proyek" href="#/review/' + encodeURIComponent(p.id) + '"><div class="atas"><h3>' + esc(p.nama) + '</h3>' + badgeStatus(p.status) + '</div></a>'; }).join('') + '</div>';
      return;
    }
    proyekTerakhir(id);
    return ambilProyek(id).then(function (b) {
      if (ctx.basi()) return;
      var h = hitungBundle(b), p = b.proyek, t = h.total, st = ctx.st, k = Sesi.kode();
      var milikMP = k !== 'MP' || String(p.Manajer_Proyek).toLowerCase() === Sesi.uid();
      var catatanTitik = {}; b.catatan.forEach(function (c) { if (c.ID_Titik && c.Status === 'Terbuka') catatanTitik[c.ID_Titik] = 1; });
      var nomor = function (idT) { var x = h.titik[idT]; var tt = b.titik.filter(function (q) { return q.ID_Titik === idT; })[0]; return x && tt ? (tt.Jenis_Titik === 'Panel' ? 'Panel ' : 'Tiang #') + x.No_Tiang : 'Titik'; };
      App.judul('Review / ' + esc(p.Nama_Proyek));
      var aksi = tombolStatus(b) ? [tombolStatus(b)] : [];
      ctx.el.innerHTML = '<div class="g-peta"><div class="peta-besar"><div class="lf" id="petaReview"></div><div class="legenda-peta"><span><i style="background:#EA580C;width:10px;height:10px"></i>Titik dengan catatan terbuka</span><span><i style="background:#F59E0B"></i>Melebihi standar</span></div></div>' +
        '<div class="panel-kanan"><div class="card"><div style="display:flex;justify-content:space-between;gap:10px;align-items:flex-start"><div><h3>' + esc(p.Nama_Proyek) + '</h3><div class="muted kecil">' + esc(p.Lokasi || '') + '</div></div>' + badgeStatus(p.Status) + '</div>' +
        '<div class="mini-stat" style="margin-top:12px"><div><small>Tiang</small><b>' + t.Jumlah_Tiang + '</b></div><div><small>Jarak</small><b>' + fM(t.Total_Jarak_m, 0) + '</b></div><div><small>Kabel</small><b>' + fM(t.Total_Kabel_m, 0) + '</b></div></div>' +
        '<div class="mini-stat" style="margin-top:8px"><div><small>Lampu</small><b>' + t.Jumlah_Lampu + '</b></div><div><small>Panel</small><b>' + t.Jumlah_Panel + '</b></div><div><small>Lebih standar</small><b style="color:' + (t.Jumlah_Melebihi ? '#B45309' : 'inherit') + '">' + t.Jumlah_Melebihi + '</b></div></div>' +
        '<div class="daftar" style="margin-top:10px">' + b.ruas.map(function (r) { var sm = b.simulasi.filter(function (q) { return q.ID_Ruas === r.ID_Ruas; })[0]; return '<a class="it" href="#/simulasi/' + encodeURIComponent(id) + '?ruas=' + encodeURIComponent(r.ID_Ruas) + '" style="text-decoration:none;color:inherit;display:flex;gap:8px;align-items:center"><span style="flex:1;min-width:0">' + I('sun') + ' ' + esc(r.Nama_Jalan) + '</span>' + badgeSim(sm && sm.Status) + (sm ? (sm.Diverifikasi_Oleh ? I('check-circle') : '<small class="muted">belum diverifikasi</small>') : '') + '</a>'; }).join('') + '</div>' +
        (p.Disetujui_Pada ? '<p class="muted kecil" style="margin:10px 0 0">' + I('check-circle') + ' Disetujui ' + esc(namaOrang(b, p.Disetujui_Oleh)) + ' · ' + fTgl(p.Disetujui_Pada, 1) + '</p>' : '') + '</div>' +
        '<div class="card"><div class="card-h"><div><h3>Catatan Review</h3><p>' + b.catatan.filter(function (c) { return c.Status === 'Terbuka'; }).length + ' terbuka · klik tiang di peta untuk memberi catatan</p></div></div>' +
        '<form id="fCat" style="display:grid;gap:8px;margin-bottom:12px"><select class="inp" name="ID_Titik">' + opsiSelect(b.titik.map(function (q) { return { v: q.ID_Titik, t: nomor(q.ID_Titik) }; }).sort(function (a, c) { return a.t.localeCompare(c.t, 'id', { numeric: true }); }), st.pilih || '', 'Catatan untuk seluruh proyek') + '</select><textarea class="inp" name="Isi" rows="2" placeholder="Tulis catatan…"></textarea><button class="btn outline" type="submit">' + I('message') + ' Tambah Catatan</button></form>' +
        '<div style="display:grid;gap:10px">' + (b.catatan.length ? b.catatan.slice().reverse().map(function (c) {
          return '<div class="catatan ' + (c.Status === 'Terbuka' ? 'terbuka' : 'selesai') + '"><div class="meta"><span><b>' + esc(namaOrang(b, c.Penulis)) + '</b> · ' + (c.ID_Titik ? '<a href="#" data-fokus="' + esc(c.ID_Titik) + '">' + nomor(c.ID_Titik) + '</a>' : 'Proyek') + '</span><span>' + relatif(c.Waktu) + '</span></div><div>' + esc(c.Isi) + '</div>' +
            '<div><button class="btn kecil ' + (c.Status === 'Terbuka' ? 'outline' : 'ghost') + '" data-cat="' + esc(c.ID_Catatan) + '" data-ke="' + (c.Status === 'Terbuka' ? 'Selesai' : 'Terbuka') + '">' + (c.Status === 'Terbuka' ? I('check') + ' Tandai selesai' : 'Buka lagi') + '</button></div></div>';
        }).join('') : '<p class="muted">Belum ada catatan.</p>') + '</div></div>' +
        (aksi.length ? '<div class="sticky-bar">' + aksi.join('') + '</div>' : '') + '</div></div>';
      var map, lapis;
      ctx.nanti(function () {
        map = Peta.buat($('#petaReview', ctx.el), { toggle: true }); petaBersih(ctx, map);
        L.control.zoom({ position: 'topright' }).addTo(map);
        lapis = Peta.gambar(map, b, h, { catatanTitik: catatanTitik, pilih: st.pilih, klikTitik: function (tt) { st.pilih = tt.ID_Titik; var s = $('#fCat select', ctx.el); s.value = tt.ID_Titik; $('#fCat textarea', ctx.el).focus(); toast(nomor(tt.ID_Titik) + ' dipilih untuk catatan.', 'info'); } });
        if (!Peta.pas(map, b.titik, 50)) map.setView([-2.5, 118], 5);
      });
      $('#fCat', ctx.el).addEventListener('submit', function (e) {
        e.preventDefault(); var v = nilaiForm(this); if (!v.Isi) return toast('Tulis isi catatan.', 'warning');
        var btn = $('button', this); btn.classList.add('sibuk');
        T('catatan.save', { ID_Proyek: id, ID_Titik: v.ID_Titik, Isi: v.Isi }, { sesudah: [['proyek.get', { id: id }]] }).then(function () { st.pilih = ''; toast('Catatan ditambahkan.'); Router.muatUlang(); }, galatKeToast).then(function () { btn.classList.remove('sibuk'); });
      });
      ctx.el.addEventListener('click', function (e) {
        var f = e.target.closest('[data-fokus]'); if (f) { e.preventDefault(); var m = lapis && lapis._penanda[f.dataset.fokus]; if (m) map.setView(m.getLatLng(), 19); return; }
        var c = e.target.closest('[data-cat]'); if (c) { T('catatan.status', { id: c.dataset.cat, Status: c.dataset.ke }, { sesudah: [['proyek.get', { id: id }]] }).then(function () { Router.muatUlang(); }, galatKeToast); return; }
        var s = e.target.closest('[data-st]'); if (s) ubahStatus(id, s.dataset.st);
      });
    });
  }
});
