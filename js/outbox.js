/* outbox.js — Mode offline: antrean titik & foto di IndexedDB, salinan data proyek untuk dibuka tanpa sinyal,
 * sinkron otomatis saat online. Aman diulang karena ID titik dibuat di HP (UUID) dan server melakukan upsert. */
'use strict';
var IDB = (function () {
  var dbP = null;
  function db() {
    if (!dbP) dbP = new Promise(function (ok, gagal) {
      var r = indexedDB.open('survey-pju', 1);
      r.onupgradeneeded = function () { var d = r.result; if (!d.objectStoreNames.contains('kv')) d.createObjectStore('kv'); if (!d.objectStoreNames.contains('outbox')) d.createObjectStore('outbox', { keyPath: 'k', autoIncrement: true }); };
      r.onsuccess = function () { ok(r.result); }; r.onerror = function () { gagal(r.error); };
    });
    return dbP;
  }
  function tx(store, mode, fn) { return db().then(function (d) { return new Promise(function (ok, gagal) { var t = d.transaction(store, mode), s = t.objectStore(store), hasil; var r = fn(s); if (r) r.onsuccess = function () { hasil = r.result; }; t.oncomplete = function () { ok(hasil); }; t.onerror = function () { gagal(t.error); }; }); }); }
  return {
    get: function (k) { return tx('kv', 'readonly', function (s) { return s.get(k); }); },
    set: function (k, v) { return tx('kv', 'readwrite', function (s) { return s.put(v, k); }); },
    del: function (k) { return tx('kv', 'readwrite', function (s) { return s.delete(k); }); },
    tambah: function (v) { return tx('outbox', 'readwrite', function (s) { return s.add(v); }); },
    semua: function () { return tx('outbox', 'readonly', function (s) { return s.getAll(); }); },
    hapus: function (ks) { return tx('outbox', 'readwrite', function (s) { ks.forEach(function (k) { s.delete(k); }); return null; }); },
    kosongkan: function () { return tx('outbox', 'readwrite', function (s) { return s.clear(); }); }
  };
})();

