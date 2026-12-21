/* inti.js — Utilitas, klien API (POST text/plain tanpa preflight), lapisan data SWR + batch + prefetch,
 * sesi, router instan, toast & modal. Pola gas-scale-turbo2. */
'use strict';
var CFG = window.CONFIG || {};
var VERSI_APP = '2.0.7';

/* ---------- utilitas */
function $(s, r) { return (r || document).querySelector(s); }
function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
function esc(s) { return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function I(n, cls) { return '<svg class="i' + (cls ? ' ' + cls : '') + '"><use href="#i-' + n + '"/></svg>'; }
function debounce(fn, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); }; }
function jeda(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }
function uuid() { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) { var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }); }
var NF = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 1 });
var NF0 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
function fAngka(n, d) { n = Number(n) || 0; return d === 0 ? NF0.format(n) : NF.format(n); }
function fM(n, d) { return fAngka(n, d) + ' m'; }
function pad2(n) { return String(n).padStart(2, '0'); }
function waktuLokal(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()) + ':' + pad2(d.getSeconds()); }
function tglLokal(d) { d = d || new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
var BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
function fTgl(s, jam) {
  if (!s) return '-'; var m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?/); if (!m) return esc(s);
  return +m[3] + ' ' + BULAN[+m[2] - 1] + ' ' + m[1] + (jam && m[4] ? ', ' + m[4] + ':' + m[5] : '');
}
function relatif(s) {
  var m = String(s || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/); if (!m) return fTgl(s);
  var d = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), dt = (Date.now() - d) / 60000;
  if (dt < 1) return 'baru saja'; if (dt < 60) return Math.round(dt) + ' menit lalu'; if (dt < 1440) return Math.round(dt / 60) + ' jam lalu';
  if (dt < 10080) return Math.round(dt / 1440) + ' hari lalu'; return fTgl(s);
}
function inisial(n) { return String(n || '?').split(/\s+/).filter(String).slice(0, 2).map(function (w) { return w[0]; }).join('').toUpperCase(); }
function badgeStatus(s) { return '<span class="badge st-' + esc(s) + '">' + (s === 'Terkunci' ? I('lock') : '') + esc(s) + '</span>'; }
function unduhBerkas(nama, isi, mime) {
  var b = isi instanceof Blob ? isi : new Blob([isi], { type: mime || 'application/octet-stream' }), a = document.createElement('a');
  a.href = URL.createObjectURL(b); a.download = nama; document.body.appendChild(a); a.click();
  setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function muatSkrip(src) {
  muatSkrip.c = muatSkrip.c || {};
  if (!muatSkrip.c[src]) muatSkrip.c[src] = new Promise(function (ok, gagal) { var s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = function () { delete muatSkrip.c[src]; gagal(new Error('Gagal memuat ' + src)); }; document.head.appendChild(s); });
  return muatSkrip.c[src];
}

/* ---------- bilah muat */
var Muat = { n: 0, el: null,
  mulai: function () { this.el = this.el || $('#muat'); this.n++; this.el.className = 'muat on'; },
  selesai: function () { var s = this; this.n = Math.max(0, this.n - 1); if (!this.n) { this.el.className = 'muat selesai'; setTimeout(function () { if (!s.n) s.el.className = 'muat'; }, 350); } }
};

/* ---------- toast & modal */
function toast(pesan, jenis, ms) {
  var ik = { error: 'alert', warning: 'alert', info: 'bell' }[jenis] || 'check-circle';
  var t = document.createElement('div'); t.className = 'toast ' + (jenis || 'success'); t.setAttribute('role', 'status');
  t.innerHTML = I(ik) + '<div>' + esc(pesan) + '</div>';
  $('#toastRoot').appendChild(t);
  setTimeout(function () { t.style.opacity = '0'; t.style.transition = 'opacity .3s'; setTimeout(function () { t.remove(); }, 320); }, ms || (jenis === 'error' ? 5200 : 3000));
}
function galatKeToast(e) { toast((e && e.message) || 'Terjadi kesalahan.', 'error'); }
/** Modal umum. o: { judul, sub, isi(html), tombol:[{teks, kelas, aksi(tutup, el) → bool/Promise}], sheet, lebar, saatBuka(el, tutup) } */
function modal(o) {
  var lapis = document.createElement('div'); lapis.className = 'lapis' + (o.sheet ? ' sheet' : '');
  lapis.innerHTML = '<div class="modal' + (o.lebar ? ' lebar' : '') + '" role="dialog" aria-modal="true"><div class="modal-h"><div><h3>' + (o.judul || '') + '</h3>' + (o.sub ? '<div class="muted kecil" style="margin-top:3px">' + o.sub + '</div>' : '') + '</div><button class="ikon-btn" data-tutup aria-label="Tutup">' + I('x') + '</button></div><div class="modal-b">' + (o.isi || '') + '</div>' + ((o.tombol && o.tombol.length) ? '<div class="modal-f"></div>' : '') + '</div>';
  var tutup = function (v) { document.removeEventListener('keydown', esc_); lapis.remove(); if (o.saatTutup) o.saatTutup(v); };
  var esc_ = function (e) { if (e.key === 'Escape') tutup(); };
  document.addEventListener('keydown', esc_);
  lapis.addEventListener('click', function (e) { if (e.target === lapis || e.target.closest('[data-tutup]')) tutup(); });
  var f = $('.modal-f', lapis);
  (o.tombol || []).forEach(function (b) {
    var btn = document.createElement('button'); btn.type = 'button'; btn.className = 'btn ' + (b.kelas || ''); btn.innerHTML = b.teks;
    btn.onclick = function () {
      if (!b.aksi) return tutup();
      var r = b.aksi(tutup, lapis, btn);
      if (r && r.then) { btn.classList.add('sibuk'); r.then(function (v) { btn.classList.remove('sibuk'); if (v !== false) tutup(v); }, function (e) { btn.classList.remove('sibuk'); galatKeToast(e); }); }
      else if (r !== false) tutup(r);
    };
    f.appendChild(btn);
  });
  $('#modalRoot').appendChild(lapis);
  if (o.saatBuka) o.saatBuka(lapis, tutup);
  var fokus = $('input,select,textarea', $('.modal-b', lapis)); if (fokus && !o.sheet) setTimeout(function () { fokus.focus(); }, 50);
  return { el: lapis, tutup: tutup };
}
function konfirmasi(judul, pesan, teksYa, kelas, ikon) {
  return new Promise(function (ok) {
    modal({ judul: judul, isi: (ikon ? '<div class="ikon-bulat ' + (kelas === 'danger' ? 'merah' : '') + '" style="width:56px;height:56px;margin:4px 0 12px">' + I(ikon) + '</div>' : '') + '<p style="margin:0">' + pesan + '</p>',
      tombol: [{ teks: 'Batal', kelas: 'ghost', aksi: function () { ok(false); } }, { teks: teksYa || 'Ya', kelas: kelas === 'danger' ? 'danger solid' : 'primary', aksi: function () { ok(true); } }],
      saatTutup: function (v) { if (v === undefined) ok(false); } });
  });
}
function nilaiForm(el) {
  var o = {};
  (el.elements ? Array.prototype.filter.call(el.elements, function (x) { return x.name; }) : $$('[name]', el)).forEach(function (x) {
    if (x.type === 'checkbox') { if (x.dataset.multi) { o[x.name] = o[x.name] || []; if (x.checked) o[x.name].push(x.value); } else o[x.name] = x.checked; }
    else if (x.type === 'radio') { if (x.checked) o[x.name] = x.value; }
    else o[x.name] = x.value.trim();
  });
  return o;
}

/* ---------- pembaruan aplikasi: banner bila server lebih baru dari tampilan / service worker baru menunggu */
function bandingVersi(a, b) {
  var x = String(a || '').split('.'), y = String(b || '').split('.');
  for (var i = 0; i < 3; i++) { var d = (parseInt(x[i], 10) || 0) - (parseInt(y[i], 10) || 0); if (d) return d > 0 ? 1 : -1; }
  return 0;
}
var Pembaruan = {
  tampil: false,
  cek: function (vServer) {
    if (!vServer || bandingVersi(vServer, VERSI_APP) <= 0) { try { sessionStorage.removeItem('pju_upd_coba'); } catch (e) { } return; }
    var coba = '';
    try { coba = sessionStorage.getItem('pju_upd_coba') || ''; } catch (e) { }
    this.banner(coba === vServer
      ? 'Server sudah versi ' + vServer + ', tetapi berkas tampilan di GitHub masih ' + VERSI_APP + '. Ganti berkas frontend di GitHub lalu muat ulang.'
      : 'Versi baru ' + vServer + ' tersedia (tampilan ini ' + VERSI_APP + ').', vServer);
  },
  banner: function (pesan, v) {
    try { if (sessionStorage.getItem('pju_upd_nanti') === (v || 'sw')) return; } catch (e) { }
    var el = document.getElementById('bannerUpd');
    if (!el) {
      el = document.createElement('div'); el.id = 'bannerUpd'; el.className = 'banner-upd'; el.setAttribute('role', 'status');
      el.innerHTML = '<span class="bu-teks"></span><button type="button" class="btn btn-sm bu-muat">Muat ulang</button><button type="button" class="bu-tutup" aria-label="Nanti saja">×</button>';
      document.body.appendChild(el);
      el.querySelector('.bu-muat').onclick = function () { Pembaruan.muatUlang(el.getAttribute('data-v')); };
      el.querySelector('.bu-tutup').onclick = function () { try { sessionStorage.setItem('pju_upd_nanti', el.getAttribute('data-v') || 'sw'); } catch (e) { } el.remove(); Pembaruan.tampil = false; };
    }
    el.setAttribute('data-v', v || 'sw');
    el.querySelector('.bu-teks').textContent = pesan;
    this.tampil = true;
  },
  /* Hapus cache aset (tile peta dipertahankan), perbarui service worker, lalu muat ulang tanpa cache HTTP. */
  muatUlang: function (v) {
    try { if (v && v !== 'sw') sessionStorage.setItem('pju_upd_coba', v); } catch (e) { }
    var tugas = [];
    if (window.caches && caches.keys) tugas.push(caches.keys().then(function (k) { return Promise.all(k.filter(function (n) { return n.indexOf('tile') < 0; }).map(function (n) { return caches.delete(n); })); }));
    if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) tugas.push(navigator.serviceWorker.getRegistration().then(function (r) { if (!r) return; if (r.waiting) r.waiting.postMessage('lewati'); return r.update(); }));
    var selesai = function () { var u = location.pathname + '?r=' + Date.now() + location.hash; location.replace(u); };
    Promise.all(tugas.map(function (t) { return t.catch(function () { }); })).then(selesai, selesai);
    setTimeout(selesai, 4000);
  },
  /* Dipanggil saat app mulai: daftarkan SW tanpa cache HTTP & pantau versi baru yang menunggu. */
  pasangSw: function () {
    if (!('serviceWorker' in navigator) || location.protocol !== 'https:') return;
    navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
      var lapor = function (w) { if (w && navigator.serviceWorker.controller) Pembaruan.banner('Versi baru aplikasi sudah diunduh.', 'sw'); };
      if (reg.waiting) lapor(reg.waiting);
      reg.addEventListener('updatefound', function () {
        var w = reg.installing; if (!w) return;
        w.addEventListener('statechange', function () { if (w.state === 'installed' || w.state === 'activated') lapor(w); });
      });
      reg.update().catch(function () { });
      document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'visible') reg.update().catch(function () { }); });
    }).catch(function () { });
  }
};

