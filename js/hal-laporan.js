/* hal-laporan.js — Tabel Bentang & Kabel (berfilter, ekspor Excel), Laporan Hasil Survey siap cetak (A4/A3, PDF, QR). */
'use strict';

function bolehEkspor() { return Sesi.peran('SA', 'AD', 'MP'); }
function muatXlsx() { return window.XLSX ? Promise.resolve(window.XLSX) : muatSkrip('./vendor/xlsx.mini.min.js').then(function () { return window.XLSX; }); }
function unduhExcel(nama, lembar) {
  return muatXlsx().then(function (X) {
    var wb = X.utils.book_new();
    lembar.forEach(function (l) { var ws = X.utils.aoa_to_sheet(l.data); ws['!cols'] = l.data[0].map(function (h, i) { var w = String(h).length; l.data.forEach(function (r) { w = Math.max(w, String(r[i] === undefined ? '' : r[i]).length); }); return { wch: Math.min(48, w + 2) }; }); X.utils.book_append_sheet(wb, ws, l.nama.slice(0, 31)); });
    X.writeFile(wb, nama);
    toast('Excel diunduh: ' + nama);
  }, galatKeToast);
}
function lembarBentang(bentang) {
  var d = [['Proyek', 'Ruas', 'Bentang', 'Lat Awal', 'Lon Awal', 'Lat Akhir', 'Lon Akhir', 'Jarak (m)', 'Kabel (m)', 'Toleransi (%)', 'Jarak Standar (m)', 'Melebihi Standar']];
  bentang.forEach(function (b) { d.push([b.Proyek || '', b.Nama_Jalan, b.Dari + ' → ' + b.Ke, b.Lat1, b.Lon1, b.Lat2, b.Lon2, b.Jarak_m, b.Kabel_m, b.Toleransi, b.Jarak_Standar, b.Melebihi ? 'Ya' : 'Tidak']); });
  return d;
}