var Offline = {
  sibuk: false, pendengar: [],
  dengar: function (fn) { this.pendengar.push(fn); return function () { Offline.pendengar = Offline.pendengar.filter(function (f) { return f !== fn; }); }; },
  kabar: function () { var s = this; this.jumlah().then(function (n) { s.pendengar.forEach(function (f) { try { f(n, s.sibuk); } catch (e) { } }); App.chipSinkron(n, s.sibuk); }); },
  /** Simpan/ambil salinan data proyek (untuk dibuka saat offline) */
  simpanBundle: function (id, b) { return IDB.set('bundle_' + id, b).catch(function () { }); },
  ambilBundle: function (id) { return IDB.get('bundle_' + id).catch(function () { return null; }); },
  /** Antrekan operasi: { jenis:'titik', idProyek, op:'simpan'|'hapus', t } atau { jenis:'foto', idProyek, idTitik, data } */
  antre: function (item) { item.user = Sesi.uid(); item.waktu = Date.now(); var s = this; return IDB.tambah(item).then(function () { s.kabar(); s.sinkronNanti(); }); },
  semua: function () { return IDB.semua().then(function (a) { return (a || []).filter(function (x) { return x.user === Sesi.uid(); }); }).catch(function () { return []; }); },
  jumlah: function () { return this.semua().then(function (a) { return a.length; }); },
  untukProyek: function (id) { return this.semua().then(function (a) { return a.filter(function (x) { return x.idProyek === id; }); }); },
  sinkronNanti: debounce(function () { Offline.sinkron(); }, 400),
  /** Kirim antrean: titik per proyek (maks. 100 op per kiriman), lalu foto satu per satu */
  sinkron: function () {
    var s = this;
    if (s.sibuk || !API.token || navigator.onLine === false) return Promise.resolve();
    s.sibuk = true; s.kabar();
    return s.semua().then(function (semua) {
      var titik = semua.filter(function (x) { return x.jenis === 'titik'; });
      var perProyek = {};
      titik.forEach(function (x) { (perProyek[x.idProyek] = perProyek[x.idProyek] || []).push(x); });
      var rantai = Promise.resolve();
      Object.keys(perProyek).forEach(function (idP) {
        var daftar = perProyek[idP];
        for (var i = 0; i < daftar.length; i += 100) (function (paket) {
          rantai = rantai.then(function () {
            return T('titik.sync', { idProyek: idP, ops: paket.map(function (x) { return { op: x.op, t: x.t }; }) }, { diam: true, idempoten: true, sesudah: [['proyek.get', { id: idP }]] }).then(function (res) {
              var tolak = {}; (res.ditolak || []).forEach(function (d) { tolak[d.id] = d.pesan; });
              if ((res.ditolak || []).length) toast((res.ditolak.length) + ' titik ditolak server: ' + res.ditolak[0].pesan, 'warning', 6000);
              return IDB.hapus(paket.map(function (x) { return x.k; })).then(function () {
                var b = Data.ada('proyek.get', { id: idP }); if (b) s.simpanBundle(idP, b);
                s.pendengar.forEach(function (f) { try { f(-1, true, idP); } catch (e) { } });
              });
            }, function (e) {
              if (e.code === 'LOCKED' || e.code === 'FORBIDDEN' || e.code === 'NOT_FOUND') { // tidak akan pernah diterima → buang dengan pemberitahuan
                toast('Data offline proyek ini tidak bisa dikirim: ' + e.message, 'error', 7000);
                return IDB.hapus(paket.map(function (x) { return x.k; }));
              }
              throw e;
            });
          });
        })(daftar.slice(i, i + 100));
      });
      return rantai.then(function () {
        var foto = semua.filter(function (x) { return x.jenis === 'foto'; }), r2 = Promise.resolve();
        foto.forEach(function (x) {
          r2 = r2.then(function () {
            return T('foto.upload', { idTitik: x.idTitik, data: x.data }, { diam: true, idempoten: true }).then(function (res) {
              return IDB.hapus([x.k]).then(function () { s.pendengar.forEach(function (f) { try { f(-2, true, x.idProyek, x.idTitik, res.url); } catch (e) { } }); });
            }, function (e) {
              if (e.code === 'NOT_FOUND' || e.code === 'JARINGAN' || e.code === 'SERVER_BUSY') throw e;
              toast('Foto tiang tidak terkirim: ' + e.message, 'warning'); return IDB.hapus([x.k]);
            });
          });
        });
        return r2;
      });
    }).then(function () { s.sibuk = false; s.kabar(); }, function (e) {
      s.sibuk = false; s.kabar();
      if (e && e.code !== 'JARINGAN') console.warn('sinkron', e);
      setTimeout(function () { Offline.sinkron(); }, 30000); // coba lagi nanti
    });
  }
};
window.addEventListener('online', function () { Offline.sinkron(); Offline.kabar(); });
window.addEventListener('offline', function () { Offline.kabar(); });

/** Kompres foto di HP: lebar maks. 1280 px, JPEG ±300 KB */
function kompresFoto(file) {
  return new Promise(function (ok, gagal) {
    var img = new Image(), url = URL.createObjectURL(file);
    img.onload = function () {
      URL.revokeObjectURL(url);
      var w = img.naturalWidth, h = img.naturalHeight, s = Math.min(1, 1280 / Math.max(w, h));
      var c = document.createElement('canvas'); c.width = Math.round(w * s); c.height = Math.round(h * s);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      var q = 0.82, d = c.toDataURL('image/jpeg', q);
      while (d.length > 400000 && q > 0.35) { q -= 0.1; d = c.toDataURL('image/jpeg', q); }
      ok(d);
    };
    img.onerror = function () { URL.revokeObjectURL(url); gagal(new Error('Foto tidak bisa dibaca.')); };
    img.src = url;
  });
}

/** Ambil data proyek: cache/jaringan, cadangan salinan offline */
function ambilProyek(id, o) {
  return Q('proyek.get', { id: id }, o).then(function (b) { Offline.simpanBundle(id, b); return b; }, function (e) {
    if (e.code !== 'JARINGAN') throw e;
    return Offline.ambilBundle(id).then(function (b) { if (!b) throw new ApiError('JARINGAN', 'Offline dan data proyek ini belum pernah dibuka di HP ini.'); b._offline = true; return b; });
  });
}
