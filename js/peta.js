/* peta.js — Pembantu Leaflet: peta satelit/jalan tanpa API key, penanda tiang bernomor, panel KWH, jalur & label jarak. */
'use strict';
var WARNA_STATUS = { Draft: '#64748B', Survey: '#1D4ED8', Simulasi: '#7C3AED', Diajukan: '#CA8A04', Revisi: '#EA580C', Disetujui: '#16A34A', Terkunci: '#14532D' };
var Peta = {
  lapis: function () {
    return {
      satelit: L.layerGroup([
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, attribution: 'Citra © Esri', crossOrigin: true }),
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', { maxZoom: 21, maxNativeZoom: 19, opacity: .9, crossOrigin: true })
      ]),
      jalan: L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 21, maxNativeZoom: 19, attribution: '© OpenStreetMap', crossOrigin: true })
    };
  },
  /** o: { satelit:true, zoom:false, toggle:true, statis:false } */
  buat: function (el, o) {
    o = o || {};
    var map = L.map(el, { zoomControl: false, attributionControl: true, preferCanvas: false, tap: true, dragging: !o.statis, scrollWheelZoom: !o.statis, doubleClickZoom: !o.statis, touchZoom: !o.statis, boxZoom: false, keyboard: !o.statis, zoomSnap: o.statis ? 0.25 : 1 });
    map.attributionControl.setPrefix('');
    var ly = this.lapis(), mode = o.satelit === false ? 'jalan' : (localStorage.getItem('pju_lapis') || 'satelit');
    if (o.paksaLapis) mode = o.paksaLapis;
    ly[mode].addTo(map); map._lapis = ly; map._mode = mode;
    map.setView([-2.5, 118], 5);
    if (o.toggle) {
      var t = L.DomUtil.create('div', 'lapis-toggle', el);
      t.innerHTML = '<button type="button" data-l="jalan">Jalan</button><button type="button" data-l="satelit">Satelit</button>';
      var set = function (m) { map.removeLayer(ly[map._mode]); ly[m].addTo(map); map._mode = m; localStorage.setItem('pju_lapis', m); $$('button', t).forEach(function (b) { b.classList.toggle('on', b.dataset.l === m); }); };
      $$('button', t).forEach(function (b) { b.classList.toggle('on', b.dataset.l === mode); b.onclick = function (e) { e.stopPropagation(); set(b.dataset.l); }; });
      L.DomEvent.disableClickPropagation(t);
    }
    setTimeout(function () { map.invalidateSize(); }, 60);
    return map;
  },
  ikonTiang: function (no, o) {
    o = o || {};
    return L.divIcon({ className: '', iconSize: [30, 30], iconAnchor: [15, 15], html: '<div class="mk-tiang' + (o.lebih ? ' lebih' : '') + (o.pilih ? ' pilih' : '') + (o.catatan ? ' catatan' : '') + (o.lokal ? ' lokal' : '') + '">' + esc(no) + (o.double ? '<span class="d2">2</span>' : '') + '</div>' });
  },
  ikonPanel: function (no) {
    return L.divIcon({ className: '', iconSize: [34, 54], iconAnchor: [17, 17], html: '<div style="display:grid;justify-items:center;gap:3px"><div class="mk-panel">' + I('zap') + '</div><div class="mk-panel-lbl">KWH ' + esc(no) + '</div></div>' });
  },
  /**
   * Gambar seluruh proyek. hasil = Hitung.proyek(...). o: { label:true, klikTitik, klikBentang, geser, geserTitik, pilih, catatanTitik:{id:1}, lokal:{id:1}, ruas: 'ID' (hanya ruas ini) }
   */
  gambar: function (map, bundle, hasil, o) {
    o = o || {};
    var g = L.featureGroup().addTo(map), byId = {};
    bundle.titik.forEach(function (t) { byId[t.ID_Titik] = t; });
    var ruasF = function (id) { return !o.ruas || o.ruas === id; };
    var lebihKe = {};
    hasil.bentang.forEach(function (b) {
      if (!ruasF(b.ID_Ruas)) return;
      if (b.Melebihi) lebihKe[b.ID_Ke] = 1;
      var garis = L.polyline([[b.Lat1, b.Lon1], [b.Lat2, b.Lon2]], { color: b.Panel ? '#A5D6A7' : (b.Melebihi ? '#F59E0B' : '#2E7D32'), weight: b.Panel ? 3 : 5, dashArray: b.Panel ? '6 7' : null, opacity: .95, interactive: !!o.klikBentang }).addTo(g);
      if (o.klikBentang) { garis.options.weight = 7; garis.on('click', function (e) { L.DomEvent.stop(e); o.klikBentang(b, e.latlng); }); }
      if (o.label !== false) {
        var mid = [(b.Lat1 + b.Lat2) / 2, (b.Lon1 + b.Lon2) / 2];
        garis.bindTooltip((b.Melebihi ? '⚠ ' : '') + fAngka(b.Jarak_m) + ' m', { permanent: true, direction: 'center', className: 'lbl-jarak' + (b.Melebihi ? ' lebih' : ''), offset: [0, 0] }).openTooltip(mid);
      }
    });
    var penanda = {};
    bundle.titik.forEach(function (t) {
      if (!Hitung.aktif(t)) return;
      var h = hasil.titik[t.ID_Titik] || {};
      if (t.Jenis_Titik !== 'Panel' && !ruasF(t.ID_Ruas)) return;
      var ikon = t.Jenis_Titik === 'Panel' ? Peta.ikonPanel(h.No_Tiang || '?') : Peta.ikonTiang(h.No_Tiang || '?', { lebih: lebihKe[t.ID_Titik], double: t.Tipe_Ornamen === 'Double', pilih: o.pilih === t.ID_Titik, catatan: o.catatanTitik && o.catatanTitik[t.ID_Titik], lokal: o.lokal && o.lokal[t.ID_Titik] });
      var m = L.marker([Hitung.num(t.Latitude), Hitung.num(t.Longitude)], { icon: ikon, draggable: !!o.geser, zIndexOffset: t.Jenis_Titik === 'Panel' ? 500 : 0, keyboard: false }).addTo(g);
      if (o.klikTitik) m.on('click', function (e) { L.DomEvent.stop(e); o.klikTitik(t, h); });
      if (o.geser && o.geserTitik) m.on('dragend', function () { o.geserTitik(t, m.getLatLng()); });
      penanda[t.ID_Titik] = m;
    });
    g._penanda = penanda;
    return g;
  },
  pas: function (map, titik, pad) {
    var pts = (titik || []).filter(Hitung.aktif).map(function (t) { return [Hitung.num(t.Latitude), Hitung.num(t.Longitude)]; });
    if (!pts.length) return false;
    if (pts.length === 1) map.setView(pts[0], 18); else map.fitBounds(pts, { padding: [pad || 40, pad || 40], maxZoom: 19 });
    return true;
  },
  gmaps: function (lat, lon) { return 'https://www.google.com/maps/dir/?api=1&destination=' + lat + ',' + lon; }
};
