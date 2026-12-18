/* app.js — Kerangka aplikasi: login 1 panggilan, boot tersimpan (F5 tanpa menunggu), menu per peran,
 * prefetch per niat, polling adaptif, service worker & tombol pasang PWA. */
'use strict';
var MENU = [
  { id: 'dashboard', label: 'Dashboard', labelHp: 'Beranda', ikon: 'home', peran: ['SA', 'AD', 'PL', 'MP', 'AP'] },
  { id: 'proyek', label: 'Daftar Proyek', labelHp: 'Proyek', ikon: 'folder', peran: ['SA', 'AD', 'PL', 'MP', 'AP'] },
  { id: 'survey', label: 'Mode Survey', labelHp: 'Survey', ikon: 'pin-plus', peran: ['SA', 'AD', 'PL'] },
  { id: 'peta', label: 'Layout Peta', labelHp: 'Peta', ikon: 'map', peran: ['SA', 'AD', 'PL', 'MP', 'AP'] },
  { id: 'tabel', label: 'Tabel Bentang & Kabel', labelHp: 'Tabel', ikon: 'table', peran: ['SA', 'AD', 'PL', 'MP', 'AP'] },
  { id: 'simulasi', label: 'Simulasi Pencahayaan', labelHp: 'Simulasi', ikon: 'sun', peran: ['SA', 'AD', 'MP', 'AP'] },
  { id: 'energi', label: 'Energi & Daya PLN', labelHp: 'Energi', ikon: 'zap', peran: ['SA', 'AD', 'MP', 'AP'] },
  { id: 'katalog', label: 'Katalog Lampu', labelHp: 'Katalog', ikon: 'lamp', peran: ['SA', 'AD', 'AP', 'MP'] },
  { id: 'review', label: 'Review & Persetujuan', labelHp: 'Review', ikon: 'review', peran: ['SA', 'AD', 'MP', 'AP'] },
  { id: 'laporan', label: 'Laporan', labelHp: 'Laporan', ikon: 'file', peran: ['SA', 'AD', 'PL', 'MP', 'AP'] },
  { id: 'pengguna', label: 'Kelola Pengguna', labelHp: 'Pengguna', ikon: 'users', peran: ['SA', 'AD'] },
  { id: 'pengaturan', label: 'Pengaturan & Log', labelHp: 'Pengaturan', ikon: 'settings', peran: ['SA'] }
];
var BOTTOM = { PL: ['dashboard', 'proyek', 'survey', 'laporan', 'akun'], MP: ['dashboard', 'proyek', 'review', 'energi', 'akun'], AP: ['dashboard', 'proyek', 'simulasi', 'katalog', 'akun'], AD: ['dashboard', 'proyek', 'simulasi', 'energi', 'akun'], SA: ['dashboard', 'proyek', 'simulasi', 'energi', 'akun'] };

