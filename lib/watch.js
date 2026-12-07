/* ⌚ Garmin watch → Garmin Connect → Android Health Connect → Uquna (Android app, Android 14+).
   KW.sync() reads the last days through the native bridge and keeps a small summary in hub.watch (synced):
   { at, days: { 'YYYY-MM-DD': { steps, rhr, hrv, kcal, sleep: { bed, wake, mins, deep, light, rem, awake } } }, workouts: [...], weight }
   It also fills the Sleep log (nights you didn't log) and Steps (the higher of phone and watch). */
(function () {
  const N = () => window.LifeHubNative;
  const KW = window.KW = {};
  KW.can = () => !!(N() && N().hcAvailable && N().hcAvailable());
  KW.granted = () => !!(KW.can() && N().hcGranted());
  KW.connect = () => { if (!KW.can()) return K.toast('Needs the newest Uquna app on Android 14 or newer.'); N().hcRequest(); };
  KW.settings = () => N() && N().hcOpenSettings && N().hcOpenSettings();
  KW.data = () => K.get('watch', null);
  const GARMIN = /garmin/i;
  const ymd = t => K.ymd(new Date(t)), hmT = t => K.hm(new Date(t)), loc = t => ymd(t) + 'T' + hmT(t);
  const TYPES = { 56: 'Run', 57: 'Treadmill run', 79: 'Walk', 8: 'Bike ride', 9: 'Indoor bike', 70: 'Strength', 81: 'Weights', 25: 'Elliptical', 37: 'Hike', 74: 'Pool swim', 73: 'Swim', 83: 'Yoga', 36: 'HIIT', 68: 'Stair climber', 61: 'Rowing machine' };

  function process(raw) {
    const days = {}, D = d => days[d] || (days[d] = {});
    /* steps: per origin per day, then the highest origin (no double counting phone + watch) */
    const so = {};
    for (const [s, , n, src] of raw.steps || []) { const d = ymd(s), k = src || '?'; (so[d] = so[d] || {})[k] = ((so[d] || {})[k] || 0) + n; }
    for (const d in so) { const g = Object.entries(so[d]).find(([k]) => GARMIN.test(k)); D(d).steps = g ? g[1] : Math.max(...Object.values(so[d])); }
    const dk = {}; for (const [a, , m, src] of raw.dist || []) { const d = ymd(a); (dk[d] = dk[d] || {})[src || '?'] = (dk[d][src || '?'] || 0) + m; }
    for (const d in dk) { const g = Object.entries(dk[d]).find(([k]) => GARMIN.test(k)); D(d).km = +((g ? g[1] : Math.max(...Object.values(dk[d]))) / 1000).toFixed(1); }
    /* sleep: the longest session ending on each day */
    for (const [s, e, st] of raw.sleep || []) {
      const d = ymd(e), m = { deep: 0, light: 0, rem: 0, awake: 0 };
      for (const [a, b, t] of st || []) { const mn = (b - a) / 60000; if (t === 5) m.deep += mn; else if (t === 4 || t === 2) m.light += mn; else if (t === 6) m.rem += mn; else if (t === 1 || t === 3 || t === 7) m.awake += mn; }
      const total = (e - s) / 60000, mins = Math.round((st || []).length ? total - m.awake : total);
      if (mins < 60) continue;
      if (!D(d).sleep || D(d).sleep.mins < mins) D(d).sleep = { bed: loc(s), wake: loc(e), mins, deep: Math.round(m.deep), light: Math.round(m.light), rem: Math.round(m.rem), awake: Math.round(m.awake) };
    }
    for (const [t, b] of raw.rhr || []) D(ymd(t)).rhr = b;
    const hv = {}; for (const [t, v] of raw.hrv || []) (hv[ymd(t)] = hv[ymd(t)] || []).push(v);
    for (const d in hv) D(d).hrv = Math.round(hv[d].reduce((a, b) => a + b, 0) / hv[d].length);
    const kc = {}; for (const [s, , k, src] of raw.kcal || []) { const d = ymd(s); (kc[d] = kc[d] || {})[src] = (kc[d][src] || 0) + k; }
    for (const d in kc) D(d).kcal = Math.max(...Object.values(kc[d]));
    /* no resting HR from the watch: lowest 5-minute average of the night */
    const hr = raw.hr || [];
    for (const d in days) if (!days[d].rhr) { const lo = hr.filter(([t]) => ymd(t) === d && new Date(t).getHours() < 8).map(x => x[1]); if (lo.length > 6) days[d].rhr = Math.min(...lo); }
    /* workouts with distance, calories and heart rate from the same time window */
    const inWin = (s, e) => ([a, b]) => a >= s - 60000 && (b || a) <= e + 60000;
    const workouts = (raw.ex || []).map(([s, e, type, title, src]) => {
      const hs = hr.filter(inWin(s, e)), dist = (raw.dist || []).filter(inWin(s, e)).reduce((a, x) => a + x[2], 0), cal = (raw.kcal || []).filter(inWin(s, e)).reduce((a, x) => a + x[2], 0);
      return { id: 'wx' + s, s, e, date: ymd(s), start: hmT(s), end: hmT(e), min: Math.round((e - s) / 60000), name: title || TYPES[type] || 'Workout', type, km: dist ? +(dist / 1000).toFixed(2) : 0, kcal: cal || 0,
        hrAvg: hs.length ? Math.round(hs.reduce((a, x) => a + x[1], 0) / hs.length) : 0, hrMax: hs.length ? Math.max(...hs.map(x => x[2])) : 0, watch: GARMIN.test(src || '') };
    }).sort((a, b) => a.id < b.id ? 1 : -1);
    const w = (raw.weight || []).sort((a, b) => b[0] - a[0])[0];
    return { at: Date.now(), perms: raw.perms || [], days, workouts: workouts.slice(0, 200), weight: w ? { date: ymd(w[0]), kg: +w[1].toFixed(1) } : null };
  }

  /* readiness 0-100 from last night's sleep vs your goal, resting HR and HRV vs your 2-week average */
  KW.readiness = (d = K.ymd(), W0) => {
    const W = W0 || KW.data(); if (!W) return null; const t = W.days[d] || {}; if (!t.sleep && !t.rhr) return null;
    const past = Object.keys(W.days).filter(x => x < d).sort().slice(-14).map(x => W.days[x]);
    const avg = k => { const v = past.map(x => x[k]).filter(Boolean); return v.length >= 3 ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
    let score = 0, w = 0, why = [];
    if (t.sleep) { const g = K.sleepCfg().goal * 60, r = Math.min(1, t.sleep.mins / g); score += r * 50; w += 50; if (r < .8) why.push('short sleep'); }
    const rb = avg('rhr'); if (t.rhr && rb) { const diff = t.rhr - rb; score += Math.max(0, Math.min(1, 1 - diff / 10)) * 30; w += 30; if (diff >= 5) why.push(`resting HR +${Math.round(diff)}`); }
    const hb = avg('hrv'); if (t.hrv && hb) { const r = t.hrv / hb; score += Math.max(0, Math.min(1, (r - .7) / .4)) * 20; w += 20; if (r < .85) why.push('HRV low'); }
    if (!w) return null; const s = Math.round(score / w * 100);
    return { score: s, label: s >= 75 ? 'Ready to train hard' : s >= 55 ? 'Normal day' : 'Take it easy', why };
  };

  /* 🤒 early "you might be getting sick" check: resting HR up AND HRV down vs your own 2-week normal (often a day or two before you feel it) */
  KW.sick = (d = K.ymd(), W0) => {
    const W = W0 || KW.data(); if (!W || !W.days) return null; const t = W.days[d] || {}; if (!t.rhr && !t.hrv) return null;
    const past = Object.keys(W.days).filter(x => x < d).sort().slice(-14).map(x => W.days[x]);
    const avg = k => { const v = past.map(x => x[k]).filter(Boolean); return v.length >= 5 ? v.reduce((a, b) => a + b, 0) / v.length : 0; };
    const rb = avg('rhr'), hb = avg('hrv'), up = t.rhr && rb ? t.rhr - rb : 0, hr = t.hrv && hb ? t.hrv / hb : 1;
    const y = W.days[K.addDays(d, -1)] || {}, upY = y.rhr && rb ? y.rhr - rb : 0;
    let pts = 0; const why = [];
    if (up >= 5) { pts++; why.push(`resting HR ${t.rhr} (normally ${Math.round(rb)})`); } if (up >= 8) pts++;
    if (hr < .8) { pts++; why.push(`HRV ${t.hrv} ms (normally ${Math.round(hb)})`); }
    if (up >= 4 && upY >= 4) { pts++; if (up < 5) why.push(`resting HR up 2 days in a row`); }
    if (t.sleep && t.sleep.mins < K.sleepCfg().goal * 60 * .75 && pts) why.push('short sleep');
    if (pts < 2) return null;
    return { date: d, level: pts >= 3 ? 'high' : 'watch', why, text: pts >= 3 ? 'Your body looks like it is fighting something. Rest today: no hard training, drink water, sleep early.' : 'Your body is more stressed than normal. It could be the start of getting sick (or stress, alcohol, a late night). Take it easier today.' };
  };

  function apply(W) {
    /* Steps: K.stepsOn() reads the watch first (see agenda.js); make sure the Steps card shows up */
    const st = K.get('steps', {}) || {}; if (!st.hist) K.put('steps', { hist: {}, at: Date.now() });
    /* Sleep: add nights that aren't logged yet */
    const log = K.sleepLog.all();
    for (const d in W.days) { const s = W.days[d].sleep; if (!s) continue;
      const wk = new Date(s.wake).getTime(); if (log.some(e => e.wake && Math.abs(new Date(e.wake) - wk) < 3 * 36e5)) continue;
      const g = K.sleepCfg().goal * 60, q = s.mins >= g ? 4 : s.mins >= g - 60 ? 3 : 2;
      K.sleepLog.upsert({ id: 'w' + d, bed: s.bed, wake: s.wake, q: s.deep + s.rem > s.mins * .4 ? Math.min(5, q + 1) : q, note: `⌚ watch · deep ${s.deep} min, REM ${s.rem} min`, src: 'watch' }); }
  }

  /* keep history: new days/workouts replace old ones, older ones stay (for streaks, rewards, trends) */
  function merge(W, old) {
    if (!old) return W;
    const days = Object.assign({}, old.days || {}, W.days), keep = Object.keys(days).sort().slice(-400), d2 = {}; keep.forEach(k => { d2[k] = days[k]; });
    const ids = new Set(W.workouts.map(w => w.id)), wo = W.workouts.concat((old.workouts || []).filter(w => !ids.has(w.id))).sort((a, b) => a.id < b.id ? 1 : -1).slice(0, 200);
    return Object.assign({}, W, { days: d2, workouts: wo });
  }
  /* heart rate for one day as [[time ms, avg, max], ...]: this phone's 7-day copy first, else the synced 2-day copy */
  KW.hrDay = (d = K.ymd()) => {
    let a = []; try { a = JSON.parse(localStorage.getItem('hub.watchhr') || '[]').filter(x => ymd(x[0]) === d); } catch (e) {}
    if (a.length) return a;
    const W = KW.data(), c = W && W.hr && W.hr[d]; if (!c) return [];
    const base = K.fromYmd(d).getTime(); return c.map(([m, v, x]) => [base + m * 60000, v, x]);
  };
  KW.hrNow = () => { const a = KW.hrDay(); return a.length ? a[a.length - 1] : null; };
  let running = null;
  KW.sync = (days = 14) => {
    if (!KW.granted()) return Promise.resolve(null);
    if (running) return running;
    running = new Promise(res => {
      N().hcSync(days); const t0 = Date.now();
      const poll = setInterval(() => { let r = ''; try { r = N().hcResult(); } catch {}
        if (r || Date.now() - t0 > 40000) { clearInterval(poll); running = null;
          if (!r) return res(null);
          try { const raw = JSON.parse(r), W = merge(process(raw), KW.data());
            const r0 = KW.readiness.call(null, K.ymd(), W); W.ready = r0 ? Object.assign({ date: K.ymd() }, r0) : null; W.sick = KW.sick(K.ymd(), W);
            /* compact heart rate for the last 2 days (synced, so the Garmin page's Heart tab works on your other devices too): { day: [[minuteOfDay, avg, max], ...] } */
            const hc = {}; (raw.hr || []).filter(x => x[0] > Date.now() - 2 * 864e5).forEach(([t, a, m]) => { const dt = new Date(t); (hc[ymd(t)] = hc[ymd(t)] || []).push([dt.getHours() * 60 + dt.getMinutes(), a, m]); });
            W.hr = hc;
            K.put('watch', W); apply(W);
            /* heart rate (5-min buckets, last 7 days) stays on this phone for Workout's per-session heart rate */
            try { localStorage.setItem('hub.watchhr', JSON.stringify((raw.hr || []).filter(x => x[0] > Date.now() - 7 * 864e5))); } catch (e) {}
            res(W); } catch (e) { res(null); } } }, 400);
    });
    return running;
  };
  /* sync now and then while the app is open (Garmin Connect writes every few minutes) */
  KW.auto = (cb) => { const go = () => { const W = KW.data(); if (KW.granted() && (!W || Date.now() - W.at > 2 * 60000)) KW.sync().then(x => x && cb && cb(x)); };
    go(); setInterval(() => { if (document.visibilityState === 'visible') go(); }, 2 * 60000); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(go, 800); }); };
})();