/* ---------- klien API */
var BACA = {};
function aksiBaca(d) { d.split(/\s+/).forEach(function (a) { if (a) BACA[a] = 1; }); }
aksiBaca('auth.boot dash.data proyek.list proyek.get titik.riwayat tabel.data kml.proyek laporan.verif pengguna.list pengaturan.get log.list migrasi.pindai katalog.ies lampu.pindai');
function ApiError(code, message) { this.code = code || 'SERVER'; this.message = message || 'Terjadi kesalahan.'; }
ApiError.prototype = Object.create(Error.prototype);

var API = {
  token: '', lastMs: 0, versiServer: '',
  panggil: function (action, payload, o) {
    o = o || {};
    var self = this, req = { action: action, token: this.token, payload: Object.assign({}, payload || {}) };
    if (o.sesudah) req.payload._sesudah = o.sesudah;
    if (!CFG.GAS_API_URL || /GANTI|TEMPEL|xxx/i.test(CFG.GAS_API_URL)) return Promise.reject(new ApiError('CONFIG', 'Alamat server belum diisi di js/config.js.'));
    if (!o.diam) Muat.mulai();
    return this._kirim(req, o, 0).then(function (res) {
      if (!o.diam) Muat.selesai();
      if (res.tokenBaru) Sesi.simpanToken(res.tokenBaru);
      if (res.ms != null) self.lastMs = res.ms;
      if (res.v) { self.versiServer = res.v; Pembaruan.cek(res.v); }
      if (res.nq > 0) kurasNotif();
      if (!res.ok) {
        var er = res.error || {};
        if (er.code === 'AUTH_REQUIRED' && action !== 'auth.login') Sesi.berakhir(er.message);
        throw new ApiError(er.code, er.message);
      }
      if (!BACA[action] && action !== 'batch') Data.setelahTulis(o.sesudah, res.sesudah);
      return o.lengkap ? res : res.data;
    }, function (err) {
      if (!o.diam) Muat.selesai();
      throw err instanceof ApiError ? err : new ApiError('JARINGAN', (err && err.message) || 'Koneksi gagal.');
    });
  },
  _kirim: function (req, o, coba) {
    var self = this, ctrl = window.AbortController ? new AbortController() : null;
    var batas = setTimeout(function () { if (ctrl) ctrl.abort(); }, o.batasMs || 45000);
    var bolehUlang = BACA[req.action] || req.action === 'batch' || o.idempoten;
    return fetch(CFG.GAS_API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(req), redirect: 'follow', signal: ctrl ? ctrl.signal : undefined })
      .then(function (r) { clearTimeout(batas); if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .then(function (t) { try { return JSON.parse(t); } catch (e) { throw new ApiError('SERVER', 'Server membalas tidak valid. Periksa URL /exec dan akses "Siapa saja".'); } })
      .then(function (res) {
        if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < 2) return jeda(700 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
        return res;
      }, function (err) {
        clearTimeout(batas);
        if (err instanceof ApiError) throw err;
        if (bolehUlang && coba < 2 && navigator.onLine !== false) return jeda(600 * (coba + 1)).then(function () { return self._kirim(req, o, coba + 1); });
        throw new ApiError('JARINGAN', err && err.name === 'AbortError' ? 'Server tidak merespons (batas waktu). Coba lagi.' : 'Tidak dapat terhubung ke server.');
      });
  },
  hangatkan: function (l) {
    try { if (!CFG.GAS_API_URL) return; var k = 'warm_' + l, t = +sessionStorage.getItem(k) || 0; if (Date.now() - t < 240000) return; sessionStorage.setItem(k, Date.now()); fetch(CFG.GAS_API_URL + '?w=' + l, { mode: 'no-cors' }).catch(function () { }); } catch (e) { }
  }
};
var kurasNotif = debounce(function () { API.panggil('notif.kuras', {}, { diam: true }).catch(function () { }); }, 600);

/* ---------- lapisan data: SWR 30 dtk + dedupe + epoch + batch per tik + prefetch + simpan sesi */
function hashData(d) { var s = JSON.stringify(d) || '', h = 5381; for (var i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return h; }
var Data = {
  c: {}, inflight: {}, epoch: 0, dipakai: {}, antre: null, SEGAR: 30000,
  kunci: function (a, p) { return a + '|' + JSON.stringify(p || {}); },
  ambil: function (a, p, o) {
    o = o || {}; var k = this.kunci(a, p), e = this.c[k], segar = o.ttl == null ? this.SEGAR : o.ttl;
    this.dipakai[k] = 1;
    if (e && !o.paksa && !e.tulis) { if (e.basi || Date.now() - e.t > segar) this._jaringan(a, p, k, true); return Promise.resolve(e.d); }
    return this._jaringan(a, p, k, false);
  },
  ada: function (a, p) { var e = this.c[this.kunci(a, p)]; return e && !e.tulis ? e.d : null; },
  _jaringan: function (a, p, k, latar) {
    var self = this, ep = this.epoch;
    if (this.inflight[k]) return this.inflight[k];
    var pr = this._antre(a, p, latar).then(function (d) {
      delete self.inflight[k];
      if (ep !== self.epoch && latar) return d;
      var lama = self.c[k], h = hashData(d);
      self.c[k] = { d: d, t: Date.now(), h: h };
      self.simpanSesi();
      if (latar && lama && lama.h !== h && self.dipakai[k]) Router.segarkanDiam();
      return d;
    }, function (er) { delete self.inflight[k]; if (latar) return null; throw er; });
    this.inflight[k] = pr; return pr;
  },
  _antre: function (a, p, diam) {
    var self = this;
    return new Promise(function (ok, gagal) {
      if (!self.antre) { self.antre = []; setTimeout(function () { self._kirimAntre(); }, 0); }
      self.antre.push({ a: a, p: p, ok: ok, gagal: gagal, diam: diam });
    });
  },
  _kirimAntre: function () {
    var q = this.antre; this.antre = null;
    while (q && q.length) {
      var paket = q.splice(0, 10);
      if (paket.length === 1) { var j = paket[0]; API.panggil(j.a, j.p, { diam: j.diam }).then(j.ok, j.gagal); continue; }
      (function (paket) {
        API.panggil('batch', { calls: paket.map(function (j) { return { action: j.a, payload: j.p }; }) }, { diam: paket.every(function (j) { return j.diam; }) }).then(function (hasil) {
          paket.forEach(function (j, i) {
            var r = hasil[i] || {};
            if (r.tokenBaru) Sesi.simpanToken(r.tokenBaru);
            if (r.ok) j.ok(r.data);
            else { if (r.error && r.error.code === 'AUTH_REQUIRED') Sesi.berakhir(r.error.message); j.gagal(new ApiError((r.error || {}).code, (r.error || {}).message)); }
          });
        }, function (er) { paket.forEach(function (j) { j.gagal(er); }); });
      })(paket);
    }
  },
  setelahTulis: function (minta, hasil) {
    this.epoch++; var c = this.c, self = this;
    Object.keys(c).forEach(function (k) { c[k].basi = true; c[k].tulis = true; });
    (hasil || []).forEach(function (r, i) { var q = minta && minta[i]; if (r && r.ok && q) self.c[self.kunci(q[0], q[1])] = { d: r.data, t: Date.now(), h: hashData(r.data) }; });
    this.simpanSesi();
  },
  hapusSemua: function () { this.c = {}; this.inflight = {}; this.epoch++; try { sessionStorage.removeItem('swr_' + Sesi.uid()); } catch (e) { } },
  prefetch: function (daftar, segera) {
    var self = this, f = function () { daftar.forEach(function (x) { var k = self.kunci(x[0], x[1]); if (!self.c[k] && !self.inflight[k]) self._jaringan(x[0], x[1] || {}, k, true); }); };
    if (segera) f(); else if (window.requestIdleCallback) requestIdleCallback(f, { timeout: 2500 }); else setTimeout(f, 900);
  },
  simpanSesi: debounce(function () { try { var o = {}; Object.keys(Data.c).filter(function (k) { return !/^kml|^titik\.riwayat|^log\./.test(k); }).sort(function (a, b) { return Data.c[b].t - Data.c[a].t; }).slice(0, 30).forEach(function (k) { o[k] = Data.c[k]; }); sessionStorage.setItem('swr_' + Sesi.uid(), JSON.stringify(o)); } catch (e) { } }, 1200),
  pulihkanSesi: function () { try { var o = JSON.parse(sessionStorage.getItem('swr_' + Sesi.uid()) || '{}'); Object.keys(o).forEach(function (k) { o[k].basi = true; Data.c[k] = o[k]; }); } catch (e) { } }
};
function Q(a, p, o) { return Data.ambil(a, p, o); }
function T(a, p, o) { return API.panggil(a, p, o); }

/* ---------- sesi (token 12 jam di localStorage agar HP lapangan tetap masuk saat offline) */
var Sesi = {
  me: null, boot: null,
  uid: function () { return this.me ? this.me.email : 'anon'; },
  muat: function () {
    try { API.token = localStorage.getItem('pju_token') || ''; this.me = JSON.parse(localStorage.getItem('pju_me') || 'null'); } catch (e) { }
    return !!(API.token && this.me);
  },
  simpanToken: function (t) { API.token = t; try { localStorage.setItem('pju_token', t); } catch (e) { } },
  simpan: function (token, me) { this.simpanToken(token); this.me = me; try { localStorage.setItem('pju_me', JSON.stringify(me)); } catch (e) { } },
  bootTersimpan: function () { try { return JSON.parse(localStorage.getItem('pju_boot_' + this.uid()) || 'null'); } catch (e) { return null; } },
  terapkanBoot: function (b) { this.boot = b; if (b && b.me) { this.me = b.me; try { localStorage.setItem('pju_me', JSON.stringify(b.me)); } catch (e) { } } try { localStorage.setItem('pju_boot_' + this.uid(), JSON.stringify(b)); } catch (e) { } },
  hapus: function () {
    try { localStorage.removeItem('pju_token'); localStorage.removeItem('pju_me'); localStorage.removeItem('pju_boot_' + this.uid()); } catch (e) { }
    Data.hapusSemua(); API.token = ''; this.me = null; this.boot = null; HST = {};
  },
  berakhir: function (pesan) {
    if (!this.me) return;
    Offline.jumlah().then(function (n) {
      Sesi.hapus(); App.tampilLogin();
      toast((pesan || 'Sesi berakhir.') + (n ? ' ' + n + ' data offline tetap tersimpan dan akan terkirim setelah masuk.' : ''), 'warning', 6000);
    });
  },
  setelan: function () { return (this.boot && this.boot.setelan) || { toleransi: 10, jarakStandar: 40, jenisTiang: [], jenisLampu: [] }; },
  kode: function () { return this.me ? this.me.kode : ''; },
  peran: function () { var a = arguments; return Array.prototype.indexOf.call(a, this.kode()) > -1; }
};

/* ---------- router instan */
var Halaman = {}, HST = {};
var Router = {
  seq: 0, aktif: null, ctx: null,
  daftar: function (id, def) { Halaman[id] = def; },
  urai: function () {
    var h = location.hash.replace(/^#\/?/, ''), qi = h.indexOf('?'), q = {};
    if (qi > -1) { h.slice(qi + 1).split('&').forEach(function (kv) { var p = kv.split('='); if (p[0]) q[decodeURIComponent(p[0])] = decodeURIComponent(p[1] || ''); }); h = h.slice(0, qi); }
    var bag = h.split('/').filter(String).map(decodeURIComponent);
    return { id: bag[0] || '', args: bag.slice(1), q: q };
  },
  ke: function (h) { if (location.hash === h) this.tampilkan(); else location.hash = h; },
  tampilkan: function (o) {
    o = o || {};
    var r = this.urai(), def = Halaman[r.id];
    if (!def) { location.replace('#/' + App.halamanAwal()); return; }
    if (def.peran && def.peran.indexOf(Sesi.kode()) === -1) { toast('Halaman ini tidak tersedia untuk peran Anda.', 'warning'); location.replace('#/' + App.halamanAwal()); return; }
    var self = this, seq = ++this.seq, isi = $('#isi');
    if (this.ctx && this.ctx.keluar && !o.diam) { try { this.ctx.keluar(); } catch (e) { } }
    var el = document.createElement('div'); el.className = 'isi-hal';
    var nanti = [], pembersih = [];
    var ctx = {
      el: el, args: r.args, q: r.q, id: r.id, seq: seq,
      basi: function () { return seq !== self.seq; },
      nanti: function (fn) { nanti.push(fn); },
      bersih: function (fn) { pembersih.push(fn); },
      keluar: function () { pembersih.forEach(function (f) { try { f(); } catch (e) { } }); },
      st: HST[r.id] = HST[r.id] || {}
    };
    document.body.classList.toggle('peta-penuh', !!def.penuh);
    App.tandaiMenu(r.id);
    App.judul(typeof def.judul === 'function' ? def.judul(ctx) : def.judul);
    var selesai = false, scroll = o.diam ? window.scrollY : 0;
    if (!o.diam) setTimeout(function () { if (!selesai && seq === self.seq) { isi.innerHTML = '<div class="isi-hal">' + App.kerangka(def.kerangka) + '</div>'; } }, 90);
    else { var lama = $('.isi-hal', isi); if (lama && o.redup) lama.classList.add('redup'); }
    var p;
    try { p = Promise.resolve(def.render(ctx)); } catch (e) { p = Promise.reject(e); }
    return p.then(function () {
      selesai = true;
      if (ctx.basi()) { ctx.keluar(); return; }
      if (self.ctx && self.ctx !== ctx && o.diam && self.ctx.keluar) { try { self.ctx.keluar(); } catch (e) { } }
      isi.innerHTML = ''; isi.appendChild(el); self.ctx = ctx; self.aktif = r.id; isi.setAttribute('data-hal', r.id + '#' + seq);
      nanti.forEach(function (fn) { try { fn(); } catch (e) { console.error(e); } });
      if (o.diam) window.scrollTo(0, scroll); else window.scrollTo(0, 0);
    }, function (e) {
      selesai = true;
      if (ctx.basi()) return;
      console.error(e);
      isi.innerHTML = '<div class="isi-hal"><div class="card kosong">' + I('cloud-off', 'ilus') + '<h3>Gagal memuat halaman</h3><p>' + esc(e && e.message) + '</p><button class="btn primary" onclick="Router.tampilkan()">' + I('refresh') + ' Coba lagi</button></div></div>';
      self.ctx = ctx; self.aktif = r.id;
    });
  },
  segarkanDiam: debounce(function () { var def = Halaman[Router.aktif]; if (!def || def.tanpaSegarDiam || $('.lapis')) return; Router.tampilkan({ diam: true }); }, 120),
  muatUlang: function () { return this.tampilkan({ diam: true, redup: true }); }
};
