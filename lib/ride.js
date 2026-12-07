/* 🚌 On-the-bus detector.
   While Uquna is open, your GPS position is compared with the live vehicles (the same Transitous data the
   Travel map draws). When your dot keeps moving together with the same bus for about 2 minutes (close to
   it, on its route, faster than walking), you're on that bus. When the bus moves away from you for
   3 minutes, the ride ends. Works only while the app is open: a web app gets no location in the background.
   Saved: hub.ride (the ride now) and hub.rides (past rides). Event: window 'uq-ride'. */
(function () {
  if (window.UQRide) return;
  const API = 'https://api.transitous.org/api/v5';
  const J = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  const P = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
  const R = 6371000, rad = Math.PI / 180;
  const dist = (a, b) => { const dLa = (b[0] - a[0]) * rad, dLo = (b[1] - a[1]) * rad, x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLo / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); };
  function decode(str) {
    const out = []; let i = 0, lat = 0, lon = 0;
    while (i < str.length) {
      for (let k = 0; k < 2; k++) { let r = 0, sh = 0, b; do { b = str.charCodeAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32 && i < str.length); const v = r & 1 ? ~(r >> 1) : r >> 1; if (k === 0) lat += v; else lon += v; }
      out.push([lat / 1e5, lon / 1e5]);
    }
    return out;
  }
  function segDist(p, a, b) {   /* metres from p to the line a–b (flat earth is fine at this size) */
    const kx = Math.cos(p[0] * rad) * R * rad, ky = R * rad;
    const ax = (a[1] - p[1]) * kx, ay = (a[0] - p[0]) * ky, bx = (b[1] - p[1]) * kx, by = (b[0] - p[0]) * ky, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    const t = L ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, x = ax + t * dx, y = ay + t * dy; return Math.sqrt(x * x + y * y);
  }
  const lineDist = (p, pts) => { if (pts.length === 1) return dist(p, pts[0]); let m = Infinity; for (let i = 1; i < pts.length; i++) m = Math.min(m, segDist(p, pts[i - 1], pts[i])); return m; };
  function geo(s) {
    let pts = s.polyline ? decode(s.polyline) : [];
    if (pts.length < 2) pts = [[s.from.lat, s.from.lon], [s.to.lat, s.to.lon]];
    const cum = [0]; for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + dist(pts[i - 1], pts[i]));
    return { pts, cum };
  }
  function pointAt(g, f) {
    const len = g.cum[g.cum.length - 1], d = Math.max(0, Math.min(1, f)) * len; let i = 1;
    while (i < g.cum.length - 1 && g.cum[i] < d) i++;
    const a = g.pts[i - 1], b = g.pts[i], seg = g.cum[i] - g.cum[i - 1], k = seg ? (d - g.cum[i - 1]) / seg : 0;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  }
  /* where the vehicle is now, from its live stop times (same rule as the Travel map) */
  function posAt(v, t) {
    const s = v.segs; if (!s.length) return null;
    if (t < s[0].dep) return s[0].dep - t <= 120000 ? pointAt(s[0], 0) : null;
    for (let i = 0; i < s.length; i++) { const g = s[i]; if (t < g.dep) return pointAt(s[i - 1], 1); if (t <= g.arr) return pointAt(g, g.arr > g.dep ? (t - g.dep) / (g.arr - g.dep) : 1); }
    return t - s[s.length - 1].arr <= 180000 ? pointAt(s[s.length - 1], 1) : null;
  }
  /* how far you are from the road this vehicle drives on right now */
  const routeDist = (p, v, t) => { let m = Infinity; for (const g of v.segs) if (g.arr >= t - 240000 && g.dep <= t + 240000) m = Math.min(m, lineDist(p, g.pts)); return m; };
  const BUSLIKE = { BUS: 1, COACH: 1, TRAM: 1, SUBWAY: 1, METRO: 1, RAIL: 1, REGIONAL_RAIL: 1, HIGHSPEED_RAIL: 1, LONG_DISTANCE: 1, NIGHT_RAIL: 1, SUBURBAN: 1, FERRY: 1 };
  async function vehiclesNear(p) {
    const d = 0.02, now = Date.now(), q = new URLSearchParams({ min: `${(p[0] - d).toFixed(5)},${(p[1] - d * 1.6).toFixed(5)}`, max: `${(p[0] + d).toFixed(5)},${(p[1] + d * 1.6).toFixed(5)}`,
      zoom: '15', startTime: new Date(now - 180000).toISOString(), endTime: new Date(now + 180000).toISOString() });
    const r = await fetch(`${API}/map/trips?${q}`); if (!r.ok) throw new Error(r.status);
    const segs = await r.json(), out = new Map(); if (!Array.isArray(segs)) return out;
    for (const s of segs) {
      if (!BUSLIKE[s.mode]) continue;
      const trips = (s.trips || []).filter(t => /(^|_)nl-/.test(t.tripId)); if (!trips.length) continue;
      const g = geo(s), seg = { dep: Date.parse(s.departure), arr: Date.parse(s.arrival), pts: g.pts, cum: g.cum };
      for (const tr of trips) { let v = out.get(tr.tripId); if (!v) out.set(tr.tripId, v = { id: tr.tripId, name: tr.displayName || tr.routeShortName || '', mode: s.mode, segs: [] }); v.segs.push(seg); }
    }
    for (const v of out.values()) v.segs.sort((a, b) => a.dep - b.dep);
    return out;
  }

  let watchId = null, fixes = [], cands = new Map(), busy = false, lastCheck = 0, ride = J('hub.ride', null);
  const emit = () => { try { window.dispatchEvent(new CustomEvent('uq-ride', { detail: ride })); } catch (e) {} };
  function speedNow(f) {
    const r = fixes.filter(x => x.t > Date.now() - 90000); let v = 0;
    if (r.length >= 2) { const a = r[0], b = r[r.length - 1]; v = dist([a.lat, a.lon], [b.lat, b.lon]) / Math.max(1, (b.t - a.t) / 1000); }
    return Math.max(v, (f && f.speed) || 0);
  }
  async function loadStops() {
    const rd = ride; if (!rd) return;
    try {
      const r = await fetch(`${API}/trip?${new URLSearchParams({ tripId: rd.trip })}`); if (!r.ok) return; const d = await r.json();
      const leg = (d.legs || []).find(l => l.tripId === rd.trip) || (d.legs || []).find(l => l.mode !== 'WALK'); if (!leg || ride !== rd) return;
      rd.stops = [leg.from, ...(leg.intermediateStops || []), leg.to].map(s => ({ n: s.name, ll: [s.lat, s.lon], a: Date.parse(s.arrival || s.departure), s: Date.parse(s.scheduledArrival || s.scheduledDeparture || s.arrival || s.departure) }));
      rd.head = leg.headsign || ''; rd.stopsAt = Date.now(); P('hub.ride', rd); emit();
    } catch (e) {}
  }
  function start(c, t) {
    const f0 = fixes.find(x => x.t >= c.first - 20000) || fixes[0];
    ride = { trip: c.v.id, name: c.v.name, mode: c.v.mode, since: c.first, lastSeen: t, at: f0 ? [f0.lat, f0.lon] : null };
    cands.clear(); P('hub.ride', ride); emit(); loadStops();
  }
  function end() {
    if (!ride) return; const r = ride, log = J('hub.rides', []) || [];
    log.push({ trip: r.trip, name: r.name, mode: r.mode, since: r.since, end: r.lastSeen, min: Math.round((r.lastSeen - r.since) / 60000), at: r.at });
    P('hub.rides', log.slice(-200)); ride = null; P('hub.ride', null); emit();
  }
  if (ride && Date.now() - ride.lastSeen > 10 * 60000) end();

  /* the Android app looks for your bus while Uquna is closed (RideService): take over its ride and its log */
  const N = window.LifeHubNative;
  function fromNative() {
    if (!N || !N.rideState) return;
    try {
      const st = JSON.parse(N.rideState() || '{}'), nr = st.ride && st.ride.trip ? st.ride : null;
      if (nr && Date.now() - nr.lastSeen < 5 * 60000 && (!ride || nr.lastSeen > ride.lastSeen)) {
        ride = Object.assign({}, nr, { stops: (nr.stops || []).map(s => ({ n: s.n, ll: [s.lat, s.lon], a: s.a, s: s.a - (s.late || 0) * 60000 })) }); P('hub.ride', ride); emit();
      }
      if (st.rides && st.rides.length) {
        const log = J('hub.rides', []) || [];
        for (const r of st.rides) if (!log.some(x => x.trip === r.trip && Math.abs(x.since - r.since) < 600000)) log.push(r);
        log.sort((a, b) => a.since - b.since); P('hub.rides', log.slice(-200)); if (N.rideClear) N.rideClear();
      }
    } catch (e) {}
  }
  fromNative();

  async function check(f) {
    if (busy || f.t - lastCheck < 15000) return;
    const sp = speedNow(f);
    if (!ride && sp < 4) return;                     /* slower than ~15 km/h: walking or standing, not a bus ride starting */
    busy = true; lastCheck = f.t;
    try {
      const me = [f.lat, f.lon], t = Date.now(), tol = Math.min(150, f.acc || 30), vs = await vehiclesNear(me), near = [];
      for (const v of vs.values()) {
        const ps = posAt(v, t); if (!ps) continue;
        const d = dist(me, ps); if (d > 450) continue;               /* live positions come from stop times, so allow a few hundred metres */
        if (routeDist(me, v, t) > 40 + tol) continue;                 /* you have to be on its road */
        near.push({ v, d });
      }
      if (ride) {
        const hit = near.find(n => n.v.id === ride.trip);
        if (hit) { ride.lastSeen = t; ride.d = Math.round(hit.d); P('hub.ride', ride); emit(); if (!ride.stops || t - (ride.stopsAt || 0) > 120000) loadStops(); }
        else if (t - ride.lastSeen > 3 * 60000) end();
        return;
      }
      const ids = new Set(near.map(n => n.v.id));
      for (const [id, c] of cands) if (!ids.has(id) && ++c.miss > 1) cands.delete(id);
      for (const n of near) { const c = cands.get(n.v.id) || { v: n.v, first: t, hits: 0, miss: 0, dsum: 0 }; c.hits++; c.miss = 0; c.dsum += n.d; c.v = n.v; cands.set(n.v.id, c); }
      /* 3 checks in a row over at least 100 s with the same vehicle; if two buses drive the same road, the closest wins */
      const ok = [...cands.values()].filter(c => c.hits >= 3 && t - c.first >= 100000).sort((a, b) => a.dsum / a.hits - b.dsum / b.hits)[0];
      if (ok) start(ok, t);
    } catch (e) { } finally { busy = false; }
  }
  function onFix(pos) {
    const f = { lat: pos.coords.latitude, lon: pos.coords.longitude, acc: pos.coords.accuracy, speed: pos.coords.speed, t: Date.now() };
    fixes.push(f); fixes = fixes.filter(x => x.t > f.t - 10 * 60000); check(f);
  }
  function startWatch() { if (watchId != null || !navigator.geolocation) return; watchId = navigator.geolocation.watchPosition(onFix, () => {}, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 }); }
  function stopWatch() { if (watchId != null) { navigator.geolocation.clearWatch(watchId); watchId = null; } }
  /* GPS only while the app is open, and on Home only around your school trips (saves battery) */
  const want = () => document.visibilityState === 'visible' && (J('hub.ridecfg', {}) || {}).on !== false && (!!ride || !!window.UQRideAlways || (typeof window.UQRideWindow === 'function' ? !!window.UQRideWindow() : false));
  function tick() { fromNative(); if (ride && Date.now() - ride.lastSeen > 10 * 60000) end(); want() ? startWatch() : stopWatch(); }
  document.addEventListener('visibilitychange', tick); setInterval(tick, 60000); setTimeout(tick, 1500);

  /* the stop to get off: the one on this trip closest to where you're going */
  function getOff(dest) {
    if (!ride || !ride.stops || !ride.stops.length) return null; const now = Date.now(), left = ride.stops.filter(s => s.a >= now - 60000); if (!left.length) return null;
    const s = dest ? left.reduce((b, x) => dist(x.ll, dest) < dist(b.ll, dest) ? x : b) : left[left.length - 1];
    return { name: s.n, at: new Date(s.a), late: Math.round((s.a - s.s) / 60000), mins: Math.max(0, Math.round((s.a - now) / 60000)), far: dest ? Math.round(dist(s.ll, dest)) : 0 };
  }
  window.UQRide = { get: () => { fromNative(); return ride; }, native: () => !!(N && N.rideState), bgOk: () => { try { return !!(N && N.rideBgOk && N.rideBgOk()); } catch (e) { return false; } }, getOff, rides: () => J('hub.rides', []) || [], tick, end, watching: () => watchId != null, _fix: onFix };
})();