/* ================= TABEL BENTANG & KABEL ================= */
function filterTabel(st) { return { proyek: st.proyek || '', ruas: st.ruas || '', pelaksana: st.pelaksana || '', dari: st.dari || '', sampai: st.sampai || '', masalah: !!st.masalah }; }
Router.daftar('tabel', {
  judul: 'Tabel Bentang & Kabel', kerangka: 'tabel',
  muat: function () { var st = HST.tabel || {}; if (!st.proyek) st.proyek = proyekTerakhir(); return [['tabel.data', filterTabel(st)]]; },
  render: function (ctx) {
    var st = ctx.st;
    if (ctx.q.proyek !== undefined) st.proyek = ctx.q.proyek;
    if (ctx.q.masalah) st.masalah = true;
    if (st.proyek === undefined) st.proyek = proyekTerakhir();
    st.tab = st.tab || 'bentang';
    return Q('tabel.data', filterTabel(st)).then(function (d) {
      if (ctx.basi()) return;
      var b = Sesi.boot || {}, cari = String(st.cari || '').toLowerCase();
      var ruasOps = {}; d.titik.forEach(function (t) { if (t.ID_Ruas) ruasOps[t.ID_Ruas] = t.Ruas; });
      var bentang = d.bentang.filter(function (x) { return !cari || (x.Proyek + ' ' + x.Nama_Jalan + ' ' + x.Dari + ' ' + x.Ke).toLowerCase().indexOf(cari) > -1; });
      var titik = d.titik.filter(function (x) { return !cari || JSON.stringify(x).toLowerCase().indexOf(cari) > -1; });
      var html = '<div class="hal-h"><div><h1>Tabel Bentang &amp; Kabel</h1><p>' + bentang.length + ' bentang · ' + titik.length + ' titik' + (st.masalah ? ' · hanya yang bermasalah' : '') + '</p></div><div class="toolbar">' +
        (bolehEkspor() ? '<button class="btn outline" data-xls>' + I('download') + ' Unduh Excel</button>' + (st.proyek ? '<button class="btn outline" data-kml>' + I('download') + ' Unduh KML</button><a class="btn outline" href="#/laporan/' + encodeURIComponent(st.proyek) + '">' + I('printer') + ' Laporan PDF</a>' : '') : '') + '</div></div>' +
        '<form class="card filterbar" id="fTb" style="grid-template-columns:repeat(6,minmax(0,1fr)) auto">' +
        '<label class="fld"><span>Proyek</span><select class="inp" name="proyek">' + opsiSelect(daftarProyekBoot().map(function (p) { return { v: p.id, t: p.nama }; }), st.proyek, 'Semua proyek') + '</select></label>' +
        '<label class="fld"><span>Ruas</span><select class="inp" name="ruas">' + opsiSelect(Object.keys(ruasOps).map(function (k) { return { v: k, t: ruasOps[k] }; }), st.ruas, 'Semua ruas') + '</select></label>' +
        '<label class="fld"><span>Pelaksana</span><select class="inp" name="pelaksana">' + opsiSelect((b.pelaksana || []).map(function (p) { return { v: p.email, t: p.nama }; }), st.pelaksana, 'Semua') + '</select></label>' +
        '<label class="fld"><span>Dari tanggal</span><input class="inp" type="date" name="dari" value="' + esc(st.dari || '') + '"></label><label class="fld"><span>Sampai</span><input class="inp" type="date" name="sampai" value="' + esc(st.sampai || '') + '"></label>' +
        '<label class="cek" style="align-self:center"><input type="checkbox" name="masalah"' + (st.masalah ? ' checked' : '') + '> Hanya bermasalah</label><button class="btn primary" type="submit">' + I('filter') + ' Terapkan</button></form>' +
        '<div class="toolbar"><div class="tabs" style="flex:1">' + [['bentang', 'Bentang & Kabel'], ['titik', 'Titik Koordinat']].map(function (t) { return '<button class="' + (st.tab === t[0] ? 'on' : '') + '" data-tab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div><div class="inp-ikon cari">' + I('search') + '<input id="cariTb" placeholder="Cari…" value="' + esc(st.cari || '') + '"></div></div>';
      if (st.tab === 'bentang') {
        var grup = [], kunciG = {};
        bentang.forEach(function (x) { var k = x.ID_Proyek + '|' + x.ID_Ruas; if (!kunciG[k]) { kunciG[k] = { proyek: x.Proyek, ruas: x.Nama_Jalan, baris: [], jarak: 0, kabel: 0 }; grup.push(kunciG[k]); } var g = kunciG[k]; g.baris.push(x); g.jarak += x.Jarak_m; g.kabel += x.Kabel_m; });
        var tJ = 0, tK = 0;
        html += bentang.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Ruas</th><th>Bentang</th><th class="r">Latitude</th><th class="r">Longitude</th><th class="r">Jarak (m)</th><th class="r">Kabel (m)</th><th>Status</th></tr></thead><tbody>' +
          grup.map(function (g) {
            tJ += g.jarak; tK += g.kabel;
            return g.baris.map(function (x) { return '<tr class="' + (x.Melebihi ? 'lebih' : '') + '"><td>' + esc(x.Nama_Jalan) + (st.proyek ? '' : '<div class="muted kecil">' + esc(x.Proyek) + '</div>') + '</td><td>' + esc(x.Dari) + ' → ' + esc(x.Ke) + '</td><td class="r mono">' + x.Lat2.toFixed(6) + '</td><td class="r mono">' + x.Lon2.toFixed(6) + '</td><td class="r">' + fAngka(x.Jarak_m) + '</td><td class="r">' + fAngka(x.Kabel_m) + '</td><td>' + (x.Melebihi ? '<span class="badge b-kuning">' + I('alert') + ' &gt; ' + fAngka(x.Jarak_Standar) + ' m</span>' : x.Panel ? '<span class="badge b-hijau">' + I('zap') + ' Panel</span>' : '<span class="badge b-hijau">Normal</span>') + '</td></tr>'; }).join('') +
              '<tr class="sub"><td colspan="4">Subtotal ' + esc(g.ruas) + (st.proyek ? '' : ' · ' + esc(g.proyek)) + '</td><td class="r">' + fAngka(g.jarak) + '</td><td class="r">' + fAngka(g.kabel) + '</td><td></td></tr>';
          }).join('') + '<tr class="grand"><td colspan="4">GRAND TOTAL (kabel pengadaan dibulatkan ke atas)</td><td class="r">' + fAngka(tJ) + '</td><td class="r">' + fAngka(Math.ceil(Math.round(tK * 10) / 10), 0) + '</td><td></td></tr></tbody></table></div>' : kosongHtml('Tidak ada bentang', 'Ubah filter atau mulai survey titik tiang.');
      } else {
        html += titik.length ? '<div class="tbl-wrap"><table class="tbl"><thead><tr><th>No</th><th>Ruas</th><th class="r">Latitude</th><th class="r">Longitude</th><th class="r">Akurasi</th><th>Ornamen</th><th>Sisi</th><th>Jenis / Tinggi</th><th>Lampu</th><th>Kondisi</th><th>Surveyor</th><th>Waktu</th><th></th></tr></thead><tbody>' +
          titik.map(function (t) { var gps = Hitung.num(t.Akurasi, 0); return '<tr class="' + (t.Lebih === 'Ya' || gps > 15 ? 'lebih' : '') + '"><td><b>' + (t.Jenis === 'Panel' ? 'KWH ' : 'T') + esc(t.No) + '</b></td><td>' + esc(t.Ruas || (t.Jenis === 'Panel' ? 'Panel' : '')) + (st.proyek ? '' : '<div class="muted kecil">' + esc(t.Proyek) + '</div>') + '</td><td class="r mono">' + t.Lat.toFixed(6) + '</td><td class="r mono">' + t.Lon.toFixed(6) + '</td><td class="r">' + (t.Akurasi !== '' ? '<span class="gps-chip ' + kelasGps(gps) + '" style="font-size:11.5px;padding:2px 8px">' + fAngka(gps) + ' m</span>' : '-') + '</td><td>' + esc(t.Ornamen || '-') + '</td><td>' + esc(t.Sisi || '-') + '</td><td>' + esc(t.JenisTiang || '-') + (t.Tinggi ? ' / ' + esc(t.Tinggi) + ' m' : '') + '</td><td>' + esc(t.Watt || '-') + (t.Lampu ? ' ×' + t.Lampu : '') + '</td><td>' + esc(t.Kondisi || '-') + '</td><td>' + esc(t.Surveyor) + '</td><td>' + fTgl(t.Waktu, 1) + '</td><td><a class="ikon-btn" target="_blank" rel="noopener" title="Navigasi ke titik" href="' + Peta.gmaps(t.Lat, t.Lon) + '">' + I('nav') + '</a></td></tr>'; }).join('') + '</tbody></table></div>' : kosongHtml('Tidak ada titik', 'Ubah filter atau mulai survey.');
      }
      ctx.el.innerHTML = html;
      $('#fTb', ctx.el).addEventListener('submit', function (e) { e.preventDefault(); var v = nilaiForm(this); if (v.proyek !== st.proyek) v.ruas = ''; Object.assign(st, v); if (st.proyek) proyekTerakhir(st.proyek); if (location.hash.indexOf('?') > -1) history.replaceState(null, '', '#/tabel'); Router.tampilkan({ diam: true, redup: true }); });
      $('#cariTb', ctx.el).addEventListener('input', debounce(function () { st.cari = this.value; Router.tampilkan({ diam: true }); }, 250));
      ctx.el.addEventListener('click', function (e) {
        var tb = e.target.closest('[data-tab]'); if (tb) { st.tab = tb.dataset.tab; Router.tampilkan({ diam: true }); return; }
        if (e.target.closest('[data-kml]')) return unduhKml(st.proyek);
        if (e.target.closest('[data-xls]')) {
          var dt = [['Proyek', 'Ruas', 'Jenis', 'No', 'Latitude', 'Longitude', 'Akurasi GPS (m)', 'Jarak Sebelumnya (m)', 'Kabel (m)', 'Melebihi Standar', 'Ornamen', 'Lampu', 'Sisi Jalan', 'Jenis Tiang', 'Tinggi (m)', 'Jenis/Watt Lampu', 'Kondisi', 'Surveyor', 'Waktu', 'Google Maps']];
          titik.forEach(function (t) { dt.push([t.Proyek, t.Ruas, t.Jenis, t.No, t.Lat, t.Lon, t.Akurasi, t.Jarak, t.Kabel, t.Lebih, t.Ornamen, t.Lampu, t.Sisi, t.JenisTiang, t.Tinggi, t.Watt, t.Kondisi, t.Surveyor, t.Waktu, 'https://maps.google.com/?q=' + t.Lat + ',' + t.Lon]); });
          unduhExcel('Survey_PJU_Tabel_' + tglLokal() + '.xlsx', [{ nama: 'Bentang', data: lembarBentang(bentang) }, { nama: 'Titik', data: dt }]);
        }
      });
    });
  }
});

/* ================= LAPORAN HASIL SURVEY ================= */
Router.daftar('laporan', {
  judul: 'Laporan Hasil Survey', kerangka: 'tabel',
  muat: function (c) { return c.args && c.args[0] ? [['proyek.get', { id: c.args[0] }]] : []; },
  render: function (ctx) {
    var id = pastikanProyek(ctx, 'laporan'); if (!id) return;
    return ambilProyek(id).then(function (b) {
      if (ctx.basi()) return;
      var st = ctx.st; st.kertas = st.kertas || 'A4'; if (st.idProyek !== id) { st.ruas = ''; st.idProyek = id; }
      var s = Sesi.setelan(), p = b.proyek, hAll = hitungBundle(b);
      var ruasUrut = b.ruas.slice().sort(function (a, c) { return Hitung.num(a.Urutan) - Hitung.num(c.Urutan); });
      var ruasPilih = st.ruas ? ruasUrut.filter(function (r) { return r.ID_Ruas === st.ruas; }) : ruasUrut;
      var idRuas = {}; ruasPilih.forEach(function (r) { idRuas[r.ID_Ruas] = 1; });
      var titikT = b.titik.filter(function (t) { return t.Jenis_Titik !== 'Panel' && idRuas[t.ID_Ruas]; });
      var panelPakai = {}; ruasPilih.forEach(function (r) { var bt = hAll.bentang.filter(function (x) { return x.ID_Ruas === r.ID_Ruas && x.Panel; })[0]; if (bt) panelPakai[bt.ID_Dari] = 1; });
      var panel = b.titik.filter(function (t) { return t.Jenis_Titik === 'Panel' && (!st.ruas || panelPakai[t.ID_Titik]); });
      var bentang = hAll.bentang.filter(function (x) { return idRuas[x.ID_Ruas]; });
      var T0 = { tiang: 0, single: 0, double: 0, lampu: 0, jarak: 0, kabel: 0, kabelPanel: 0 };
      ruasPilih.forEach(function (r) { var R = hAll.ruas[r.ID_Ruas]; T0.tiang += R.Jumlah_Tiang; T0.single += R.Jumlah_Single; T0.double += R.Jumlah_Double; T0.lampu += R.Jumlah_Lampu; T0.jarak += R.Total_Jarak_m; T0.kabel += R.Total_Kabel_m; });
      bentang.forEach(function (x) { if (x.Panel) T0.kabelPanel += x.Kabel_m; });
      var kabelPengadaan = Math.ceil(Math.round(T0.kabel * 10) / 10);
      var ef = Hitung.efektif({}, p, s), surveyor = {};
      titikT.forEach(function (t) { surveyor[String(t.Surveyor).toLowerCase()] = 1; });
      var tgl = titikT.map(function (t) { return String(t.Waktu_Survey).slice(0, 10); }).filter(String).sort();
      var noLap = p.No_Laporan || ('DRAFT/' + p.ID_Proyek);
      var urlVerif = b.kodeVerif ? location.origin + location.pathname + '#/verif?id=' + encodeURIComponent(p.ID_Proyek) + '&k=' + b.kodeVerif : '';
      var namaR = function (idR) { var r = b.ruas.filter(function (x) { return x.ID_Ruas === idR; })[0]; return r ? r.Nama_Jalan : '-'; };
      var katMap = katalogBy(b), simR = {}; (b.simulasi || []).forEach(function (x) { simR[x.ID_Ruas] = x; });
      var energiP = (b.energi || []).filter(function (e) { return panel.some(function (q) { return q.ID_Titik === e.ID_Panel; }); });
      var apNama = daftarEmailJs(p.Ahli_Penerangan).map(function (e) { return namaOrang(b, e); });
      // BOQ
      var boqTiang = {}, boqLampu = {};
      titikT.forEach(function (t) {
        var k = (t.Jenis_Tiang || 'Belum diisi') + ' · ' + (t.Tinggi_Tiang_m ? t.Tinggi_Tiang_m + ' m' : '-');
        var o = boqTiang[k] = boqTiang[k] || { s: 0, d: 0 }; if (t.Tipe_Ornamen === 'Double') o.d++; else o.s++;
        var l = (t.ID_Lampu && katMap[t.ID_Lampu] ? namaLampu(katMap[t.ID_Lampu]) : t.Jenis_Watt_Lampu) || 'Belum diisi'; boqLampu[l] = (boqLampu[l] || 0) + (t.Tipe_Ornamen === 'Double' ? 2 : 1);
      });
      var foto = titikT.concat(panel).filter(function (t) { return t.Foto_URL; });
      var catatan = b.catatan || [];

      var SEKSI_TEKNIK = '<h2>7. Simulasi Pencahayaan</h2>' + (ruasPilih.length ? '<table><thead><tr><th>Ruas</th><th>Klasifikasi</th><th>Lampu</th><th class="r">Tinggi / Jarak</th><th>Konfigurasi</th><th class="r">MF</th><th>Metode</th><th class="r">E<sub>avg</sub> / Target (lux)</th><th class="r">E<sub>min</sub> / E<sub>max</sub> (lux)</th><th class="r">U<sub>o</sub> (E<sub>min</sub>/E<sub>avg</sub>)</th><th class="r">L<sub>avg</sub> (cd/m²)</th><th>Status</th><th>Verifikasi AP</th></tr></thead><tbody>' + ruasPilih.map(function (r) { var x = simR[r.ID_Ruas]; if (!x) return '<tr><td>' + esc(r.Nama_Jalan) + '</td><td colspan="10" class="muted">Belum disimulasikan</td><td>–</td></tr>'; return '<tr><td>' + esc(r.Nama_Jalan) + '</td><td>' + esc(r.Klasifikasi_Jalan || '-') + (r.Kelas_R ? ' · ' + esc(r.Kelas_R) : '') + '</td><td>' + esc(katMap[x.ID_Lampu] ? namaLampu(katMap[x.ID_Lampu]) : (x.ID_Lampu || '-')) + (Hitung.num(x.Lampu_per_Titik) > 1 ? ' ×' + x.Lampu_per_Titik : '') + '</td><td class="r">' + fAngka(x.Tinggi_Pasang_m) + ' m / ' + fAngka(x.Jarak_m) + ' m</td><td>' + esc(x.Konfigurasi || '-') + '</td><td class="r">' + fAngka(x.Faktor_Pemeliharaan, 2) + '</td><td>' + esc(x.Metode || '-') + '</td><td class="r"><b>' + fAngka(x.Eavg_Hasil, 1) + '</b> / ' + (x.Eavg_Target ? fAngka(x.Eavg_Target, 1) : '–') + '</td><td class="r">' + (x.Emin_Hasil !== '' && x.Emin_Hasil != null && x.Metode === 'IES' ? fAngka(x.Emin_Hasil, 1) + ' / ' + fAngka(x.Emax_Hasil, 1) : '<span class="muted">perlu metode titik</span>') + '</td><td class="r">' + (x.Metode === 'IES' && Hitung.num(x.Eavg_Hasil) > 0 && x.Emin_Hasil !== '' ? (Math.round(Hitung.num(x.Emin_Hasil) / Hitung.num(x.Eavg_Hasil) * 100) / 100).toLocaleString('id-ID') : '–') + '</td><td class="r">' + (x.Lavg_Hasil ? fAngka(x.Lavg_Hasil, 2) : '–') + '</td><td>' + esc(x.Status || '-') + (x.Catatan_Alasan ? '<br><small>' + esc(x.Catatan_Alasan) + '</small>' : '') + '</td><td>' + (x.Diverifikasi_Oleh ? esc(namaOrang(b, x.Diverifikasi_Oleh)) + '<br><small>' + fTgl(x.Diverifikasi_Pada, 1) + '</small>' : '<span class="muted">Belum</span>') + '</td></tr>'; }).join('') + '</tbody></table><p class="muted kecil">Metode titik (IES): iluminansi tiap titik grid EN 13201-3 / SNI 7391 dari tabel kandela pabrikan, menghasilkan E<sub>min</sub>, E<sub>max</sub>, U<sub>o</sub>, dan TI. Metode lumen: E<sub>avg</sub> = N × Φ × UF × MF / (W × S). L<sub>avg</sub> metode lumen diperkirakan dari E × Q0 permukaan. Hasil berstatus Estimasi perlu verifikasi Ahli Penerangan.</p>' + ruasPilih.filter(function (r) { return simR[r.ID_Ruas]; }).map(function (r, i) { var x = simR[r.ID_Ruas], km = katMap[x.ID_Lampu] || {}; return '<div class="lap-ring"><h3>7.' + (i + 1) + ' Ringkasan · ' + esc(r.Nama_Jalan) + '</h3>' + ringkasanSimHtml({ lampu: km.Tipe ? (km.Merek ? km.Merek + ' ' : '') + km.Tipe : (x.ID_Lampu || '-'), jumlah: x.Lampu_per_Titik, watt: x.Daya_W, fluks: x.Fluks_lm, sumber: x.Sumber_Fotometri, metode: x.Metode, mf: x.Faktor_Pemeliharaan, lebar: x.Lebar_Jalan_m || r.Lebar_Jalan_m, lajur: x.Jumlah_Lajur || r.Jumlah_Lajur, kelasR: r.Kelas_R, konf: x.Konfigurasi, tinggi: x.Tinggi_Pasang_m, jarak: x.Jarak_m, overhang: x.Overhang_m, tilt: x.Tilt_deg, hasil: { eavg: Hitung.num(x.Eavg_Hasil) || null, emin: x.Emin_Hasil === '' ? null : Hitung.num(x.Emin_Hasil), emax: x.Emax_Hasil === '' ? null : Hitung.num(x.Emax_Hasil), lavg: Hitung.num(x.Lavg_Hasil) || null, ti: x.TI_Hasil === '' || x.TI_Hasil == null ? null : Hitung.num(x.TI_Hasil) }, target: { eavg: Hitung.num(x.Eavg_Target), rasio: Hitung.num(x.Rasio_Target), lavg: Hitung.num(x.Lavg_Target) } }) + (km.File_IES_ID ? '<div class="lap-iso" data-ruas="' + esc(r.ID_Ruas) + '"><p class="muted kecil">Menghitung peta isolux…</p></div>' : '') + '</div>'; }).join('') : '<p class="muted">Belum ada ruas.</p>') +
        '<h2>8. Energi & Daya PLN per Panel</h2>' + (energiP.length ? '<table><thead><tr><th>Panel</th><th class="r">Lampu (+spare)</th><th class="r">Daya Real (W)</th><th class="r">VA Kebutuhan</th><th class="r">Daya Diajukan</th><th>Fasa</th><th class="r">kWh/bulan</th><th class="r">Biaya/bulan</th></tr></thead><tbody>' + energiP.map(function (e) { return '<tr><td>KWH ' + esc((hAll.titik[e.ID_Panel] || {}).No_Tiang || '') + '</td><td class="r">' + fAngka(e.Jumlah_Lampu, 0) + (Hitung.num(e.Jumlah_Lampu_Spare) ? ' (+' + fAngka(e.Jumlah_Lampu_Spare, 0) + ')' : '') + '</td><td class="r">' + fAngka(e.Daya_Real_W, 0) + '</td><td class="r">' + fAngka(e.VA_Kebutuhan, 0) + '</td><td class="r"><b>' + fAngka(e.Daya_Diajukan_VA, 0) + ' VA</b></td><td>' + esc(e.Fase) + ' fasa' + (e.Fase_Pilihan && e.Fase_Pilihan !== 'otomatis' ? ' <small>(dipilih)</small>' : '') + '</td><td class="r">' + fAngka(e.kWh_per_Bulan, 0) + '</td><td class="r">' + (Hitung.num(e.Biaya_Estimasi_per_Bulan) ? fRp(e.Biaya_Estimasi_per_Bulan) : '–') + '</td></tr>'; }).join('') + '</tbody></table><p class="muted kecil">Daya diajukan = daya standar PLN terdekat di atas kebutuhan VA. Biaya mengikuti tarif di Pengaturan atau proyek.</p>' : '<p class="muted">Energi panel belum dihitung.</p>');
      var html = '<div class="lap-toolbar no-print"><div><h1>Laporan Hasil Survey</h1><p class="muted" style="margin:4px 0 0">' + esc(p.Nama_Proyek) + ' · ' + badgeStatus(p.Status) + (p.Status !== 'Disetujui' && p.Status !== 'Terkunci' ? ' <span class="muted kecil">(belum disetujui: laporan berlabel DRAFT)</span>' : '') + '</p></div><div class="toolbar">' +
        '<select class="inp" id="lapRuas" style="width:auto;min-height:40px">' + opsiSelect(ruasUrut.map(function (r) { return { v: r.ID_Ruas, t: 'Ruas: ' + r.Nama_Jalan }; }), st.ruas, 'Cakupan: Seluruh proyek') + '</select>' +
        '<select class="inp" id="lapKertas" style="width:auto;min-height:40px">' + opsiSelect([{ v: 'A4', t: 'A4 landscape' }, { v: 'A3', t: 'A3 landscape' }], st.kertas) + '</select>' +
        (bolehEkspor() ? '<button class="btn primary" data-cetak>' + I('printer') + ' Cetak / Simpan PDF</button><button class="btn outline" data-xls>' + I('download') + ' Excel</button><button class="btn outline" data-kml>' + I('download') + ' KML</button>' : '') + '</div></div>' +
        '<div class="lap-kanvas"><article class="lap" id="lapDok">' +
        '<header class="lap-kop">' + (s.logoUrl ? '<img src="' + esc(s.logoUrl) + '" alt="Logo">' : '<span class="logo"><svg class="i" style="width:34px;height:34px"><use href="#i-lamp"/></svg></span>') + '<div><h1>' + esc(s.namaPerusahaan || 'Perusahaan') + '</h1><p>' + esc(s.alamat || '') + '</p></div><div style="margin-left:auto;text-align:right"><b>No. ' + esc(noLap) + '</b><br><span class="muted">Dicetak ' + fTgl(waktuLokal(), 1) + '</span></div></header>' +
        '<div class="lap-judul"><h1>Laporan Hasil Survey Titik PJU' + (p.Status === 'Disetujui' || p.Status === 'Terkunci' ? '' : ' (DRAFT)') + '</h1><p>' + esc(p.Nama_Proyek) + (st.ruas ? ' · Ruas ' + esc(namaR(st.ruas)) : '') + '</p></div>' +
        '<h2>1. Identitas</h2><table class="identitas"><tbody>' + [['Nama Proyek', p.Nama_Proyek], ['Lokasi', p.Lokasi], ['Klien / Instansi', p.Klien_Instansi], ['Pelaksana', Object.keys(surveyor).map(function (e) { return namaOrang(b, e); }).join(', ') || daftarEmailJs(p.Pelaksana).map(function (e) { return namaOrang(b, e); }).join(', ')], ['Manajer Proyek', namaOrang(b, p.Manajer_Proyek)], ['Tanggal Survey', tgl.length ? fTgl(tgl[0]) + (tgl[tgl.length - 1] !== tgl[0] ? ' – ' + fTgl(tgl[tgl.length - 1]) : '') : '-'], ['Status', p.Status + (p.Disetujui_Pada ? ' · disetujui ' + fTgl(p.Disetujui_Pada, 1) : '')]].map(function (x) { return '<tr><td>' + x[0] + '</td><td>' + esc(x[1] || '-') + '</td></tr>'; }).join('') + '</tbody></table>' +
        '<h2>2. Ringkasan</h2><div class="lap-ringkas">' + [['Jumlah Ruas', ruasPilih.length], ['Jumlah Panel', panel.length], ['Tiang Single / Double', T0.single + ' / ' + T0.double], ['Total Tiang', T0.tiang], ['Total Lampu', T0.lampu], ['Total Jarak', fM(T0.jarak)], ['Toleransi / Jarak Standar', fAngka(ef.tol) + '% / ' + fAngka(ef.std) + ' m'], ['Total Kabel (pengadaan)', fM(kabelPengadaan, 0)]].map(function (x) { return '<div><small>' + x[0] + '</small><b>' + esc(x[1]) + '</b></div>'; }).join('') + '</div>' +
        '<h2>3. Peta Lokasi Pekerjaan</h2><div class="lap-peta" id="lapPeta0"></div>' +
        (ruasPilih.length > 1 ? '<div class="g-2" style="margin-top:10px">' + ruasPilih.map(function (r, i) { return '<div class="blok-cetak"><b>' + esc(r.Nama_Jalan) + '</b><div class="lap-peta kecil" id="lapPetaR' + i + '"></div></div>'; }).join('') + '</div>' : '') +
        '<h2>4. Tabel Titik Koordinat</h2><table><thead><tr><th>No</th><th>Ruas</th><th class="r">Latitude</th><th class="r">Longitude</th><th>Sisi</th><th>Jenis Tiang</th><th class="r">Tinggi</th><th>Lampu</th><th>Kondisi</th><th class="r">GPS</th><th>Google Maps</th></tr></thead><tbody>' +
        panel.map(function (t) { var hh = hAll.titik[t.ID_Titik]; return '<tr><td><b>KWH ' + hh.No_Tiang + '</b></td><td>Panel</td><td class="r">' + Hitung.num(t.Latitude).toFixed(6) + '</td><td class="r">' + Hitung.num(t.Longitude).toFixed(6) + '</td><td colspan="5">' + esc(t.Catatan || '') + '</td><td class="r">' + (t.Akurasi_GPS_m !== '' ? fAngka(t.Akurasi_GPS_m) + ' m' : '-') + '</td><td><a href="https://maps.google.com/?q=' + t.Latitude + ',' + t.Longitude + '">Buka</a></td></tr>'; }).join('') +
        ruasPilih.map(function (r) { return titikT.filter(function (t) { return t.ID_Ruas === r.ID_Ruas; }).sort(function (a, c) { return hAll.titik[a.ID_Titik].No_Tiang - hAll.titik[c.ID_Titik].No_Tiang; }).map(function (t) { var hh = hAll.titik[t.ID_Titik]; return '<tr><td><b>T' + hh.No_Tiang + '</b></td><td>' + esc(r.Nama_Jalan) + '</td><td class="r">' + Hitung.num(t.Latitude).toFixed(6) + '</td><td class="r">' + Hitung.num(t.Longitude).toFixed(6) + '</td><td>' + esc(t.Sisi_Jalan || '-') + '</td><td>' + esc(t.Jenis_Tiang || '-') + '</td><td class="r">' + (t.Tinggi_Tiang_m ? t.Tinggi_Tiang_m + ' m' : '-') + '</td><td>' + esc(t.Tipe_Ornamen) + ' · ' + hh.Jumlah_Lampu + ' × ' + esc(t.Jenis_Watt_Lampu || '-') + '</td><td>' + esc(t.Kondisi_Lokasi || '-') + '</td><td class="r">' + (t.Akurasi_GPS_m !== '' ? fAngka(t.Akurasi_GPS_m) + ' m' : '-') + '</td><td><a href="https://maps.google.com/?q=' + t.Latitude + ',' + t.Longitude + '">Buka</a></td></tr>'; }).join(''); }).join('') + '</tbody></table>' +
        '<h2>5. Tabel Bentang dan Kabel</h2><table><thead><tr><th>Ruas</th><th>Bentang</th><th class="r">Jarak (m)</th><th class="r">Kabel (m)</th><th>Keterangan</th></tr></thead><tbody>' +
        ruasPilih.map(function (r) { var R = hAll.ruas[r.ID_Ruas]; return bentang.filter(function (x) { return x.ID_Ruas === r.ID_Ruas; }).map(function (x) { return '<tr class="' + (x.Melebihi ? 'lebih' : '') + '"><td>' + esc(r.Nama_Jalan) + '</td><td>' + esc(x.Dari) + ' → ' + esc(x.Ke) + '</td><td class="r">' + fAngka(x.Jarak_m) + '</td><td class="r">' + fAngka(x.Kabel_m) + '</td><td>' + (x.Melebihi ? '⚠ Melebihi standar ' + fAngka(x.Jarak_Standar) + ' m' : x.Panel ? 'Kabel panel ke tiang pertama' : '') + '</td></tr>'; }).join('') + '<tr class="sub"><td colspan="2">Subtotal ' + esc(r.Nama_Jalan) + ' (toleransi ' + fAngka(R.Toleransi) + '%)</td><td class="r">' + fAngka(R.Total_Jarak_m) + '</td><td class="r">' + fAngka(R.Total_Kabel_m) + '</td><td></td></tr>'; }).join('') +
        '<tr class="grand"><td colspan="2">GRAND TOTAL</td><td class="r">' + fAngka(T0.jarak) + '</td><td class="r">' + fAngka(kabelPengadaan, 0) + '</td><td>dibulatkan ke atas</td></tr></tbody></table>' +
        '<h2>6. Rekap Material (perkiraan BOQ)</h2><div class="g-2"><table><thead><tr><th>Jenis Tiang · Tinggi</th><th class="r">Single</th><th class="r">Double</th><th class="r">Jumlah</th></tr></thead><tbody>' + Object.keys(boqTiang).sort().map(function (k) { var o = boqTiang[k]; return '<tr><td>' + esc(k) + '</td><td class="r">' + o.s + '</td><td class="r">' + o.d + '</td><td class="r"><b>' + (o.s + o.d) + '</b></td></tr>'; }).join('') + '<tr class="sub"><td>Total tiang</td><td class="r">' + T0.single + '</td><td class="r">' + T0.double + '</td><td class="r">' + T0.tiang + '</td></tr></tbody></table>' +
        '<table><thead><tr><th>Material</th><th class="r">Jumlah</th></tr></thead><tbody>' + Object.keys(boqLampu).sort().map(function (k) { return '<tr><td>Lampu ' + esc(k) + '</td><td class="r">' + boqLampu[k] + ' unit</td></tr>'; }).join('') + '<tr class="sub"><td>Total lampu (Single ×1, Double ×2)</td><td class="r">' + T0.lampu + ' unit</td></tr>' +
        '<tr><td>Panel / KWH</td><td class="r">' + panel.length + ' unit</td></tr><tr><td>Kabel antar tiang + panel→tiang 1 (sudah termasuk toleransi)</td><td class="r">' + fM(kabelPengadaan, 0) + '</td></tr><tr><td class="muted">· di antaranya kabel panel ke tiang pertama</td><td class="r">' + fM(T0.kabelPanel) + '</td></tr></tbody></table></div>' +
        (panel.length ? '<p class="muted kecil">Koordinat panel: ' + panel.map(function (t) { return 'KWH ' + hAll.titik[t.ID_Titik].No_Tiang + ' (' + Hitung.num(t.Latitude).toFixed(6) + ', ' + Hitung.num(t.Longitude).toFixed(6) + ')'; }).join(' · ') + '</p>' : '') +
        SEKSI_TEKNIK + '<h2>9. Lampiran Foto</h2>' + (foto.length ? '<div class="lap-foto">' + foto.map(function (t) { var hh = hAll.titik[t.ID_Titik]; return '<figure><img loading="eager" src="' + esc(t.Foto_URL) + '" alt="Foto"><figcaption><b>' + (t.Jenis_Titik === 'Panel' ? 'KWH ' : 'Tiang ') + hh.No_Tiang + '</b> · ' + esc(t.Jenis_Titik === 'Panel' ? 'Panel' : namaR(t.ID_Ruas)) + '<br>' + Hitung.num(t.Latitude).toFixed(6) + ', ' + Hitung.num(t.Longitude).toFixed(6) + '</figcaption></figure>'; }).join('') + '</div>' : '<p class="muted">Belum ada foto.</p>') +
        '<h2>10. Catatan Review</h2>' + (catatan.length ? '<table><thead><tr><th>Waktu</th><th>Penulis</th><th>Titik</th><th>Isi</th><th>Status</th></tr></thead><tbody>' + catatan.map(function (c) { var hh = hAll.titik[c.ID_Titik]; return '<tr><td>' + fTgl(c.Waktu, 1) + '</td><td>' + esc(namaOrang(b, c.Penulis)) + '</td><td>' + (hh ? 'No ' + hh.No_Tiang : 'Proyek') + '</td><td>' + esc(c.Isi) + '</td><td>' + esc(c.Status) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="muted">Tidak ada catatan.</p>') +
        '<h2>11. Pengesahan</h2><div class="lap-ttd"><div class="kotak"><span>Pelaksana Survey</span><span>(' + esc(Object.keys(surveyor).map(function (e) { return namaOrang(b, e); })[0] || '....................') + ')</span></div><div class="kotak"><span>Manajer Proyek' + (p.Disetujui_Pada ? '<br><small>Disetujui secara elektronik ' + fTgl(p.Disetujui_Pada, 1) + '</small>' : '') + '</span><span>(' + esc(namaOrang(b, p.Manajer_Proyek)) + ')</span></div>' + '<div class="kotak"><span>Ahli Penerangan<br><small>Verifikasi simulasi</small></span><span>(' + esc(apNama[0] || '....................') + ')</span></div>' +
        '<div class="qr" id="lapQr">' + (urlVerif ? '' : '<div class="kotak" style="height:130px;display:grid;place-items:center">QR terbit setelah disetujui</div>') + '</div></div>' +
        '</article></div>';
      ctx.el.innerHTML = html;
      var gayaCetak = $('#gayaCetak') || document.head.appendChild(Object.assign(document.createElement('style'), { id: 'gayaCetak' }));
      gayaCetak.textContent = '@media print{@page{size:' + st.kertas + ' landscape;margin:10mm}}';
      ctx.bersih(function () { gayaCetak.textContent = ''; });
      ctx.nanti(function () {
        // peta isolux metode titik per ruas (dihitung ulang dari parameter tersimpan + file IES lampu)
        $$('.lap-iso', ctx.el).forEach(function (el) {
          var r = ruasPilih.filter(function (x) { return x.ID_Ruas === el.dataset.ruas; })[0], x = r && simR[r.ID_Ruas], km = x && katMap[x.ID_Lampu];
          if (!km) return;
          Promise.all([Q('katalog.ies', { id: km.ID_Lampu }, { ttl: 3600000 }), muatTabelR()]).then(function (hs2) {
            if (ctx.basi()) return;
            var d = hs2[0], tR = (hs2[1] || {})[String(r.Kelas_R || '').toUpperCase()] || null;
            var f = Fotometri.baca(d.isi, d.nama), g = { jarak: Hitung.num(x.Jarak_m), lebar: Hitung.num(x.Lebar_Jalan_m || r.Lebar_Jalan_m), lajur: Hitung.num(x.Jumlah_Lajur || r.Jumlah_Lajur), tinggi: Hitung.num(x.Tinggi_Pasang_m), overhang: Hitung.num(x.Overhang_m), tilt: Hitung.num(x.Tilt_deg), konf: x.Konfigurasi, lpt: Hitung.num(x.Lampu_per_Titik) || 1, mf: Hitung.num(x.Faktor_Pemeliharaan) || 0.8, maksGrid: Sesi.setelan().maksGrid || 3000, q0: Hitung.Q0[r.Kelas_R] || 0, tabelR: tR, kelasR: r.Kelas_R };
            var h = Fotometri.hitung(f, g);
            el.innerHTML = isoKonturLapHtml(h, g, f, r, km, x);
          }).catch(function () { el.innerHTML = '<p class="muted kecil">Peta isolux tidak bisa dimuat (file IES tidak terbaca).</p>'; });
        });
        if (urlVerif) muatSkrip('./vendor/qrcode.js?v=' + VERSI_APP).then(function () { if (ctx.basi() || !window.qrcode) return; var q = qrcode(0, 'M'); q.addData(urlVerif); q.make(); var el = $('#lapQr', ctx.el); if (el) el.innerHTML = q.createSvgTag(3, 0) + '<div>Pindai untuk verifikasi<br>keaslian laporan</div>'; }).catch(function () { });
        var peta = [];
        var buatPeta = function (el, ruas) {
          var m = Peta.buat(el, { statis: true, paksaLapis: 'satelit' }); peta.push(m);
          var bb = ruas ? { proyek: b.proyek, ruas: b.ruas, titik: b.titik.filter(function (t) { return t.ID_Ruas === ruas || t.Jenis_Titik === 'Panel'; }), catatan: [] } : b;
          Peta.gambar(m, bb, hAll, { ruas: ruas || (st.ruas || null) });
          var fokus = b.titik.filter(function (t) { if (ruas) { var bp = hAll.bentang.filter(function (x) { return x.ID_Ruas === ruas && x.Panel; })[0]; return t.ID_Ruas === ruas || (bp && bp.ID_Dari === t.ID_Titik); } return (!st.ruas || t.ID_Ruas === st.ruas || panelPakai[t.ID_Titik]); });
          if (!Peta.pas(m, fokus, 30)) m.setView([-2.5, 118], 5);
        };
        buatPeta($('#lapPeta0', ctx.el), st.ruas || null);
        if (ruasPilih.length > 1) ruasPilih.forEach(function (r, i) { buatPeta($('#lapPetaR' + i, ctx.el), r.ID_Ruas); });
        ctx.bersih(function () { peta.forEach(function (m) { try { m.remove(); } catch (e) { } }); });
        window._petaLaporan = peta;
      });
      $('#lapRuas', ctx.el).onchange = function () { st.ruas = this.value; Router.tampilkan({ diam: true, redup: true }); };
      $('#lapKertas', ctx.el).onchange = function () { st.kertas = this.value; gayaCetak.textContent = '@media print{@page{size:' + st.kertas + ' landscape;margin:10mm}}'; };
      ctx.el.addEventListener('click', function (e) {
        if (e.target.closest('[data-cetak]')) { toast('Pilih "Simpan sebagai PDF" di dialog cetak untuk mengunduh PDF.', 'info', 4000); (window._petaLaporan || []).forEach(function (m) { m.invalidateSize(); }); setTimeout(function () { window.print(); }, 600); }
        if (e.target.closest('[data-kml]')) unduhKml(id);
        if (e.target.closest('[data-xls]')) {
          var dt = [['No', 'Jenis', 'Ruas', 'Latitude', 'Longitude', 'Akurasi GPS (m)', 'Jarak Sebelumnya (m)', 'Kabel (m)', 'Melebihi Standar', 'Ornamen', 'Lampu', 'Sisi', 'Jenis Tiang', 'Tinggi (m)', 'Jenis/Watt Lampu', 'Kondisi', 'Catatan', 'Surveyor', 'Waktu', 'Foto']];
          panel.concat(titikT).forEach(function (t) { var hh = hAll.titik[t.ID_Titik]; dt.push([hh.No_Tiang, t.Jenis_Titik, t.Jenis_Titik === 'Panel' ? '' : namaR(t.ID_Ruas), Hitung.num(t.Latitude), Hitung.num(t.Longitude), t.Akurasi_GPS_m, hh.Jarak_Dari_Tiang_Sebelumnya_m, hh.Panjang_Kabel_m, hh.Melebihi_Standar, t.Tipe_Ornamen, hh.Jumlah_Lampu, t.Sisi_Jalan, t.Jenis_Tiang, t.Tinggi_Tiang_m, t.Jenis_Watt_Lampu, t.Kondisi_Lokasi, t.Catatan, namaOrang(b, t.Surveyor), t.Waktu_Survey, t.Foto_URL]); });
          var rk = [['Ruas', 'Jumlah Tiang', 'Single', 'Double', 'Lampu', 'Total Jarak (m)', 'Toleransi (%)', 'Jarak Standar (m)', 'Total Kabel (m)']];
          ruasPilih.forEach(function (r) { var R = hAll.ruas[r.ID_Ruas]; rk.push([r.Nama_Jalan, R.Jumlah_Tiang, R.Jumlah_Single, R.Jumlah_Double, R.Jumlah_Lampu, R.Total_Jarak_m, R.Toleransi, R.Jarak_Standar, R.Total_Kabel_m]); });
          rk.push(['TOTAL', T0.tiang, T0.single, T0.double, T0.lampu, Math.round(T0.jarak * 10) / 10, '', '', kabelPengadaan]);
          rk.push([]); rk.push(['Proyek', p.Nama_Proyek]); rk.push(['Panel/KWH', panel.length]); rk.push(['Kabel panel → tiang 1 (m)', Math.round(T0.kabelPanel * 10) / 10]); rk.push(['Status', p.Status]); rk.push(['No. Laporan', noLap]);
          var lsim = [['Ruas', 'Klasifikasi', 'Kelas', 'Lampu', 'Lampu/Titik', 'Tinggi (m)', 'Jarak (m)', 'Lebar (m)', 'Konfigurasi', 'MF', 'Metode', 'Eavg Hasil', 'Eavg Target', 'Emin', 'Emax', 'Rasio Emin/Eavg', 'Lavg', 'TI (%)', 'Overhang (m)', 'Tilt (°)', 'Status', 'Catatan', 'Diverifikasi Oleh', 'Diverifikasi Pada']];
          ruasPilih.forEach(function (r) { var x = simR[r.ID_Ruas] || {}; lsim.push([r.Nama_Jalan, r.Klasifikasi_Jalan, r.Kelas_R, katMap[x.ID_Lampu] ? namaLampu(katMap[x.ID_Lampu]) : (x.ID_Lampu || ''), x.Lampu_per_Titik, x.Tinggi_Pasang_m, x.Jarak_m, x.Lebar_Jalan_m, x.Konfigurasi, x.Faktor_Pemeliharaan, x.Metode, x.Eavg_Hasil, x.Eavg_Target, x.Emin_Hasil, x.Emax_Hasil, x.Rasio_Hasil, x.Lavg_Hasil, x.TI_Hasil, x.Overhang_m, x.Tilt_deg, x.Status || 'Belum disimulasikan', x.Catatan_Alasan, x.Diverifikasi_Oleh ? namaOrang(b, x.Diverifikasi_Oleh) : '', x.Diverifikasi_Pada]); });
          var len = [['Panel', 'Lampu', 'Spare', 'Daya Real (W)', 'Metode VA', 'VA Kebutuhan', 'Daya Diajukan (VA)', 'Fasa', 'Pilihan Fasa', 'kWh/hari', 'kWh/bulan', 'kWh/tahun', 'Biaya/bulan (Rp)']];
          energiP.forEach(function (e) { len.push(['KWH ' + ((hAll.titik[e.ID_Panel] || {}).No_Tiang || ''), e.Jumlah_Lampu, e.Jumlah_Lampu_Spare, e.Daya_Real_W, e.Metode_VA, e.VA_Kebutuhan, e.Daya_Diajukan_VA, e.Fase, e.Fase_Pilihan || 'otomatis', e.kWh_per_Hari, e.kWh_per_Bulan, e.kWh_per_Tahun, e.Biaya_Estimasi_per_Bulan]); });
          unduhExcel(p.Nama_Proyek.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') + (st.ruas ? '_' + namaR(st.ruas).replace(/[^\w]+/g, '_') : '') + '.xlsx', [{ nama: 'Ringkasan', data: rk }, { nama: 'Titik', data: dt }, { nama: 'Bentang', data: lembarBentang(bentang.map(function (x) { return Object.assign({ Proyek: p.Nama_Proyek }, x); })) }, { nama: 'Simulasi', data: lsim }, { nama: 'Energi_Panel', data: len }]);
        }
      });
    });
  }
});
/** Halaman "Hasil Perhitungan · Iso Kontur" gaya CalcuLuX Road untuk satu ruas (laporan cetak) */
function isoKonturLapHtml(h, g, f, r, km, x) {
  var fx = function (v, k) { return v == null || isNaN(v) ? '–' : Number(v).toLocaleString('id-ID', { maximumFractionDigits: k == null ? 1 : k }); };
  var baris = function (a, b) { return '<tr><td>' + a + '</td><td>: ' + b + '</td></tr>'; };
  return '<div class="iso-lap"><h4 class="lap-iso-h">Hasil Perhitungan · Iso Kontur E<sub>h</sub> · ' + esc(r.Nama_Jalan) + (x.Metode === 'IES' ? '' : ' <span style="color:#B45309;font-weight:500">(pratinjau metode titik; simulasi tersimpan masih metode lumen)</span>') + '</h4>' +
    '<div class="iso-lap-g"><div class="iso-lap-svg">' + Fotometri.svgIsoTegak(h, g, f, { tinggi: 430 }) + '</div><div>' +
    '<table class="ring-tbl">' + baris('Grid', 'Jalan utama, Z = 0 m · ' + h.grid.nx + ' × ' + h.grid.ny + ' titik (EN 13201-3 / SNI 7391)') + baris('Perhitungan', 'Iluminansi horizontal (lux)') +
      (h.ti != null ? baris('TI', fx(h.ti, 1) + ' %') : '') + baris('Permukaan jalan', r.Kelas_R ? 'CIE ' + esc(r.Kelas_R) + (Hitung.Q0[r.Kelas_R] ? ', Q0 = ' + fx(Hitung.Q0[r.Kelas_R], 3) : '') : '–') +
      baris('Luminer', '<span style="color:#DC2626">■→</span> ' + esc((km.Merek ? km.Merek + ' ' : '') + km.Tipe) + (g.lpt > 1 ? ' ×' + g.lpt : '')) + baris('Susunan', 'Tinggi ' + fx(g.tinggi) + ' m · jarak ' + fx(g.jarak) + ' m · overhang ' + fx(g.overhang) + ' m · tilt ' + fx(g.tilt, 0) + '°') + '</table>' +
    '<table class="iso-lap-t"><thead><tr><th>Rata-rata</th><th>Minimum</th><th>Maksimum</th><th>Min/Rata</th><th>Min/Maks</th><th>Faktor pemeliharaan</th></tr></thead><tbody><tr><td>' + fx(h.eavg) + '</td><td>' + fx(h.emin) + '</td><td>' + fx(h.emax) + '</td><td>' + fx(h.uo, 2) + '</td><td>' + fx(h.minMaks, 2) + '</td><td>' + fx(g.mf, 2) + '</td></tr></tbody></table>' +
    (h.lavg && !h.lum ? '<p class="muted kecil">Luminansi rata-rata perkiraan (Q0 × E): ' + fx(h.lavg, 2) + ' cd/m². Iso kontur luminansi tampil setelah tabel r kelas ' + esc(r.Kelas_R || 'R') + ' diunggah di Pengaturan → Simulasi & Energi.</p>' : '') +
    '</div></div><h4 class="lap-iso-h" style="margin-top:12px">Grafik iluminansi minimum · rata-rata · maksimum sepanjang jalan (lux)</h4>' + grafikMinMaks(h, Hitung.num(x.Eavg_Target), { lebar: 760, tinggi: 210 }) +
    (h.lum ? '<h4 class="lap-iso-h" style="margin-top:14px">Hasil Perhitungan · Iso Kontur Luminansi L · ' + esc(r.Nama_Jalan) + '</h4>' + isoLuminansiHtml(h, g, f, { tinggi: 430 }) : '') + '</div>';
}
