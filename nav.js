/* カーナビ画面（iOS 12 Safari 対応のため ES5 で記述） */
(function () {
  'use strict';

  var C = window.NAV_CONFIG || {};
  var Q = parseQuery();
  var DEMO = Q.demo === '1';
  var SIM = DEMO || Q.sim === '1';
  var TOKEN = DEMO ? '' : (C.mapboxToken || '');
  var TILE = 256, D2R = Math.PI / 180;
  var WD = ['日', '月', '火', '水', '木', '金', '土'];
  var TYPE_LABEL = { michi: '道の駅', sa: 'SA', pa: 'PA', ic: 'IC' };
  var POI_COUNT = Math.min(9, C.poiCount || 9);

  /* ---------- 小道具 ---------- */
  function parseQuery() {
    var o = {};
    location.search.replace(/[?&]([^=&]+)=?([^&]*)/g, function (_, k, v) { o[k] = decodeURIComponent(v); });
    return o;
  }
  function $(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }
  function hm(d) { return d.getHours() + ':' + pad(d.getMinutes()); }
  function now() { return Date.now ? Date.now() : new Date().getTime(); }
  function dist(la1, lo1, la2, lo2) {
    var dLa = (la2 - la1) * D2R, dLo = (lo2 - lo1) * D2R;
    var a = Math.sin(dLa / 2) * Math.sin(dLa / 2) +
      Math.cos(la1 * D2R) * Math.cos(la2 * D2R) * Math.sin(dLo / 2) * Math.sin(dLo / 2);
    return 12742000 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }
  function bearing(la1, lo1, la2, lo2) {
    var y = Math.sin((lo2 - lo1) * D2R) * Math.cos(la2 * D2R);
    var x = Math.cos(la1 * D2R) * Math.sin(la2 * D2R) -
      Math.sin(la1 * D2R) * Math.cos(la2 * D2R) * Math.cos((lo2 - lo1) * D2R);
    return (Math.atan2(y, x) / D2R + 360) % 360;
  }
  function adiff(a, b) { var d = (b - a) % 360; if (d > 180) d -= 360; if (d < -180) d += 360; return d; }
  function wx(lon, z) { return (lon + 180) / 360 * TILE * Math.pow(2, z); }
  function wy(lat, z) {
    var s = Math.sin(lat * D2R);
    return (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * TILE * Math.pow(2, z);
  }
  function fmtDist(m) {
    if (m < 1000) return { v: m < 100 ? Math.max(10, Math.round(m / 10) * 10) : Math.round(m / 50) * 50, u: 'm' };
    return { v: m < 10000 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000)), u: 'km' };
  }
  function fmtMin(sec) {
    var m = Math.max(1, Math.round(sec / 60));
    if (m < 60) return m + '<small>分</small>';
    return Math.floor(m / 60) + '<small>時間</small>' + (m % 60) + '<small>分</small>';
  }
  function sget(k, d) {
    try { var v = localStorage.getItem('nav_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; }
  }
  function sset(k, v) { try { localStorage.setItem('nav_' + k, JSON.stringify(v)); } catch (e) {} }
  function request(url, cb, body) {
    var x = new XMLHttpRequest(), done = false;
    function fin(err, j) { if (done) return; done = true; cb(err, j); }
    x.open(body ? 'POST' : 'GET', url, true);
    if (body) x.setRequestHeader('Content-Type', 'application/x-www-form-urlencoded');
    x.timeout = body ? 90000 : 15000;
    x.onreadystatechange = function () {
      if (x.readyState !== 4) return;
      if (x.status >= 200 && x.status < 300) {
        var j; try { j = JSON.parse(x.responseText); } catch (e) { fin(e); return; }
        fin(null, j);
      } else fin(new Error('HTTP ' + x.status));
    };
    x.ontimeout = function () { fin(new Error('timeout')); };
    x.onerror = function () { fin(new Error('network')); };
    x.send(body || null);
  }
  function decode6(str) {
    var idx = 0, lat = 0, lon = 0, out = [];
    while (idx < str.length) {
      var b, shift = 0, res = 0;
      do { b = str.charCodeAt(idx++) - 63; res |= (b & 31) << shift; shift += 5; } while (b >= 32);
      lat += (res & 1) ? ~(res >> 1) : (res >> 1);
      shift = 0; res = 0;
      do { b = str.charCodeAt(idx++) - 63; res |= (b & 31) << shift; shift += 5; } while (b >= 32);
      lon += (res & 1) ? ~(res >> 1) : (res >> 1);
      out.push([lat / 1e6, lon / 1e6]);
    }
    return out;
  }
  var toastTimer;
  function toast(msg, ms) {
    var t = $('toast');
    t.textContent = msg; t.className = 'toast';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.className = 'toast hidden'; }, ms || 3500);
  }
  function note(msg) {
    var n = $('note');
    if (!msg) { n.className = 'note hidden'; return; }
    n.textContent = msg; n.className = 'note';
  }

  /* ---------- 矢印アイコン ---------- */
  var ARROW = {
    straight: '<path d="M24 44V10" /><path d="M12 21L24 8l12 13" />',
    right: '<path d="M16 44V26q0-8 8-8h14" /><path d="M30 8l11 10-11 10" />',
    slight: '<path d="M18 44V28L34 12" /><path d="M21 11h14v14" />',
    sharp: '<path d="M14 6v20q0 8 8 8h0L36 20" /><path d="M24 20h13v13" />',
    uturn: '<path d="M32 44V20q0-10-9-10t-9 10v14" /><path d="M6 27l8 9 8-9" />',
    arrive: '<circle cx="24" cy="20" r="9" /><path d="M24 29v15" />',
    round: '<circle cx="24" cy="22" r="8" /><path d="M24 44V30" /><path d="M30 16l8-8M30 8h8v8" />'
  };
  function arrowSVG(type, mod, color) {
    var key = 'straight', flip = false;
    if (type === 'arrive') key = 'arrive';
    else if (type === 'roundabout' || type === 'rotary') key = 'round';
    else if (mod === 'uturn') key = 'uturn';
    else if (mod === 'right' || mod === 'left') key = 'right';
    else if (mod === 'slight right' || mod === 'slight left') key = 'slight';
    else if (mod === 'sharp right' || mod === 'sharp left') key = 'sharp';
    if (mod && mod.indexOf('left') >= 0) flip = true;
    if (key === 'uturn') flip = !flip;
    return '<svg viewBox="0 0 48 48"><g fill="none" stroke="' + (color || '#16201b') +
      '" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"' +
      (flip ? ' transform="translate(48 0) scale(-1 1)"' : '') + '>' + ARROW[key] + '</g></svg>';
  }
  function actionText(st) {
    var t = st.type, m = st.mod || '';
    if (t === 'arrive') return '目的地';
    if (t === 'roundabout' || t === 'rotary') return 'ロータリー';
    var dir = {
      'uturn': 'Uターン', 'sharp right': '大きく右', 'right': '右折', 'slight right': 'やや右',
      'straight': '直進', 'slight left': 'やや左', 'left': '左折', 'sharp left': '大きく左'
    }[m] || '直進';
    if (t === 'fork' || t === 'off ramp' || t === 'on ramp' || t === 'merge') {
      if (m.indexOf('right') >= 0) dir = '右方向'; else if (m.indexOf('left') >= 0) dir = '左方向';
    }
    if (t === 'off ramp') dir += '・出口';
    return dir;
  }
  function whereText(st) {
    if (st.type === 'arrive' && S.route) return { main: S.route.dest.name, sub: '' };
    if (st.jn) return { main: st.jn, sub: /交差点$/.test(st.jn) ? '' : '交差点' };
    if (st.bn) return { main: st.bn, sub: '' };
    if (st.dests) return { main: st.dests, sub: '方面' };
    if (st.name) return { main: st.name, sub: 'へ' };
    return { main: st.ins || actionText(st), sub: '' };
  }

  /* ---------- 状態 ---------- */
  var S = {
    lat: null, lon: null, spd: 0, hdg: 0, acc: null, t: 0, fixDt: 1, compass: null,
    zAuto: 16, zCand: 16, zCount: 0, zManual: sget('zManual', 0),
    northUp: sget('northUp', false), voice: sget('voice', C.voice !== false), panel: sget('panel', true),
    tab: 'poi', filter: 'all', night: false,
    route: null, prog: null, off: 0, lastReroute: 0, routing: false,
    pois: [], ahead: [], matrix: {}, mtxAt: 0, mtxKey: '', mtxPos: null,
    place: '', placeAt: 0, placePos: null,
    holdPanelUntil: 0, lastPanel: 0
  };
  var M = { W: 0, H: 0, ax: 0, ay: 0, ox: 0, oy: 0, z: null, style: null, angle: 0, tiles: {}, gen: 0, marks: {} };

  /* ---------- 時計 ---------- */
  function tickClock() {
    var d = new Date();
    $('ymd').textContent = d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日（' + WD[d.getDay()] + '）';
    $('hm').textContent = hm(d);
    $('ss').textContent = ':' + pad(d.getSeconds());
    var g = $('gps');
    if (S.lat == null) { g.textContent = 'GPS 受信待ち'; g.className = 'gps bad'; }
    else if (!SIM && now() - S.t > 6000) { g.textContent = 'GPS 受信が途切れています'; g.className = 'gps bad'; }
    else {
      g.textContent = SIM ? (DEMO ? 'デモ表示' : 'シミュレーション') : 'GPS ±' + Math.round(S.acc || 0) + 'm';
      g.className = (S.acc > 50 && !SIM) ? 'gps bad' : 'gps';
    }
  }

  /* ---------- 速度計 ---------- */
  var GMAX = 140;
  function arcPath(v) {
    var a0 = 210, sweep = 240 * Math.min(1, Math.max(0, v / GMAX));
    var cx = 100, cy = 92, r = 82;
    function pt(a) { var t = (a) * D2R; return (cx + r * Math.cos(t)).toFixed(1) + ' ' + (cy - r * Math.sin(t)).toFixed(1); }
    if (sweep < 0.5) return '';
    return 'M' + pt(a0) + 'A' + r + ' ' + r + ' 0 ' + (sweep > 180 ? 1 : 0) + ' 1 ' + pt(a0 - sweep);
  }
  function drawGauge(kmh, limit) {
    var ticks = '';
    for (var v = 0; v <= GMAX; v += 20) {
      var a = (210 - 240 * v / GMAX) * D2R, c1 = 100 + 70 * Math.cos(a), s1 = 92 - 70 * Math.sin(a);
      var c2 = 100 + 64 * Math.cos(a), s2 = 92 - 64 * Math.sin(a);
      ticks += '<line x1="' + c1.toFixed(1) + '" y1="' + s1.toFixed(1) + '" x2="' + c2.toFixed(1) + '" y2="' + s2.toFixed(1) + '"/>';
    }
    var over = limit && kmh > limit + 2;
    $('gauge').innerHTML =
      '<path d="' + arcPath(GMAX) + '" fill="none" stroke="#2a3730" stroke-width="9"/>' +
      '<path d="' + arcPath(kmh) + '" fill="none" stroke="' + (over ? '#e0584c' : '#8fbf8a') + '" stroke-width="9"/>' +
      '<g stroke="#4a5a51" stroke-width="2">' + ticks + '</g>';
    $('spd').textContent = S.lat == null ? '--' : String(Math.round(kmh));
    $('limit').innerHTML = limit ? '<span class="lim">' + limit + '</span>' : '';
    document.querySelector('.b-speed').className = 'b-speed' + (over ? ' over' : '');
  }

  /* ---------- 地図 ---------- */
  var mapEl = $('map'), layer = $('layer'), car = $('car');
  var routeSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  layer.appendChild(routeSvg);
  var markLayer = document.createElement('div');
  layer.appendChild(markLayer);
  car.innerHTML = '<svg viewBox="0 0 44 44"><circle cx="22" cy="22" r="20" fill="rgba(47,111,214,.18)"/>' +
    '<path d="M22 5L35 36 22 29 9 36Z" fill="#2f6fd6" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>';

  function styleNow() { return S.night ? (C.styleNight || 'mapbox/navigation-night-v1') : (C.styleDay || 'mapbox/navigation-day-v1'); }
  function setXf(el, xf, dur) {
    var tr = dur ? ('-webkit-transform ' + dur + 's linear') : 'none';
    el.style.webkitTransition = tr; el.style.transition = dur ? ('transform ' + dur + 's linear') : 'none';
    el.style.webkitTransform = xf; el.style.transform = xf;
  }
  function mapResize() {
    M.W = mapEl.offsetWidth; M.H = mapEl.offsetHeight;
    M.ax = Math.round(M.W / 2); M.ay = Math.round(M.H * (C.carAnchorY || 0.72));
    car.style.left = M.ax + 'px'; car.style.top = M.ay + 'px';
    if (GL) GL.resize();
    render(false);
  }
  function zoomNow() { return Math.max(10, Math.min(18, S.zAuto + S.zManual)); }
  function clearTiles() {
    for (var k in M.tiles) if (M.tiles.hasOwnProperty(k)) layer.removeChild(M.tiles[k].el);
    M.tiles = {};
  }

  /* ---------- 日本式の地図（ベクター描画） ---------- */
  var GL = null, glRouteRef = null, glPoiKey = '';
  var ROAD = {
    minor: ['street', 'street_limited', 'service', 'tertiary', 'tertiary_link', 'roundabout', 'mini_roundabout'],
    pref: ['secondary', 'secondary_link', 'primary', 'primary_link'],
    trunk: ['trunk', 'trunk_link'],
    motorway: ['motorway', 'motorway_link']
  };
  function palette(night) {
    var rc = C.roadColors || {};
    return night ? {
      bg: '#1e2530', water: '#2b3f57', park: '#24332a', building: '#2b323d',
      minor: '#4a5463', minorCase: '#1a2029', label: '#d8dde4', halo: '#1e2530', sub: '#9aa4b0',
      pref: rc.prefNight || '#3f8f4c', trunk: rc.trunkNight || '#b8443b', motorway: rc.motorwayNight || '#3b62a8',
      caseDark: '#11161d', route: C.routeColorNight || '#c27cf0'
    } : {
      bg: '#f3f0e8', water: '#a9cce8', park: '#d5e8c6', building: '#e2dcd0',
      minor: '#ffffff', minorCase: '#cfc8ba', label: '#333333', halo: '#ffffff', sub: '#6b6b6b',
      pref: rc.pref || '#52b25a', trunk: rc.trunk || '#e0493c', motorway: rc.motorway || '#3b6fc4',
      caseDark: '#7d7466', route: C.routeColor || '#9a3fd6'
    };
  }
  function zw(a, b, c) { return ['interpolate', ['exponential', 1.6], ['zoom'], 10, a, 14, b, 18, c]; }
  function classIn(list) { return ['match', ['get', 'class'], list, true, false]; }
  function routeGeo() {
    var r = S.route, coords = [];
    if (r) for (var i = 0; i < r.coords.length; i++) coords.push([r.coords[i][1], r.coords[i][0]]);
    return { type: 'FeatureCollection', features: coords.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: coords } }] : [] };
  }
  function poiGeo() {
    var f = [], i, P = palette(S.night);
    var col = { michi: '#2e7d4f', sa: '#2f5fa8', pa: '#5b85c2', ic: '#d9b13b', dest: '#e0584c' };
    for (i = 0; i < S.ahead.length; i++) {
      var p = S.ahead[i].poi;
      f.push({ type: 'Feature', properties: { c: col[p.t], l: p.t === 'michi' ? '駅' : TYPE_LABEL[p.t], tc: p.t === 'ic' ? '#1b1b1b' : '#ffffff' },
        geometry: { type: 'Point', coordinates: [p.lo, p.la] } });
    }
    if (S.route) f.push({ type: 'Feature', properties: { c: col.dest, l: '着', tc: '#ffffff' },
      geometry: { type: 'Point', coordinates: [S.route.dest.lon, S.route.dest.lat] } });
    return { type: 'FeatureCollection', features: f };
  }
  function buildStyle(night) {
    var P = palette(night), F = ['DIN Offc Pro Medium', 'Arial Unicode MS Regular'];
    var name = ['coalesce', ['get', 'name_ja'], ['get', 'name']];
    var L = [
      { id: 'bg', type: 'background', paint: { 'background-color': P.bg } },
      { id: 'park', type: 'fill', source: 's', 'source-layer': 'landuse',
        filter: ['match', ['get', 'class'], ['park', 'grass', 'wood', 'scrub', 'cemetery', 'pitch', 'agriculture'], true, false],
        paint: { 'fill-color': P.park, 'fill-opacity': 0.8 } },
      { id: 'water', type: 'fill', source: 's', 'source-layer': 'water', paint: { 'fill-color': P.water } },
      { id: 'building', type: 'fill', source: 's', 'source-layer': 'building', minzoom: 15, paint: { 'fill-color': P.building } }
    ];
    var groups = [
      { k: 'minor', min: 12, w: [0.5, 3, 16], fill: P.minor, cas: P.minorCase },
      { k: 'pref', min: 9, w: [1, 5, 20], fill: P.pref, cas: P.caseDark },
      { k: 'trunk', min: 8, w: [1.4, 6, 22], fill: P.trunk, cas: P.caseDark },
      { k: 'motorway', min: 7, w: [1.6, 6.5, 24], fill: P.motorway, cas: P.caseDark }
    ], g;
    for (g = 0; g < groups.length; g++) {
      var G = groups[g];
      L.push({ id: 'case-' + G.k, type: 'line', source: 's', 'source-layer': 'road', minzoom: G.min, filter: classIn(ROAD[G.k]),
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': G.cas, 'line-width': zw(G.w[0] + 1, G.w[1] + 2, G.w[2] + 3) } });
    }
    for (g = 0; g < groups.length; g++) {
      var H = groups[g];
      L.push({ id: 'road-' + H.k, type: 'line', source: 's', 'source-layer': 'road', minzoom: H.min, filter: classIn(ROAD[H.k]),
        layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': H.fill, 'line-width': zw(H.w[0], H.w[1], H.w[2]),
          'line-opacity': ['match', ['get', 'structure'], 'tunnel', 0.45, 1] } });
    }
    L.push(
      { id: 'route-case', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': '#ffffff', 'line-width': zw(7, 11, 20), 'line-opacity': 0.9 } },
      { id: 'route', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' },
        paint: { 'line-color': P.route, 'line-width': zw(4, 7, 14) } },
      { id: 'road-label', type: 'symbol', source: 's', 'source-layer': 'road', minzoom: 13,
        filter: classIn(ROAD.minor.concat(ROAD.pref, ROAD.trunk, ROAD.motorway)),
        layout: { 'symbol-placement': 'line', 'text-field': name, 'text-font': F, 'text-size': 12, 'symbol-spacing': 300,
          'text-max-angle': 30, 'text-pitch-alignment': 'viewport' },
        paint: { 'text-color': P.label, 'text-halo-color': P.halo, 'text-halo-width': 1.5 } },
      { id: 'shield', type: 'symbol', source: 's', 'source-layer': 'road', minzoom: 10,
        filter: ['all', ['has', 'ref'], ['<=', ['get', 'reflen'], 3], classIn(ROAD.pref.concat(ROAD.trunk))],
        layout: { 'symbol-placement': 'line', 'symbol-spacing': 350,
          'icon-image': ['concat', ['match', ['get', 'class'], ROAD.trunk, 'sh-k-', 'sh-p-'], ['to-string', ['get', 'reflen']]],
          'icon-rotation-alignment': 'viewport', 'text-rotation-alignment': 'viewport',
          'text-field': ['get', 'ref'], 'text-font': F, 'text-size': 12.5,
          'text-offset': ['match', ['get', 'class'], ROAD.trunk, ['literal', [0, -0.15]], ['literal', [0, 0]]] },
        paint: { 'text-color': '#ffffff' } },
      { id: 'poi-major', type: 'symbol', source: 's', 'source-layer': 'poi_label', minzoom: 13.5, maxzoom: 15,
        filter: ['any', ['==', ['get', 'class'], 'food_and_drink_stores'], ['==', ['get', 'maki'], 'fuel']],
        layout: poiLayout(F, name), paint: poiPaint(P) },
      { id: 'poi-all', type: 'symbol', source: 's', 'source-layer': 'poi_label', minzoom: 15,
        filter: ['<=', ['get', 'filterrank'], 3],
        layout: poiLayout(F, name), paint: poiPaint(P) },
      { id: 'place-label', type: 'symbol', source: 's', 'source-layer': 'place_label',
        filter: ['all', ['match', ['get', 'class'], ['settlement', 'settlement_subdivision'], true, false],
          ['==', ['to-number', name, -1], -1]],
        layout: { 'text-field': name, 'text-font': F, 'text-max-width': 7,
          'text-size': ['interpolate', ['linear'], ['get', 'symbolrank'], 1, 18, 9, 15, 16, 13, 18, 12] },
        paint: { 'text-color': P.label, 'text-halo-color': P.halo, 'text-halo-width': 2 } },
      { id: 'poi-dot', type: 'circle', source: 'pois',
        paint: { 'circle-radius': 12, 'circle-color': ['get', 'c'], 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 2 } },
      { id: 'poi-text', type: 'symbol', source: 'pois',
        layout: { 'text-field': ['get', 'l'], 'text-font': F, 'text-size': 10, 'text-allow-overlap': true, 'text-ignore-placement': true },
        paint: { 'text-color': ['get', 'tc'] } }
    );
    return {
      version: 8,
      glyphs: 'mapbox://fonts/mapbox/{fontstack}/{range}.pbf',
      sources: {
        s: { type: 'vector', url: 'mapbox://mapbox.mapbox-streets-v8' },
        route: { type: 'geojson', data: routeGeo() },
        pois: { type: 'geojson', data: poiGeo() }
      },
      layers: L
    };
  }
  var POI_GROUP = {
    food: ['🍴', '#e8710a'], conv: ['🏪', '#1a73e8'], shop: ['🛍️', '#5e6ad2'], fuel: ['⛽', '#00897b'],
    parking: ['P', '#3b6fc4'], med: ['🏥', '#d93025'], edu: ['🏫', '#8d6e63'], hotel: ['🛏️', '#c2185b'],
    bank: ['🏦', '#5f6368'], gov: ['🏛️', '#5f6368'], park: ['🌳', '#188038'], shrine: ['⛩️', '#795548'],
    rail: ['🚉', '#3949ab'], other: ['•', '#757575']
  };
  function poiGroupExpr() {
    return ['match', ['get', 'maki'],
      'fuel', 'fuel', 'parking', 'parking', ['rail', 'rail-metro', 'rail-light'], 'rail', ['bank'], 'bank',
      ['match', ['get', 'class'],
        'food_and_drink', 'food', 'food_and_drink_stores', 'conv', 'store_like', 'shop', 'medical', 'med',
        'education', 'edu', 'lodging', 'hotel', 'commercial_services', 'bank', 'public_facility', 'gov',
        'park_like', 'park', 'religion', 'shrine', 'other']];
  }
  function poiLayout(F, name) {
    return { 'icon-image': ['concat', 'pi-', poiGroupExpr()], 'icon-size': 1,
      'text-field': name, 'text-font': F, 'text-size': 11, 'text-anchor': 'left', 'text-offset': [1.1, 0],
      'text-max-width': 8, 'text-optional': true, 'text-justify': 'left' };
  }
  function poiPaint(P) {
    return { 'text-color': S.night ? '#cfd6de' : '#4a4a4a', 'text-halo-color': P.halo, 'text-halo-width': 1.3 };
  }
  function poiImage(id) {
    var m = /^pi-(\w+)$/.exec(id), g = m && POI_GROUP[m[1]];
    if (!g) return null;
    var w = 22, r = 2, cv = document.createElement('canvas'); cv.width = w * r; cv.height = w * r;
    var c = cv.getContext('2d'); c.scale(r, r);
    c.beginPath(); c.arc(w / 2, w / 2, w / 2 - 1.5, 0, Math.PI * 2);
    c.fillStyle = g[0] === 'P' || g[0] === '•' ? g[1] : '#ffffff'; c.fill();
    c.lineWidth = 2; c.strokeStyle = g[0] === 'P' || g[0] === '•' ? '#ffffff' : g[1]; c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'middle';
    if (g[0] === 'P') { c.fillStyle = '#ffffff'; c.font = 'bold 13px Helvetica, Arial, sans-serif'; c.fillText('P', w / 2, w / 2 + 1); }
    else if (g[0] !== '•') { c.font = '12px "Apple Color Emoji", "Segoe UI Emoji", sans-serif'; c.fillText(g[0], w / 2, w / 2 + 1); }
    return { width: w * r, height: w * r, data: new Uint8Array(c.getImageData(0, 0, w * r, w * r).data.buffer) };
  }
  function shieldImage(id) {
    var m = /^sh-([kp])-(\d)$/.exec(id);
    if (!m) return null;
    var len = +m[2], w = len <= 1 ? 26 : len === 2 ? 30 : 37, h = 24, r = 2;
    var cv = document.createElement('canvas'); cv.width = w * r; cv.height = h * r;
    var c = cv.getContext('2d'); c.scale(r, r);
    c.beginPath();
    if (m[1] === 'k') {
      c.moveTo(5, 1.5); c.lineTo(w - 5, 1.5);
      c.quadraticCurveTo(w - 1, 1.5, w - 1.5, 6);
      c.quadraticCurveTo(w * 0.78, h - 2, w / 2, h - 1);
      c.quadraticCurveTo(w * 0.22, h - 2, 1.5, 6);
      c.quadraticCurveTo(1, 1.5, 5, 1.5);
    } else {
      c.moveTo(5, 1.5); c.lineTo(w - 5, 1.5); c.lineTo(w - 1.2, h / 2); c.lineTo(w - 5, h - 1.5);
      c.lineTo(5, h - 1.5); c.lineTo(1.2, h / 2);
    }
    c.closePath();
    c.fillStyle = '#1f55a8'; c.fill();
    c.lineWidth = 1.5; c.strokeStyle = '#ffffff'; c.stroke();
    return { width: w * r, height: h * r, data: new Uint8Array(c.getImageData(0, 0, w * r, h * r).data.buffer) };
  }
  function initGL() {
    if (!TOKEN || C.mapEngine === 'raster') return;
    if (!window.mapboxgl) { glFail('lib/mapbox-gl.js を読み込めません'); return; }
    if (mapboxgl.supported && !mapboxgl.supported()) glWarn = '（端末の判定は非対応ですが、試しに表示しています）';
    try {
      var box = document.createElement('div');
      box.id = 'gl';
      mapEl.insertBefore(box, mapEl.firstChild);
      mapboxgl.accessToken = TOKEN;
      var st = C.simStart || { lat: 33.5363, lon: 130.4787 };
      GL = new mapboxgl.Map({
        container: box, style: buildStyle(S.night), center: [st.lon, st.lat], zoom: 15,
        interactive: true, dragRotate: false, pitchWithRotate: false, touchPitch: false, boxZoom: false, keyboard: false,
        attributionControl: false, fadeDuration: 0, antialias: false,
        renderWorldCopies: false, maxTileCacheSize: 60,
        localIdeographFontFamily: "'Hiragino Sans','Hiragino Kaku Gothic ProN','Yu Gothic UI','Meiryo',sans-serif"
      });
      GL.touchZoomRotate.disableRotation();
      GL.on('move', function () { if (S.free || S.touching) placeCarOnMap(); });
      GL.on('dragstart', function (e) { if (e.originalEvent) setFree(true); });
      GL.on('zoomend', function (e) {
        if (!e.originalEvent) return;
        if (S.free) { setFree(true); return; }
        S.zManual = Math.max(-6, Math.min(4, Math.round(GL.getZoom() + 1) - S.zAuto));
        sset('zManual', S.zManual);
        render(false);
      });
      box.addEventListener('touchstart', function () { S.touching = true; });
      box.addEventListener('touchend', function (e) { if (!e.touches.length) { S.touching = false; } });
      box.addEventListener('touchcancel', function () { S.touching = false; });
      GL.on('styleimagemissing', function (e) {
        var img = shieldImage(e.id) || poiImage(e.id);
        if (img && !GL.hasImage(e.id)) GL.addImage(e.id, img, { pixelRatio: 2 });
      });
      GL.on('error', function (e) {
        if (window.console && e && e.error) console.warn('map: ' + (e.error.message || e.error));
        if (e && e.error && /40[13]/.test(String(e.error.status || e.error.message))) note('地図データを取得できません。トークンを確認してください');
      });
      layer.style.display = 'none';
    } catch (err) {
      GL = null; layer.style.display = '';
      var b = $('gl'); if (b) mapEl.removeChild(b);
      glFail(String(err && err.message || err));
    }
    if (GL && glWarn) toast('日本式の地図' + glWarn, 6000);
  }
  var glWarn = '';
  function glFail(why) {
    note('日本式の地図を使えないため、標準の地図で表示しています：' + why);
    setTimeout(function () { note(''); }, 12000);
  }
  function placeCarOnMap() {
    if (!GL || S.lat == null) return;
    var p = GL.project([S.lon, S.lat]), rot = S.hdg - GL.getBearing();
    car.style.left = p.x + 'px'; car.style.top = p.y + 'px';
    car.style.webkitTransform = 'rotate(' + rot + 'deg)'; car.style.transform = 'rotate(' + rot + 'deg)';
  }
  var freeTimer = null;
  function setFree(on) {
    S.free = on;
    $('btnHere').className = on ? 'here' : 'here hidden';
    clearTimeout(freeTimer);
    if (on) freeTimer = setTimeout(function () { setFree(false); render(false); }, 30000);
  }
  function renderGL(anim) {
    if (S.free || S.touching) { placeCarOnMap(); glSources(); return; }
    car.style.left = M.ax + 'px'; car.style.top = M.ay + 'px';
    var dur = anim ? Math.round(Math.min(1.5, Math.max(0.3, S.fixDt)) * 1000) : 0;
    GL.easeTo({
      center: [S.lon, S.lat], zoom: zoomNow() - 1, bearing: S.northUp ? 0 : S.hdg,
      offset: [0, Math.round(M.ay - M.H / 2)], duration: dur, easing: function (t) { return t; }
    });
    var carRot = S.northUp ? S.hdg : 0;
    car.style.webkitTransform = 'rotate(' + carRot + 'deg)'; car.style.transform = 'rotate(' + carRot + 'deg)';
    glSources();
  }
  function glSources() {
    if (!GL.isStyleLoaded()) return;
    if (glRouteRef !== S.route) { glRouteRef = S.route; var rs = GL.getSource('route'); if (rs) rs.setData(routeGeo()); }
    var key = (S.route ? 'r' : '') + S.ahead.map(function (a) { return a.poi.id; }).join(',');
    if (key !== glPoiKey) { glPoiKey = key; var ps = GL.getSource('pois'); if (ps) ps.setData(poiGeo()); }
  }

  function render(anim) {
    if (S.lat == null || !M.W) return;
    if (GL) { renderGL(anim); return; }
    var z = zoomNow(), style = styleNow();
    var px = wx(S.lon, z), py = wy(S.lat, z);
    if (z !== M.z || style !== M.style || Math.abs(px - M.ox) > 20000 || Math.abs(py - M.oy) > 20000) {
      clearTiles(); M.z = z; M.style = style; M.ox = Math.round(px); M.oy = Math.round(py); anim = false;
      M.marks = {}; markLayer.innerHTML = '';
    }
    var target = S.northUp ? 0 : S.hdg;
    M.angle += adiff(M.angle, target);
    var dur = anim ? Math.min(1.5, Math.max(0.3, S.fixDt)) : 0;
    setXf(layer, 'translate3d(' + M.ax + 'px,' + M.ay + 'px,0) rotate(' + (-M.angle).toFixed(2) +
      'deg) translate3d(' + (M.ox - px).toFixed(1) + 'px,' + (M.oy - py).toFixed(1) + 'px,0)', dur);
    var carRot = S.northUp ? S.hdg : 0;
    car.style.webkitTransform = 'rotate(' + carRot + 'deg)'; car.style.transform = 'rotate(' + carRot + 'deg)';

    var dx = Math.max(M.ax, M.W - M.ax), dy = Math.max(M.ay, M.H - M.ay);
    var R = Math.sqrt(dx * dx + dy * dy) + 40;
    var x0 = Math.floor((px - R) / TILE), x1 = Math.floor((px + R) / TILE);
    var y0 = Math.floor((py - R) / TILE), y1 = Math.floor((py + R) / TILE);
    var gen = ++M.gen, n = Math.pow(2, z);
    for (var tx = x0; tx <= x1; tx++) {
      for (var ty = y0; ty <= y1; ty++) {
        if (ty < 0 || ty >= n) continue;
        var key = z + '/' + tx + '/' + ty, t = M.tiles[key];
        if (!t) {
          var el;
          if (TOKEN) {
            el = document.createElement('img');
            el.onerror = (function (img) { return function () { img.style.visibility = 'hidden'; }; })(el);
            el.src = 'https://api.mapbox.com/styles/v1/' + style + '/tiles/256/' + z + '/' + ((tx % n + n) % n) + '/' + ty +
              '@2x?access_token=' + encodeURIComponent(TOKEN);
          } else {
            el = document.createElement('div'); el.className = 'gt';
          }
          el.style.left = (tx * TILE - M.ox) + 'px'; el.style.top = (ty * TILE - M.oy) + 'px';
          layer.insertBefore(el, routeSvg);
          t = M.tiles[key] = { el: el };
        }
        t.gen = gen;
      }
    }
    for (var k in M.tiles) {
      if (M.tiles.hasOwnProperty(k) && M.tiles[k].gen !== gen) { layer.removeChild(M.tiles[k].el); delete M.tiles[k]; }
    }
    drawRoute(px, py, R, z);
    drawMarks(px, py, R, z, dur);
  }

  function drawRoute(px, py, R, z) {
    var r = S.route;
    if (!r) { routeSvg.innerHTML = ''; return; }
    var left = px - R, top = py - R, size = 2 * R, m = 120;
    routeSvg.setAttribute('width', size); routeSvg.setAttribute('height', size);
    routeSvg.style.left = (left - M.ox) + 'px'; routeSvg.style.top = (top - M.oy) + 'px';
    var pts = r.coords, d = '', inside = false, lastX = null, lastY = null, seq = [];
    if (S.prog) { seq.push([S.prog.pla, S.prog.plo]); for (var j = S.prog.seg + 1; j < pts.length; j++) seq.push(pts[j]); }
    else seq = pts;
    for (var i = 0; i < seq.length; i++) {
      var x = wx(seq[i][1], z) - left, y = wy(seq[i][0], z) - top;
      var inBox = x > -m && y > -m && x < size + m && y < size + m;
      if (inBox) {
        if (!inside) { if (lastX != null) d += 'M' + lastX.toFixed(1) + ' ' + lastY.toFixed(1) + 'L'; else d += 'M'; }
        else d += 'L';
        d += x.toFixed(1) + ' ' + y.toFixed(1);
      } else if (inside) {
        d += 'L' + x.toFixed(1) + ' ' + y.toFixed(1);
      }
      inside = inBox; lastX = x; lastY = y;
    }
    var col = S.night ? '#5aa0ff' : '#2f6fd6';
    routeSvg.innerHTML = d ? ('<path d="' + d + '" fill="none" stroke="#ffffff" stroke-width="13" stroke-linecap="round" stroke-linejoin="round" stroke-opacity=".85"/>' +
      '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="8" stroke-linecap="round" stroke-linejoin="round"/>') : '';
  }

  function drawMarks(px, py, R, z, dur) {
    var list = [], i;
    for (i = 0; i < S.ahead.length; i++) list.push({ key: 'p' + S.ahead[i].poi.id, la: S.ahead[i].poi.la, lo: S.ahead[i].poi.lo, t: S.ahead[i].poi.t });
    if (S.route) list.push({ key: 'dest', la: S.route.dest.lat, lo: S.route.dest.lon, t: 'dest' });
    var seen = {};
    for (i = 0; i < list.length; i++) {
      var it = list[i], x = wx(it.lo, z), y = wy(it.la, z);
      if (Math.abs(x - px) > R + 40 || Math.abs(y - py) > R + 40) continue;
      seen[it.key] = 1;
      var mk = M.marks[it.key];
      if (!mk) {
        mk = document.createElement('div');
        mk.className = 'mk' + (it.t === 'dest' ? ' dest' : '');
        mk.innerHTML = it.t === 'dest' ? '<div><span>着</span></div>' :
          '<div class="c-' + it.t + '">' + (it.t === 'michi' ? '駅' : TYPE_LABEL[it.t]) + '</div>';
        markLayer.appendChild(mk);
        M.marks[it.key] = mk;
      }
      mk.style.left = (x - M.ox) + 'px'; mk.style.top = (y - M.oy) + 'px';
      var inner = mk.firstChild;
      var rot = 'rotate(' + M.angle.toFixed(2) + 'deg)' + (it.t === 'dest' ? ' rotate(-45deg)' : '');
      setXf(inner, rot, dur);
    }
    for (var k in M.marks) {
      if (M.marks.hasOwnProperty(k) && !seen[k]) { markLayer.removeChild(M.marks[k]); delete M.marks[k]; }
    }
  }

  /* ---------- 夜間判定（太陽高度） ---------- */
  function sunElevation(t, lat, lon) {
    var d = t / 86400000 + 2440587.5 - 2451545.0;
    var g = ((357.529 + 0.98560028 * d) % 360) * D2R;
    var q = 280.459 + 0.98564736 * d;
    var L = (q + 1.915 * Math.sin(g) + 0.020 * Math.sin(2 * g)) * D2R;
    var e = (23.439 - 0.00000036 * d) * D2R;
    var ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / D2R;
    var dec = Math.asin(Math.sin(e) * Math.sin(L));
    var gmst = (18.697374558 + 24.06570982441908 * d) % 24;
    var H = (gmst * 15 + lon - ra) * D2R;
    return Math.asin(Math.sin(lat * D2R) * Math.sin(dec) + Math.cos(lat * D2R) * Math.cos(dec) * Math.cos(H)) / D2R;
  }
  function checkNight() {
    var la = S.lat == null ? 33.5 : S.lat, lo = S.lon == null ? 130.4 : S.lon;
    var night = Q.night === '1' ? true : Q.night === '0' ? false : sunElevation(now(), la, lo) < -2;
    if (night !== S.night) {
      S.night = night;
      syncButtons();
      if (GL) { GL.setStyle(buildStyle(night)); glRouteRef = S.route; glPoiKey = ''; }
      render(false);
    }
  }

  /* ---------- 位置の更新 ---------- */
  function zoomForSpeed(kmh) { return kmh < 30 ? 16 : kmh < 60 ? 15 : kmh < 90 ? 14 : 13; }
  function onFix(lat, lon, spdMs, hdg, acc, t) {
    var prev = S.lat != null ? { lat: S.lat, lon: S.lon, t: S.t } : null;
    if (spdMs == null || spdMs < 0) {
      spdMs = (prev && t > prev.t) ? dist(prev.lat, prev.lon, lat, lon) / ((t - prev.t) / 1000) : 0;
    }
    var moving = spdMs > 1.5;
    if (moving && hdg != null && hdg >= 0) S.hdg = hdg;
    else if (moving && prev && dist(prev.lat, prev.lon, lat, lon) > 3) S.hdg = bearing(prev.lat, prev.lon, lat, lon);
    else if (!moving && S.compass != null && C.useCompass !== false) S.hdg = S.compass;
    S.fixDt = prev ? (t - prev.t) / 1000 : 1;
    S.lat = lat; S.lon = lon; S.spd = spdMs; S.acc = acc; S.t = t;

    var cand = zoomForSpeed(spdMs * 3.6);
    if (cand === S.zCand) S.zCount++; else { S.zCand = cand; S.zCount = 0; }
    if (S.zCand !== S.zAuto && S.zCount >= 4) S.zAuto = S.zCand;

    if (!prev) { checkNight(); restoreDest(); }
    progress();
    updateAhead();
    render(!!prev);
    updateBand();
    maybePlace();
    maybeMatrix();
    renderPanel(false);
  }

  function startGPS() {
    if (!navigator.geolocation) { note('この端末では位置情報が使えません'); return; }
    if (location.protocol !== 'https:' && location.hostname !== 'localhost') {
      note('位置情報は https のページでしか使えません');
    }
    navigator.geolocation.watchPosition(function (p) {
      var c = p.coords;
      if (S.gpsNote) { note(''); S.gpsNote = false; }
      onFix(c.latitude, c.longitude, c.speed, c.heading, c.accuracy, p.timestamp || now());
    }, function (err) {
      S.gpsNote = true;
      if (err.code === 1) note('位置情報の使用が許可されていません（設定 → プライバシー → 位置情報サービス → Safari）');
      else note('現在地を取得できません。空が見える場所でお待ちください');
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
    if (C.useCompass !== false) {
      window.addEventListener('deviceorientation', function (e) {
        if (e.webkitCompassHeading == null) return;
        var o = window.orientation || 0;
        S.compass = (e.webkitCompassHeading + o + 360) % 360;
      });
    }
  }

  /* ---------- シミュレーション ---------- */
  var sim = { s: 0, kmh: Number(Q.speed) || C.simSpeedKmh || 45 };
  function simTick() {
    var r = S.route;
    var t = now();
    if (!r) {
      var st = C.simStart || { lat: 33.5363, lon: 130.4787 };
      if (S.lat == null) onFix(st.lat, st.lon, 0, S.hdg, 5, t);
      else onFix(S.lat, S.lon, 0, S.hdg, 5, t);
      return;
    }
    var near = S.prog && S.prog.next ? S.prog.next.dist : 9999;
    var kmh = near < 80 ? Math.max(18, sim.kmh * 0.45) : sim.kmh;
    sim.s += kmh / 3.6;
    if (sim.s >= r.total) {
      sim.s = r.total;
    }
    var i = 0, c = r.cum;
    while (i < c.length - 2 && c[i + 1] < sim.s) i++;
    var segLen = c[i + 1] - c[i] || 1, f = Math.min(1, (sim.s - c[i]) / segLen);
    var a = r.coords[i], b = r.coords[i + 1];
    var lat = a[0] + (b[0] - a[0]) * f, lon = a[1] + (b[1] - a[1]) * f;
    onFix(lat, lon, kmh / 3.6, bearing(a[0], a[1], b[0], b[1]), 5, t);
  }

  /* ---------- ルート ---------- */
  function requestRoute(dest, why) {
    if (S.lat == null) { S.pendingDest = dest; return; }
    if (DEMO) { setRoute(demoRoute(dest), dest); return; }
    if (!TOKEN) { toast('config.js に Mapbox のトークンを入れてください'); return; }
    if (S.routing) return;
    S.routing = true;
    var bear = S.spd > 2 ? '&bearings=' + Math.round(S.hdg) + ',60;' : '';
    var url = 'https://api.mapbox.com/directions/v5/mapbox/driving-traffic/' +
      S.lon.toFixed(6) + ',' + S.lat.toFixed(6) + ';' + dest.lon.toFixed(6) + ',' + dest.lat.toFixed(6) +
      '?alternatives=false&geometries=polyline6&overview=full&steps=true&banner_instructions=true' +
      '&language=ja&annotations=distance,duration,maxspeed' + bear + '&access_token=' + encodeURIComponent(TOKEN);
    if (why === 'reroute') toast('ルートを再検索しています');
    request(url, function (err, j) {
      S.routing = false;
      if (err || !j || !j.routes || !j.routes.length) {
        toast(j && j.message ? 'ルートが見つかりません：' + j.message : 'ルートを取得できませんでした。通信を確認してください');
        return;
      }
      setRoute(parseRoute(j.routes[0]), dest);
    });
  }

  function nearestFrom(coords, la, lo, from) {
    var best = from, bd = 1e18, k = Math.cos(la * D2R);
    for (var i = from; i < coords.length; i++) {
      var dy = coords[i][0] - la, dx = (coords[i][1] - lo) * k, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }

  function parseRoute(r) {
    var coords = decode6(r.geometry), n = coords.length;
    var cum = [0], cdur = [0], maxs = [], i, l, s;
    var dists = [], durs = [];
    for (l = 0; l < r.legs.length; l++) {
      var an = r.legs[l].annotation || {};
      dists = dists.concat(an.distance || []); durs = durs.concat(an.duration || []);
      maxs = maxs.concat(an.maxspeed || []);
    }
    for (i = 0; i < n - 1; i++) {
      var dd = dists[i] != null ? dists[i] : dist(coords[i][0], coords[i][1], coords[i + 1][0], coords[i + 1][1]);
      cum.push(cum[i] + dd);
      cdur.push(cdur[i] + (durs[i] != null ? durs[i] : dd / 12));
    }
    var steps = [], from = 0;
    for (l = 0; l < r.legs.length; l++) {
      for (s = 0; s < r.legs[l].steps.length; s++) {
        var st = r.legs[l].steps[s], m = st.maneuver || {};
        var idx = nearestFrom(coords, m.location[1], m.location[0], from);
        from = idx;
        var bn = st.bannerInstructions && st.bannerInstructions[0] && st.bannerInstructions[0].primary;
        steps.push({
          banner: bn && bn.text ? bn.text : '',
          idx: idx, type: m.type, mod: m.modifier || '', ins: m.instruction || '',
          name: (st.name || '').replace(/\s*;\s*/g, '・'), dests: (st.destinations || '').replace(/\s*;\s*/g, '・'),
          la: m.location[1], lo: m.location[0], jn: ''
        });
      }
    }
    // 案内板の文字は「その区間の終わりで曲がる場所」のものなので、次の曲がり角に付け替える
    for (s = steps.length - 1; s >= 1; s--) {
      var t = steps[s - 1].banner.replace(/\s*\/\s*[\d\/\s]+$/, '').replace(/\s*;\s*/g, '・');
      if (t && !/です$/.test(t) && t !== steps[s].name && t !== steps[s].dests) steps[s].bn = t;
    }
    return { coords: coords, cum: cum, cdur: cdur, maxs: maxs, steps: steps, total: cum[n - 1], totalDur: cdur[n - 1] };
  }

  function setRoute(route, dest) {
    route.dest = dest;
    S.route = route; S.prog = null; S.off = 0;
    sim.s = 0;
    route.along = poisAlong(route);
    sset('dest', dest);
    addRecent(dest);
    progress(); updateAhead();
    S.tab = 'route'; syncTabs();
    render(false); updateBand(); renderPanel(true);
    lookupJunctions(route);
  }
  function endRoute(msg) {
    S.route = null; S.prog = null; sset('dest', null);
    if (msg) toast(msg);
    updateAhead(); render(false); updateBand(); renderPanel(true);
    if (DEMO) setTimeout(function () { sim.s = 0; S.lat = null; S.prog = null; S.pendingDest = demoDest(); }, 6000);
  }
  function restoreDest() {
    var d = S.pendingDest || (DEMO ? demoDest() : sget('dest', null));
    S.pendingDest = null;
    if (d) requestRoute(d, 'restore');
  }

  function durAt(r, seg, f) { return r.cdur[seg] + (r.cdur[seg + 1] - r.cdur[seg]) * f; }

  function progress() {
    var r = S.route;
    if (!r || S.lat == null) return;
    var lat0 = S.lat, lon0 = S.lon, k = Math.cos(lat0 * D2R) * 111320, ky = 110540;
    function seek(a, b) {
      var best = null;
      for (var i = a; i < b; i++) {
        var ax = (r.coords[i][1] - lon0) * k, ay = (r.coords[i][0] - lat0) * ky;
        var bx = (r.coords[i + 1][1] - lon0) * k, by = (r.coords[i + 1][0] - lat0) * ky;
        var vx = bx - ax, vy = by - ay, L2 = vx * vx + vy * vy;
        var f = L2 ? Math.max(0, Math.min(1, -(ax * vx + ay * vy) / L2)) : 0;
        var qx = ax + vx * f, qy = ay + vy * f, d = Math.sqrt(qx * qx + qy * qy);
        if (!best || d < best.d) best = { seg: i, f: f, d: d };
      }
      return best;
    }
    var last = S.prog ? S.prog.seg : 0, n = r.coords.length;
    var b = seek(Math.max(0, last - 3), Math.min(n - 1, last + 400));
    if (!b || b.d > 80) { var b2 = seek(0, n - 1); if (b2 && (!b || b2.d < b.d)) b = b2; }
    if (!b) return;
    var A = r.coords[b.seg], B = r.coords[b.seg + 1];
    var s = r.cum[b.seg] + (r.cum[b.seg + 1] - r.cum[b.seg]) * b.f;
    var p = {
      seg: b.seg, f: b.f, off: b.d, s: s,
      pla: A[0] + (B[0] - A[0]) * b.f, plo: A[1] + (B[1] - A[1]) * b.f,
      rem: r.total - s, remDur: r.totalDur - durAt(r, b.seg, b.f), next: null, then: null, limit: null
    };
    for (var i = 0; i < r.steps.length; i++) {
      var st = r.steps[i];
      if (st.type === 'depart' || st.idx <= b.seg) continue;
      if (!p.next) p.next = { st: st, dist: r.cum[st.idx] - s, i: i };
      else { p.then = { st: st, dist: r.cum[st.idx] - s }; break; }
    }
    var ms = r.maxs[b.seg];
    if (ms && ms.speed && !ms.unknown && !ms.none) p.limit = ms.unit === 'mph' ? Math.round(ms.speed * 1.609) : ms.speed;
    S.prog = p;

    if (p.rem < 35) { speak('目的地に到着しました'); endRoute('目的地に到着しました'); return; }
    if (b.d > 60 && !SIM) S.off++; else S.off = 0;
    if (S.off >= 4 && S.spd > 2 && now() - S.lastReroute > 15000) {
      S.lastReroute = now(); S.off = 0; requestRoute(r.dest, 'reroute');
    }
    announce(p);
  }

  /* ---------- 交差点名（OpenStreetMap の信号の名前） ---------- */
  function lookupJunctions(route) {
    if (DEMO) return;
    var parts = [], targets = [];
    for (var i = 0; i < route.steps.length && targets.length < 80; i++) {
      var st = route.steps[i];
      if (st.type === 'depart' || st.type === 'arrive') continue;
      if (st.mod === 'straight' && st.type !== 'fork') continue;
      targets.push(st);
      parts.push('node(around:45,' + st.la.toFixed(6) + ',' + st.lo.toFixed(6) + ')["highway"="traffic_signals"]["name"];');
    }
    if (!parts.length) return;
    var q = '[out:json][timeout:25];(' + parts.join('') + ');out;';
    request('https://overpass-api.de/api/interpreter', function (err, j) {
      if (err || !j || !j.elements || S.route !== route) return;
      for (var t = 0; t < targets.length; t++) {
        var st = targets[t], best = null, bd = 46;
        for (var e = 0; e < j.elements.length; e++) {
          var el = j.elements[e], d = dist(st.la, st.lo, el.lat, el.lon);
          if (d < bd && el.tags && el.tags.name) { bd = d; best = el.tags.name; }
        }
        if (best) st.jn = best;
      }
      updateBand(); renderPanel(true);
    }, 'data=' + encodeURIComponent(q));
  }

  /* ---------- 音声 ---------- */
  var spoken = {};
  function speak(text) {
    if (!S.voice || !window.speechSynthesis) return;
    try {
      var u = new SpeechSynthesisUtterance(text);
      u.lang = 'ja-JP'; u.rate = 1.05;
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }
  function distWords(m) {
    if (m < 120) return 'まもなく';
    if (m < 1000) return (Math.round(m / 100) * 100) + 'メートル先';
    var km = Math.round(m / 100) / 10;
    return (km % 1 === 0 ? km.toFixed(0) : km.toFixed(1)) + 'キロ先';
  }
  function announce(p) {
    if (!p.next) return;
    var st = p.next.st, d = p.next.dist, key = S.route.total + ':' + p.next.i;
    var fast = S.spd * 3.6 > 70;
    var levels = fast ? [2000, 1000, 400] : [700, 300, 80];
    var said = spoken[key] || 0, hit = -1;
    for (var L = 0; L < levels.length; L++) if (d <= levels[L]) hit = L;
    if (hit < 0 || hit + 1 <= said) return;
    spoken[key] = hit + 1;
    var w = whereText(st), act = actionText(st);
    var where = st.jn ? st.jn + (w.sub ? '交差点' : '') + 'を' : st.bn ? st.bn + 'を' : (st.dests ? st.dests + '方面、' : '');
    speak(st.type === 'arrive' ? distWords(d) + '、目的地です' : distWords(d) + '、' + where + act + 'です');
  }

  /* ---------- 上段の中央 ---------- */
  function updateBand() {
    var p = S.prog, html;
    var roadNow = p && S.route ? currentRoad() : '';
    $('place').innerHTML = esc(S.place || (S.lat == null ? '現在地を取得しています' : '')) + (roadNow ? '<em>' + esc(roadNow) + '</em>' : '');
    var g = $('guide');
    if (p && p.next) {
      var st = p.next.st, dd = fmtDist(p.next.dist), w = whereText(st);
      html = '<div class="g-arrow">' + arrowSVG(st.type, st.mod) + '</div>' +
        '<div class="g-dist"><span class="d-v">' + dd.v + '</span><span class="d-u">' + dd.u + '</span></div>' +
        '<div class="g-text"><div class="g-where">' + esc(w.main) + (w.sub ? '<small>' + w.sub + '</small>' : '') + '</div>' +
        '<div class="g-act">' + esc(actionText(st)) + (st.type !== 'arrive' && st.name && st.name !== w.main ? '　' + esc(st.name) : '') + '</div>';
      if (p.then) {
        var td = fmtDist(p.then.dist), tw = whereText(p.then.st);
        html += '<div class="g-then">その次 ' + arrowSVG(p.then.st.type, p.then.st.mod, '#8c978f') + esc(actionText(p.then.st)) +
          '　' + esc(tw.main) + '　' + td.v + td.u + '</div>';
      }
      html += '</div>';
      g.className = 'guide' + (p.next.dist < 120 ? ' g-near' : '');
    } else {
      var a = S.ahead[0];
      if (a) {
        var ad = fmtDist(a.dist);
        html = '<div class="g-idle">次の施設<br><span class="chip c-' + a.poi.t + '">' + TYPE_LABEL[a.poi.t] + '</span> <b>' +
          esc(a.poi.n) + '</b>　' + ad.v + ad.u + (a.dur ? '　あと' + Math.max(1, Math.round(a.dur / 60)) + '分' : '') + '</div>';
      } else {
        html = '<div class="g-idle">目的地を決めると、ここに曲がる場所を表示します</div>';
      }
      g.className = 'guide';
    }
    g.innerHTML = html;
    drawGauge(S.spd * 3.6, p ? p.limit : null);
  }
  function currentRoad() {
    var r = S.route, p = S.prog, nm = '';
    for (var i = 0; i < r.steps.length; i++) { if (r.steps[i].idx <= p.seg) nm = r.steps[i].name; else break; }
    return nm;
  }

  /* ---------- 地名（逆ジオコーディング） ---------- */
  function maybePlace() {
    if (DEMO) { S.place = '大野城市（デモ）'; return; }
    if (!TOKEN || S.lat == null) return;
    var moved = S.placePos ? dist(S.placePos[0], S.placePos[1], S.lat, S.lon) : 1e9;
    if (now() - S.placeAt < 40000 || (moved < 300 && now() - S.placeAt < 300000)) return;
    S.placeAt = now(); S.placePos = [S.lat, S.lon];
    var url = 'https://api.mapbox.com/search/geocode/v6/reverse?longitude=' + S.lon.toFixed(6) + '&latitude=' + S.lat.toFixed(6) +
      '&language=ja&limit=1&access_token=' + encodeURIComponent(TOKEN);
    request(url, function (err, j) {
      if (err || !j || !j.features || !j.features.length) return;
      var c = j.features[0].properties.context || {}, parts = [];
      if (c.place && c.place.name) parts.push(c.place.name);
      var sub = (c.locality && c.locality.name) || (c.neighborhood && c.neighborhood.name);
      if (sub && parts[0] !== sub) parts.push(sub);
      if (!parts.length && c.region) parts.push(c.region.name);
      S.place = parts.join(' ');
      updateBand();
    });
  }

  /* ---------- 施設データ ---------- */
  function normalizeOSM(elements) {
    var out = [], byKey = {};
    for (var i = 0; i < elements.length; i++) {
      var e = elements[i], tg = e.tags || {}, n = tg.name, t = null;
      if (!n) continue;
      var la = e.lat != null ? e.lat : (e.center && e.center.lat), lo = e.lon != null ? e.lon : (e.center && e.center.lon);
      if (la == null) continue;
      if (/^道の駅/.test(n)) t = 'michi';
      else if (tg.highway === 'motorway_junction') {
        if (/JCT|ジャンクション/.test(n) || !/IC|ＩＣ|インター/.test(n)) continue;
        t = 'ic';
      } else if (tg.highway === 'services' || tg.highway === 'rest_area') {
        if (/SA|ＳＡ|サービスエリア/.test(n)) t = 'sa';
        else if (/PA|ＰＡ|パーキングエリア/.test(n)) t = 'pa';
        else if (tg.highway === 'services') t = 'sa';
        else continue;
      } else continue;
      var key = t + ':' + n.replace(/\s/g, '');
      var hit = byKey[key];
      if (hit && (t === 'ic' || t === 'michi' || dist(hit.la, hit.lo, la, lo) < 1500)) {
        hit.k++; hit.la += (la - hit.la) / hit.k; hit.lo += (lo - hit.lo) / hit.k; continue;
      }
      var p = { id: t + i, t: t, n: n, la: la, lo: lo, k: 1 };
      if (!hit) byKey[key] = p;
      out.push(p);
    }
    for (i = 0; i < out.length; i++) { out[i].la = +out[i].la.toFixed(5); out[i].lo = +out[i].lo.toFixed(5); delete out[i].k; }
    return out;
  }
  var OVERPASS = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter',
    'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
  function overpass(q, cb, i) {
    i = i || 0;
    request(OVERPASS[i], function (err, j) {
      if ((err || !j || !j.elements) && i + 1 < OVERPASS.length) { overpass(q, cb, i + 1); return; }
      cb(err || (!j || !j.elements ? new Error('応答なし') : null), j);
    }, 'data=' + encodeURIComponent(q));
  }
  function loadPOI(force) {
    if (DEMO) { S.pois = demoPOI(); return; }
    if (window.NAV_POI && window.NAV_POI.length) { S.pois = window.NAV_POI; return; }
    var cache = sget('poi', null);
    if (cache && cache.list && cache.list.length) S.pois = cache.list;
    if (!force && cache && cache.list && cache.list.length && now() - cache.at < 30 * 86400000) return;
    var b = C.poiBBox || [30.9, 129.4, 34.3, 132.1], bb = '(' + b.join(',') + ')';
    var parts = [
      'nwr["name"~"^道の駅"]' + bb + ';',
      'nwr["highway"="services"]' + bb + ';nwr["highway"="rest_area"]["name"]' + bb + ';',
      'node["highway"="motorway_junction"]["name"]' + bb + ';'
    ];
    var all = [], left = parts.length, failed = [];
    S.poiState = 'loading'; renderPanel(true);
    for (var k = 0; k < parts.length; k++) (function (k) {
      setTimeout(function () {
        overpass('[out:json][timeout:60];(' + parts[k] + ');out center tags;', function (err, j) {
          if (err) failed.push(err.message); else all = all.concat(j.elements);
          if (--left) return;
          if (all.length) {
            S.pois = normalizeOSM(all);
            sset('poi', { at: failed.length ? now() - 29 * 86400000 : now(), list: S.pois });
            S.poiState = 'ok';
            if (S.route) S.route.along = poisAlong(S.route);
            updateAhead();
          } else if (!S.pois.length) {
            S.poiState = 'error:' + failed[0];
          }
          renderPanel(true);
        });
      }, k * 1500);
    })(k);
  }

  function poisAlong(r) {
    var res = [], n = r.coords.length, step = Math.max(1, Math.floor(n / 4000));
    var minLa = 90, maxLa = -90, minLo = 180, maxLo = -180, i;
    for (i = 0; i < n; i++) {
      var c = r.coords[i];
      if (c[0] < minLa) minLa = c[0]; if (c[0] > maxLa) maxLa = c[0];
      if (c[1] < minLo) minLo = c[1]; if (c[1] > maxLo) maxLo = c[1];
    }
    var pad = 0.02;
    for (var p = 0; p < S.pois.length; p++) {
      var po = S.pois[p];
      if (po.la < minLa - pad || po.la > maxLa + pad || po.lo < minLo - pad || po.lo > maxLo + pad) continue;
      var k = Math.cos(po.la * D2R), best = -1, bd = 1e18;
      for (i = 0; i < n; i += step) {
        var dy = r.coords[i][0] - po.la, dx = (r.coords[i][1] - po.lo) * k, d = dx * dx + dy * dy;
        if (d < bd) { bd = d; best = i; }
      }
      var m = Math.sqrt(bd) * 111000, lim = po.t === 'ic' ? 400 : 700;
      if (m <= lim) res.push({ poi: po, idx: best });
    }
    res.sort(function (a, b) { return a.idx - b.idx; });
    return res;
  }

  function passFilter(t) {
    var f = S.filter;
    return f === 'all' || f === t || (f === 'sapa' && (t === 'sa' || t === 'pa'));
  }

  function updateAhead() {
    var list = [], i;
    if (S.lat == null) { S.ahead = []; return; }
    if (S.route && S.prog && S.route.along) {
      var r = S.route, p = S.prog, curDur = durAt(r, p.seg, p.f);
      for (i = 0; i < r.along.length && list.length < POI_COUNT; i++) {
        var a = r.along[i];
        if (r.cum[a.idx] < p.s + 100 || !passFilter(a.poi.t)) continue;
        list.push({ poi: a.poi, dist: r.cum[a.idx] - p.s, dur: r.cdur[a.idx] - curDur, onRoute: true });
      }
    } else {
      var maxM = (C.aheadMaxKm || 80) * 1000, ang = C.aheadAngle || 50, cand = [];
      for (i = 0; i < S.pois.length; i++) {
        var po = S.pois[i];
        if (!passFilter(po.t)) continue;
        if (Math.abs(po.la - S.lat) > 0.8 || Math.abs(po.lo - S.lon) > 0.9) continue;
        var d = dist(S.lat, S.lon, po.la, po.lo);
        if (d > maxM || d < 200) continue;
        if (Math.abs(adiff(S.hdg, bearing(S.lat, S.lon, po.la, po.lo))) > ang) continue;
        cand.push({ poi: po, line: d });
      }
      cand.sort(function (a, b) { return a.line - b.line; });
      for (i = 0; i < cand.length && i < POI_COUNT; i++) {
        var mx = S.matrix[cand[i].poi.id], fresh = mx && now() - mx.t < 300000;
        list.push({
          poi: cand[i].poi,
          dist: fresh ? mx.dist : cand[i].line * 1.3,
          dur: fresh ? mx.dur : cand[i].line * 1.3 / 13.9,
          est: !fresh
        });
      }
    }
    S.ahead = list;
  }

  function maybeMatrix() {
    if (DEMO || !TOKEN || S.route || !S.ahead.length) return;
    var ids = [], i;
    for (i = 0; i < S.ahead.length; i++) ids.push(S.ahead[i].poi.id);
    var key = ids.join(','), age = now() - S.mtxAt;
    var moved = S.mtxPos ? dist(S.mtxPos[0], S.mtxPos[1], S.lat, S.lon) : 1e9;
    if (!((key !== S.mtxKey && age > 30000) || age > 120000 || (moved > 2000 && age > 20000))) return;
    S.mtxAt = now(); S.mtxKey = key; S.mtxPos = [S.lat, S.lon];
    var targets = S.ahead.slice(0, 9), coords = [S.lon.toFixed(6) + ',' + S.lat.toFixed(6)];
    for (i = 0; i < targets.length; i++) coords.push(targets[i].poi.lo.toFixed(6) + ',' + targets[i].poi.la.toFixed(6));
    var url = 'https://api.mapbox.com/directions-matrix/v1/mapbox/driving-traffic/' + coords.join(';') +
      '?sources=0&annotations=duration,distance&access_token=' + encodeURIComponent(TOKEN);
    request(url, function (err, j) {
      if (err || !j || !j.durations) return;
      var t = now();
      for (var k = 0; k < targets.length; k++) {
        var du = j.durations[0][k + 1], di = j.distances ? j.distances[0][k + 1] : null;
        if (du != null) S.matrix[targets[k].poi.id] = { dur: du, dist: di != null ? di : targets[k].dist, t: t };
      }
      updateAhead(); renderPanel(true);
    });
  }

  /* ---------- 右側の一覧 ---------- */
  function renderPanel(force) {
    if (!S.panel) return;
    var t = now();
    if (!force && (t < S.holdPanelUntil || t - S.lastPanel < 2500)) return;
    S.lastPanel = t;
    $('filters').className = S.tab === 'poi' ? 'filters' : 'filters hidden';
    var html = '', i;
    if (S.tab === 'poi') {
      if (!S.ahead.length) {
        var st = S.poiState || '';
        html = '<div class="empty">' + (S.pois.length ? 'この先 ' + (C.aheadMaxKm || 80) + 'km 以内に該当する施設はありません'
          : st.indexOf('error:') === 0 ? '施設データを読み込めませんでした（' + esc(st.slice(6)) + '）。<br>PCで tools/build_poi.py を実行して poi_data.js をアップロードすると確実です。<br><button data-act="poiretry">もう一度読み込む</button>'
          : '施設データを読み込んでいます（初回は1分ほどかかります）') + '</div>';
      }
      for (i = 0; i < S.ahead.length; i++) {
        var a = S.ahead[i], d = fmtDist(a.dist), at = new Date(t + a.dur * 1000);
        html += '<button class="prow" data-i="' + i + '"><div class="p-top"><span class="chip c-' + a.poi.t + '">' + TYPE_LABEL[a.poi.t] +
          '</span><span class="p-name">' + esc(a.poi.n) + '</span></div><div class="p-bot' + (a.est ? ' p-est' : '') + '">' +
          '<span class="p-km">' + (a.est ? '約' : '') + d.v + '<small>' + d.u + '</small></span>' +
          '<span class="p-min">' + fmtMin(a.dur) + '</span><span class="p-at">' + hm(at) + '</span></div></button>';
      }
    } else {
      var r = S.route, p = S.prog;
      if (!r) {
        html = '<div class="empty">目的地が決まっていません。<br><button data-act="search">目的地を探す</button></div>';
      } else {
        var rem = p ? p.rem : r.total, remDur = p ? p.remDur : r.totalDur, rd = fmtDist(rem);
        html = '<div class="sum"><div class="s-name"><span class="chip c-dest">目的地</span> ' + esc(r.dest.name) + '</div>' +
          '<div class="s-row"><b>' + rd.v + '</b><small>' + rd.u + '</small><span class="s-at"><b>' + hm(new Date(t + remDur * 1000)) +
          '</b><small>着</small></span><button class="s-end" data-act="end">案内を終了</button></div></div>';
        var curS = p ? p.s : 0, curDur = p ? durAt(r, p.seg, p.f) : 0, nextI = p && p.next ? p.next.i : -1, shown = 0;
        for (i = 0; i < r.steps.length && shown < 40; i++) {
          var st = r.steps[i];
          if (st.type === 'depart' || r.cum[st.idx] < curS) continue;
          var w = whereText(st), sd = fmtDist(r.cum[st.idx] - curS), sat = new Date(t + (r.cdur[st.idx] - curDur) * 1000);
          html += '<div class="rrow' + (i === nextI ? ' next' : '') + '"><div class="r-ic">' + arrowSVG(st.type, st.mod) + '</div>' +
            '<div class="r-mid"><div class="r-where">' + esc(w.main) + (w.sub && w.sub !== 'へ' ? ' ' + w.sub : '') + '</div>' +
            '<div class="r-act">' + esc(actionText(st)) + (st.name && st.name !== w.main ? '　' + esc(st.name) : '') + '</div></div>' +
            '<div class="r-right"><span class="r-km">' + sd.v + sd.u + '</span><span class="r-at">' + hm(sat) + '</span></div></div>';
          shown++;
        }
      }
    }
    $('plist').innerHTML = html;
  }
  function syncTabs() {
    var bs = document.querySelectorAll('.tabs [data-tab]');
    for (var i = 0; i < bs.length; i++) bs[i].className = bs[i].getAttribute('data-tab') === S.tab ? 'on' : '';
    var fs = document.querySelectorAll('.filters button');
    for (i = 0; i < fs.length; i++) fs[i].className = fs[i].getAttribute('data-f') === S.filter ? 'on' : '';
  }

  /* ---------- 施設をタップしたとき ---------- */
  function openSheet(poi, info) {
    var sh = $('sheet');
    sh.innerHTML = '<span class="chip c-' + poi.t + '">' + TYPE_LABEL[poi.t] + '</span><h4>' + esc(poi.n) + '</h4><p>' + esc(info) + '</p>' +
      '<button class="pri" data-act="go">ここへ案内</button><button data-act="close">閉じる</button>';
    sh.className = 'sheet';
    sh.onclick = function (e) {
      var act = e.target.getAttribute && e.target.getAttribute('data-act');
      if (act === 'go') { requestRoute({ name: poi.n, lat: poi.la, lon: poi.lo }); sh.className = 'sheet hidden'; }
      else if (act === 'close') sh.className = 'sheet hidden';
    };
  }

  /* ---------- 目的地の検索 ---------- */
  var searchTimer, searchSeq = 0;
  function openSearch() {
    $('search').className = 'overlay';
    var q = $('q'); q.value = '';
    renderQuick();
    $('sList').innerHTML = '';
    setTimeout(function () { q.focus(); }, 50);
  }
  function closeSearch() { $('q').blur(); $('search').className = 'overlay hidden'; }
  function addRecent(dest) {
    var rec = sget('recent', []), out = [dest];
    for (var i = 0; i < rec.length && out.length < 6; i++) if (rec[i].name !== dest.name) out.push(rec[i]);
    sset('recent', out);
  }
  function renderQuick() {
    var fav = C.favorites || [], rec = sget('recent', []), html = '', i;
    if (fav.length) {
      html += '<h3>よく行く場所</h3>';
      for (i = 0; i < fav.length; i++) html += '<button data-src="fav" data-i="' + i + '">' + esc(fav[i].name) + '</button>';
    }
    if (rec.length) {
      html += '<h3>最近の目的地</h3>';
      for (i = 0; i < rec.length; i++) html += '<button data-src="rec" data-i="' + i + '">' + esc(rec[i].name) + '</button>';
    }
    $('sQuick').innerHTML = html;
    $('sQuick').style.display = html ? '' : 'none';
  }
  var results = [];
  function runSearch(text) {
    text = text.replace(/^\s+|\s+$/g, '');
    var seq = ++searchSeq, local = [], i;
    results = [];
    if (!text) { $('sList').innerHTML = ''; return; }
    for (i = 0; i < S.pois.length && local.length < 5; i++) {
      if (S.pois[i].n.indexOf(text) >= 0) local.push({ name: S.pois[i].n, sub: TYPE_LABEL[S.pois[i].t], lat: S.pois[i].la, lon: S.pois[i].lo });
    }
    results = local.slice();
    showResults(false);
    if (DEMO || !TOKEN) return;
    var prox = S.lat != null ? '&proximity=' + S.lon.toFixed(4) + ',' + S.lat.toFixed(4) : '';
    var url = 'https://api.mapbox.com/search/searchbox/v1/forward?q=' + encodeURIComponent(text) +
      '&language=ja&country=jp&limit=8' + prox + '&access_token=' + encodeURIComponent(TOKEN);
    request(url, function (err, j) {
      if (seq !== searchSeq) return;
      if (err || !j || !j.features) { fallbackGeocode(text, seq, local); return; }
      results = local.concat(toResults(j.features));
      showResults(true);
    });
  }
  function fallbackGeocode(text, seq, local) {
    var prox = S.lat != null ? '&proximity=' + S.lon.toFixed(4) + ',' + S.lat.toFixed(4) : '';
    var url = 'https://api.mapbox.com/search/geocode/v6/forward?q=' + encodeURIComponent(text) +
      '&language=ja&country=jp&limit=8' + prox + '&access_token=' + encodeURIComponent(TOKEN);
    request(url, function (err, j) {
      if (seq !== searchSeq) return;
      results = local.concat(err || !j || !j.features ? [] : toResults(j.features));
      showResults(true);
    });
  }
  function toResults(fs) {
    var out = [];
    for (var i = 0; i < fs.length; i++) {
      var p = fs[i].properties || {}, g = fs[i].geometry && fs[i].geometry.coordinates;
      var co = p.coordinates || {};
      var lat = co.latitude != null ? co.latitude : g && g[1], lon = co.longitude != null ? co.longitude : g && g[0];
      if (lat == null) continue;
      out.push({ name: p.name || p.full_address || '名称なし', sub: p.full_address || p.place_formatted || '', lat: lat, lon: lon });
    }
    return out;
  }
  function showResults(final) {
    var html = '';
    for (var i = 0; i < results.length; i++) {
      var r = results[i], km = S.lat != null ? fmtDist(dist(S.lat, S.lon, r.lat, r.lon)) : null;
      html += '<button class="srow" data-src="res" data-i="' + i + '">' + (km ? '<em>' + km.v + km.u + '</em>' : '') +
        '<b>' + esc(r.name) + '</b><span>' + esc(r.sub) + '</span></button>';
    }
    if (!results.length) html = final ? '<div class="empty">見つかりませんでした。別の言葉で探してください</div>' : '<div class="empty">探しています…</div>';
    $('sList').innerHTML = html;
  }
  function pickDest(src, i) {
    var d = src === 'fav' ? (C.favorites || [])[i] : src === 'rec' ? sget('recent', [])[i] : results[i];
    if (!d) return;
    closeSearch();
    requestRoute({ name: d.name, lat: d.lat, lon: d.lon });
  }

  /* ---------- デモ ---------- */
  function off(base, eastM, northM) {
    return [base[0] + northM / 110540, base[1] + eastM / (111320 * Math.cos(base[0] * D2R))];
  }
  function demoDest() { var p = off([33.5363, 130.4787], 1400, 1900); return { name: 'サンプル目的地', lat: p[0], lon: p[1] }; }
  function demoRoute(dest) {
    var b = [33.5363, 130.4787], pts = [], i;
    for (i = 0; i <= 8; i++) pts.push(off(b, 0, i * 100));
    for (i = 1; i <= 7; i++) pts.push(off(b, i * 100, 800));
    for (i = 1; i <= 6; i++) pts.push(off(b, 700 + i * 60, 800 + i * 80));
    for (i = 1; i <= 6; i++) pts.push(off(b, 1060, 1280 + i * 100));
    for (i = 1; i <= 4; i++) pts.push(off(b, 1060 + i * 85, 1880 + i * 5));
    var n = pts.length, cum = [0], cdur = [0], maxs = [];
    for (i = 0; i < n - 1; i++) {
      var d = dist(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
      cum.push(cum[i] + d); cdur.push(cdur[i] + d / 9); maxs.push(i < 8 ? { speed: 40, unit: 'km/h' } : { speed: 50, unit: 'km/h' });
    }
    var steps = [
      { idx: 0, type: 'depart', mod: '', name: 'サンプル通り', ins: '', jn: '' },
      { idx: 8, type: 'turn', mod: 'right', name: 'サンプル県道', ins: '右折します', jn: 'サンプル一丁目' },
      { idx: 15, type: 'turn', mod: 'slight left', name: 'サンプル線', ins: 'やや左です', jn: '' },
      { idx: 21, type: 'turn', mod: 'left', name: 'サンプル国道', ins: '左折します', jn: 'サンプル駅前' },
      { idx: 27, type: 'turn', mod: 'right', name: '', ins: '右折します', jn: 'サンプル二丁目交差点' },
      { idx: n - 1, type: 'arrive', mod: '', name: '', ins: '目的地です', jn: '' }
    ];
    for (i = 0; i < steps.length; i++) { steps[i].la = pts[steps[i].idx][0]; steps[i].lo = pts[steps[i].idx][1]; }
    var dp = pts[n - 1]; dest.lat = dp[0]; dest.lon = dp[1];
    return { coords: pts, cum: cum, cdur: cdur, maxs: maxs, steps: steps, total: cum[n - 1], totalDur: cdur[n - 1] };
  }
  function demoPOI() {
    var b = [33.5363, 130.4787], spec = [
      ['michi', 'サンプル道の駅 A', 300, 5200], ['sa', 'サンプルSA（上り）', -900, 9800], ['pa', 'サンプルPA', 600, 3600],
      ['ic', 'サンプルIC', 900, 2300], ['ic', 'サンプル南IC', -1500, 14000], ['michi', 'サンプル道の駅 B', 2500, 21000],
      ['pa', 'サンプル北PA', 1200, 1700], ['sa', 'サンプルSA（下り）', 3200, 33000]
    ], out = [];
    for (var i = 0; i < spec.length; i++) {
      var p = off(b, spec[i][2], spec[i][3]);
      out.push({ id: 'd' + i, t: spec[i][0], n: spec[i][1], la: p[0], lo: p[1] });
    }
    return out;
  }

  /* ---------- 操作 ---------- */
  function syncButtons() {
    $('btnNorth').textContent = S.northUp ? '北が上' : '進行方向';
    $('btnVoice').className = S.voice ? '' : 'off';
    $('btnVoice').textContent = S.voice ? '音声 入' : '音声 切';
    $('btnPanel').textContent = S.panel ? '一覧を隠す' : '一覧';
    document.body.className = (S.night ? 'night' : '') + (S.panel ? '' : ' nopanel');
  }
  function bind() {
    $('btnHere').onclick = function () { setFree(false); render(false); };
    $('zIn').onclick = function () { if (GL && S.free) { GL.zoomIn(); setFree(true); return; } S.zManual = Math.min(3, S.zManual + 1); sset('zManual', S.zManual); render(false); };
    $('zOut').onclick = function () { if (GL && S.free) { GL.zoomOut(); setFree(true); return; } S.zManual = Math.max(-4, S.zManual - 1); sset('zManual', S.zManual); render(false); };
    $('btnNorth').onclick = function () { if (S.free) setFree(false); S.northUp = !S.northUp; sset('northUp', S.northUp); syncButtons(); render(false); };
    $('btnVoice').onclick = function () { S.voice = !S.voice; sset('voice', S.voice); syncButtons(); if (S.voice) speak('音声案内をオンにしました'); };
    $('btnPanel').onclick = function () { S.panel = !S.panel; sset('panel', S.panel); syncButtons(); mapResize(); renderPanel(true); };
    $('btnSearch').onclick = openSearch;
    $('sClose').onclick = closeSearch;
    $('q').addEventListener('input', function () {
      clearTimeout(searchTimer);
      var v = this.value;
      searchTimer = setTimeout(function () { runSearch(v); }, 450);
    });
    $('q').addEventListener('keydown', function (e) { if (e.keyCode === 13) { clearTimeout(searchTimer); runSearch(this.value); this.blur(); } });
    function pickHandler(e) {
      var el = e.target;
      while (el && el !== this && !el.getAttribute('data-src')) el = el.parentNode;
      if (el && el !== this) pickDest(el.getAttribute('data-src'), +el.getAttribute('data-i'));
    }
    $('sQuick').onclick = pickHandler;
    $('sList').onclick = pickHandler;
    document.querySelector('.tabs').onclick = function (e) {
      var tab = e.target.getAttribute && e.target.getAttribute('data-tab');
      if (tab) { S.tab = tab; syncTabs(); renderPanel(true); }
    };
    $('filters').onclick = function (e) {
      var f = e.target.getAttribute && e.target.getAttribute('data-f');
      if (f) { S.filter = f; syncTabs(); S.mtxKey = ''; updateAhead(); render(false); renderPanel(true); maybeMatrix(); }
    };
    var pl = $('plist');
    pl.addEventListener('touchstart', function () { S.holdPanelUntil = now() + 4000; });
    pl.onclick = function (e) {
      var el = e.target;
      while (el && el !== pl && !el.getAttribute('data-i') && !el.getAttribute('data-act')) el = el.parentNode;
      if (!el || el === pl) return;
      var act = el.getAttribute('data-act');
      if (act === 'search') { openSearch(); return; }
      if (act === 'poiretry') { loadPOI(true); return; }
      if (act === 'end') { endRoute('案内を終了しました'); return; }
      var a = S.ahead[+el.getAttribute('data-i')];
      if (a) {
        var d = fmtDist(a.dist);
        openSheet(a.poi, (a.est ? '約' : '') + d.v + d.u + '・あと' + Math.max(1, Math.round(a.dur / 60)) + '分');
      }
    };
    // iOS は最初のタップで音声を有効にする必要がある
    var unlocked = false;
    document.addEventListener('touchend', function () {
      if (unlocked || !window.speechSynthesis) return;
      unlocked = true;
      try { var u = new SpeechSynthesisUtterance(' '); u.volume = 0; window.speechSynthesis.speak(u); } catch (e) {}
    });
    window.addEventListener('resize', mapResize);
    window.addEventListener('orientationchange', function () { setTimeout(mapResize, 300); });
  }

  /* ---------- 起動 ---------- */
  function start() {
    bind(); syncButtons(); syncTabs();
    tickClock();
    setTimeout(function () { tickClock(); setInterval(tickClock, 1000); }, 1000 - (now() % 1000));
    setInterval(checkNight, 60000);
    setInterval(function () { renderPanel(false); }, 5000);
    initGL();
    mapResize();
    drawGauge(0, null);
    updateBand();
    loadPOI();
    if (!TOKEN && !DEMO) {
      note(window.NAV_CONFIG ? 'config.js にトークンが入っていません。mapboxToken: "pk.…" の形で入れてください'
        : 'config.js を読み込めませんでした。書き換えたときに " や , が消えていないか確認してください');
    }
    if (SIM) { simTick(); setInterval(simTick, 1000); }
    else startGPS();
  }
  start();
})();