var App = {
  pasangPrompt: null,
  halamanAwal: function () { return 'dashboard'; },
  menuSaya: function () { var k = Sesi.kode(); return MENU.filter(function (m) { return m.peran.indexOf(k) > -1; }); },
  tampilLogin: function () {
    $('#awal').hidden = true; $('#app').hidden = true; $('#login').hidden = false;
    document.body.classList.remove('peta-penuh');
    API.hangatkan('login');
    var pin = $$('#lgPin input'); pin.forEach(function (x) { x.value = ''; });
    setTimeout(function () { ($('#lgEmail').value ? pin[0] : $('#lgEmail')).focus(); }, 50);
  },
  gambarShell: function () {
    var me = Sesi.me || {}, b = Sesi.boot || {}, badge = b.badge || {};
    $('#login').hidden = true; $('#awal').hidden = true; $('#app').hidden = false;
    $('#sbPeran').textContent = (b.setelan && b.setelan.namaPerusahaan) || 'Operasional Lapangan';
    $('#sbNama').textContent = me.nama || ''; $('#sbPeran2').textContent = me.peran || '';
    $('#sbAvatar').textContent = inisial(me.nama); $('#tbAvatar').textContent = inisial(me.nama);
    $('#sbNav').innerHTML = this.menuSaya().map(function (m) {
      var cnt = m.id === 'review' && badge.menunggu ? '<span class="cnt">' + badge.menunggu + '</span>' : m.id === 'simulasi' && badge.simulasi ? '<span class="cnt ungu">' + badge.simulasi + '</span>' : '';
      return '<a href="#/' + m.id + '" data-m="' + m.id + '">' + I(m.ikon) + '<span>' + m.label + '</span>' + cnt + '</a>';
    }).join('') + '<a href="#/akun" data-m="akun">' + I('user') + '<span>Akun Saya</span></a>';
    var bn = BOTTOM[Sesi.kode()] || BOTTOM.AD;
    $('#bottomNav').innerHTML = bn.map(function (id) {
      var m = MENU.filter(function (x) { return x.id === id; })[0] || { id: 'akun', labelHp: 'Akun', ikon: 'user' };
      return '<a href="#/' + m.id + '" data-m="' + m.id + '">' + I(m.ikon) + '<span>' + m.labelHp + '</span></a>';
    }).join('');
    var tampilBell = Sesi.peran('SA', 'AD', 'MP', 'AP');
    $('#tbBell').hidden = !tampilBell; $('#tbDot').hidden = !(badge.menunggu > 0);
    Offline.kabar();
  },
  tandaiMenu: function (id) {
    var alias = { verif: '' }; id = alias[id] !== undefined ? alias[id] : id;
    $$('#sbNav a, #bottomNav a').forEach(function (a) { a.classList.toggle('on', a.dataset.m === id); });
  },
  judul: function (t) { $('#tbJudul').innerHTML = t ? '<span>Survey PJU</span><span class="sep">/</span><span class="nm">' + t + '</span>' : '<span>Survey PJU</span>'; document.title = (t ? String(t).replace(/<[^>]+>/g, '') + ' · ' : '') + 'Survey PJU'; },
  kerangka: function (jenis) {
    var b = function (h, w) { return '<div class="sk" style="height:' + h + 'px;width:' + (w || '100%') + '"></div>'; };
    if (jenis === 'peta') return '<div class="sk" style="height:70vh"></div>';
    if (jenis === 'tabel') return b(36, '40%') + '<div class="card">' + [1, 2, 3, 4, 5, 6, 7].map(function () { return b(22); }).join('<div style="height:12px"></div>') + '</div>';
    return b(34, '45%') + '<div class="stat-row">' + [1, 2, 3, 4].map(function () { return '<div class="card">' + b(52) + '</div>'; }).join('') + '</div><div class="g-dash"><div class="card">' + b(300) + '</div><div class="card">' + b(300) + '</div></div>';
  },
  chipSinkron: function (n, sibuk) {
    var c = $('#syncChip'); if (!c) return;
    var off = navigator.onLine === false;
    c.hidden = !(n > 0 || off);
    c.innerHTML = off ? I('cloud-off') + 'Offline' + (n ? ' · ' + n : '') : (sibuk ? I('sync') + 'Menyinkron ' + n : I('cloud-off') + n + ' belum terkirim');
  },
  /* Login → boot + halaman awal dalam 1 panggilan */
  masuk: function (email, pin) {
    Data.hapusSemua();
    var muatAwal = (Halaman.dashboard.muat || function () { return []; })({});
    return T('auth.login', { email: email, pin: pin }, { lengkap: true, sesudah: [['auth.boot', {}]].concat(muatAwal) }).then(function (res) {
      Sesi.simpan(res.data.token, res.data.me);
      var boot = res.sesudah && res.sesudah[0];
      (res.sesudah || []).slice(1).forEach(function (r, i) { if (r && r.ok) Data.c[Data.kunci(muatAwal[i][0], muatAwal[i][1])] = { d: r.data, t: Date.now(), h: hashData(r.data) }; });
      if (boot && boot.ok) { Sesi.terapkanBoot(boot.data); return boot.data; }
      return T('auth.boot', {}).then(function (b) { Sesi.terapkanBoot(b); return b; });
    });
  },
  mulaiSesi: function () {
    App.gambarShell();
    if (!location.hash || location.hash === '#/' || location.hash === '#') location.replace('#/' + App.halamanAwal());
    Router.tampilkan();
    App.prefetchPeran();
    Offline.sinkron();
  },
  prefetchPeran: function () {
    /* data tiap menu peran ini (kunci sama persis dengan render) + proyek terakhir → digabung jadi 1 batch saat idle */
    var d = [], sudah = {};
    App.menuSaya().forEach(function (m) { var h = Halaman[m.id]; if (h && h.muat) h.muat({ args: [], q: {} }).forEach(function (x) { var k = x[0] + JSON.stringify(x[1]); if (!sudah[k]) { sudah[k] = 1; d.push(x); } }); });
    var akhir = localStorage.getItem('pju_proyek_' + Sesi.uid()); if (akhir) d.push(['proyek.get', { id: akhir }]);
    Data.prefetch(d.slice(0, 10));
  },
  segarkanBoot: function () {
    return API.panggil('auth.boot', {}, { diam: true }).then(function (b) {
      var lama = Sesi.boot; Sesi.terapkanBoot(b);
      if (hashData(b) !== hashData(lama)) App.gambarShell(), App.tandaiMenu(Router.aktif);
    }).catch(function () { });
  },
  init: function () {
    // pin 6 kotak
    var pin = $$('#lgPin input');
    pin.forEach(function (x, i) {
      x.addEventListener('input', function () { x.value = x.value.replace(/\D/g, '').slice(-1); if (x.value && pin[i + 1]) pin[i + 1].focus(); if (i === 5 && x.value) $('#formLogin').requestSubmit(); });
      x.addEventListener('keydown', function (e) { if (e.key === 'Backspace' && !x.value && pin[i - 1]) { pin[i - 1].focus(); pin[i - 1].value = ''; } });
      x.addEventListener('paste', function (e) { var t = (e.clipboardData.getData('text') || '').replace(/\D/g, '').slice(0, 6); if (!t) return; e.preventDefault(); pin.forEach(function (p, j) { p.value = t[j] || ''; }); (pin[t.length] || pin[5]).focus(); if (t.length === 6) $('#formLogin').requestSubmit(); });
    });
    $('#lgLihat').onclick = function () { var lihat = pin[0].type === 'password'; pin.forEach(function (p) { p.type = lihat ? 'text' : 'password'; }); this.innerHTML = I('eye') + (lihat ? ' Sembunyikan' : ' Tampilkan'); };
    try { $('#lgEmail').value = localStorage.getItem('pju_email_terakhir') || ''; } catch (e) { }
    $('#formLogin').addEventListener('submit', function (e) {
      e.preventDefault();
      var email = $('#lgEmail').value.trim(), p = pin.map(function (x) { return x.value; }).join(''), err = $('#lgErr'), btn = $('#lgMasuk');
      err.textContent = '';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { err.textContent = 'Isi email yang valid.'; return; }
      if (!/^\d{6}$/.test(p)) { err.textContent = 'PIN harus 6 digit.'; return; }
      if (btn.classList.contains('sibuk')) return;
      btn.classList.add('sibuk');
      App.masuk(email, p).then(function () {
        try { localStorage.setItem('pju_email_terakhir', email); } catch (e2) { }
        btn.classList.remove('sibuk'); App.mulaiSesi();
      }, function (er) {
        btn.classList.remove('sibuk'); err.textContent = er.message || 'Gagal masuk.';
        pin.forEach(function (x) { x.value = ''; }); pin[0].focus();
      });
    });

    window.addEventListener('hashchange', function () { if (Router.urai().id === 'verif') return Halaman.verif.render(); if (Sesi.me) Router.tampilkan(); });
    // prefetch per niat: kursor/jari mendekati menu
    var niat = {};
    ['mouseover', 'touchstart', 'focusin'].forEach(function (ev) {
      document.addEventListener(ev, function (e) {
        var a = e.target.closest && e.target.closest('a[href^="#/"]'); if (!a || !Sesi.me) return;
        var bag = a.getAttribute('href').slice(2).split('?')[0].split('/'), d = Halaman[bag[0]];
        if (!d || !d.muat) return; var k = a.getAttribute('href');
        if (Date.now() - (niat[k] || 0) < 30000) return; niat[k] = Date.now();
        Data.prefetch(d.muat({ args: bag.slice(1).map(decodeURIComponent), q: {} }), true);
      }, { passive: true });
    });
    // polling adaptif: hanya saat tab terlihat
    var aktifTerakhir = Date.now();
    ['click', 'keydown', 'touchstart'].forEach(function (ev) { document.addEventListener(ev, function () { aktifTerakhir = Date.now(); }, { passive: true }); });
    (function putar() {
      var diam = Date.now() - aktifTerakhir > 120000;
      setTimeout(function () { if (Sesi.me && document.visibilityState === 'visible' && navigator.onLine !== false) App.segarkanBoot(); putar(); }, diam ? 180000 : 60000);
    })();
    document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible' && Sesi.me) Offline.sinkron(); });

    // PWA
    if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('./sw.js').catch(function () { });
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); App.pasangPrompt = e; });

    // halaman publik verifikasi QR (tanpa login)
    if (Router.urai().id === 'verif') { $('#awal').hidden = true; return Halaman.verif.render(); }

    if (!CFG.GAS_API_URL || /TEMPEL|GANTI/i.test(CFG.GAS_API_URL)) { $('#awal').hidden = true; App.tampilLogin(); $('#lgErr').textContent = 'Alamat server (GAS_API_URL) belum diisi di js/config.js.'; return; }

    // F5 / buka ulang: gambar dari boot tersimpan tanpa menunggu server
    if (Sesi.muat()) {
      var bootLama = Sesi.bootTersimpan();
      if (bootLama) {
        Sesi.terapkanBoot(bootLama); Data.pulihkanSesi(); App.mulaiSesi();
        App.segarkanBoot();
      } else {
        API.panggil('auth.boot', {}).then(function (b) { Sesi.terapkanBoot(b); App.mulaiSesi(); }, function (e) { if (e.code === 'AUTH_REQUIRED') return; App.tampilLogin(); $('#lgErr').textContent = e.message; });
      }
    } else App.tampilLogin();
  }
};
document.addEventListener('DOMContentLoaded', function () { App.init(); });
