/* Uquna extras: logic shared by Today, Sleep, School, Money, Work, Week review and the new pages.
   Needs kit.js and agenda.js first. Everything here reads existing data; nothing new to set up.
   - bedtime coach (sleep debt), caffeine cut-off, leave-now with weather
   - test-week mode, study log (Pomodoro), XP level, week best-of
   - payday planner, week load (school + work + homework + gym + sleep), savings "what it costs" */
(function () {
  const K = window.K;
  const pad = K.pad, at = (s, hm) => { const [h, m] = String(hm).split(':').map(Number); const d = K.fromYmd(s); d.setHours(h, m, 0, 0); return d; };

  /* ---------- 😴 sleep debt and bedtime ---------- */
  K.sleepDebt = (days = 7) => {
    const goal = K.sleepCfg().goal * 60, t = K.ymd(), log = K.sleepLog.all().filter(e => e.wake && K.sleepMins(e));
    let debt = 0, nights = 0;
    for (let i = 0; i < days; i++) { const d = K.addDays(t, -i), n = log.filter(e => e.wake.slice(0, 10) === d).sort((a, b) => K.sleepMins(b) - K.sleepMins(a))[0];
      if (n) { nights++; debt += Math.max(0, goal - K.sleepMins(n)); } }
    return { mins: Math.round(debt), nights };
  };
  /* tonight's bedtime for waking up on day s: goal + a bit extra while you have sleep debt (max 45 min) */
  K.bedPlan = (s = K.addDays(K.ymd(), 1)) => {
    const b = K.bedtimeFor(s), debt = K.sleepDebt(), extra = debt.mins >= 60 ? Math.min(45, Math.round(debt.mins / 4 / 5) * 5) : 0;
    const bed = new Date(b.bed.getTime() - extra * 60000), wind = new Date(bed.getTime() - 45 * 60000);
    return { bed, wake: b.wake, first: b.first, extra, debt: debt.mins, wind,
      why: (b.first ? `first lesson ${b.first.start}` : 'no school') + `, wake ${K.hm(b.wake)}, ${K.sleepCfg().goal} h sleep` + (extra ? ` + ${extra} min for your sleep debt (${Math.round(debt.mins / 60 * 10) / 10} h this week)` : '') };
  };

  /* ---------- ☕ caffeine ---------- */
  K.cafLog = () => { const w = K.raw('wl_water', []) || []; const out = []; w.forEach(x => (x.caf || []).forEach(c => out.push({ t: +c[0], mg: +c[1] || 0, label: c[2] || '' }))); return out.sort((a, b) => a.t - b.t); };
  /* does late caffeine cost YOU sleep? nights after caffeine from 14:00 vs nights without (last 60 days) */
  K.cafSens = () => {
    const c = K.cafLog(), log = K.sleepLog.all().filter(e => e.wake && K.sleepMins(e)), t = K.ymd(), late = [], none = [];
    for (let i = 1; i <= 60; i++) { const d = K.addDays(t, -i), night = log.find(e => e.wake.slice(0, 10) === K.addDays(d, 1)); if (!night) continue;
      const mg = c.filter(x => K.ymd(new Date(x.t)) === d && new Date(x.t).getHours() >= 14).reduce((a, x) => a + x.mg, 0);
      (mg >= 60 ? late : c.some(x => K.ymd(new Date(x.t)) === d) ? [] : none).push(K.sleepMins(night)); }
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length;
    if (late.length < 3 || none.length < 3) return { known: false, lost: 0 };
    return { known: true, lost: Math.round(avg(none) - avg(late)) };
  };
  /* latest time to have a can (~160 mg) so less than 50 mg is left at bedtime (half-life ~5 h); an hour earlier if it clearly costs you sleep */
  K.cafCutoff = () => {
    const bp = K.bedPlan(), s = K.cafSens(), hrs = 5 * Math.log2(160 / 50) + (s.known && s.lost >= 20 ? 1 : 0);
    const cut = new Date(Math.round((bp.bed.getTime() - hrs * 36e5) / 9e5) * 9e5);
    const today = K.cafLog().filter(x => K.ymd(new Date(x.t)) === K.ymd()), mg = today.reduce((a, x) => a + x.mg, 0);
    const atBed = today.reduce((a, x) => a + x.mg * Math.pow(0.5, (bp.bed.getTime() - x.t) / (5 * 36e5)), 0);
    return { cut, bed: bp.bed, mg, atBed: Math.round(atBed), sens: s,
      why: s.known ? (s.lost >= 20 ? `late caffeine costs you about ${s.lost} min of sleep, so 1 hour earlier` : `late caffeine doesn't seem to cost you much sleep`) : 'based on caffeine wearing off by half every 5 hours' };
  };

  /* ---------- 🚌 leave now (bus + weather + getting ready) ---------- */
  K.wxAt = t => { const w = K.raw('hub.wx', null); if (!w || !w.h || Date.now() - w.at > 18 * 36e5) return null; let best = null; for (const x of w.h) if (!best || Math.abs(x[0] - t) < Math.abs(best[0] - t)) best = x; return best && Math.abs(best[0] - t) < 2 * 36e5 ? { temp: best[1], pp: best[2], mm: best[3] } : null; };
  K.wearTip = wx => { if (!wx) return ''; const L = []; if (wx.pp >= 50 && wx.mm >= 0.1) L.push(`${wx.pp}% rain: bring a rain jacket`); else if (wx.pp >= 30) L.push(`maybe rain (${wx.pp}%)`);
    if (wx.temp <= 3) L.push(`${Math.round(wx.temp)}°: warm coat, gloves`); else if (wx.temp <= 10) L.push(`${Math.round(wx.temp)}°: wear a jacket`); else if (wx.temp >= 25) L.push(`${Math.round(wx.temp)}°: bring water`); else L.push(`${Math.round(wx.temp)}°`);
    return L.join(' · '); };
  K.leaveNow = (s = K.ymd()) => {
    const mp = K.morningPlan(s); if (!mp || !mp.leave) return null;
    const leave = at(s, mp.leave), wake = mp.wake ? at(s, mp.wake) : null, wx = K.wxAt(leave.getTime());
    return { leave, wake, line: mp.line || '', arrive: mp.arrive, stop: mp.bus && mp.bus.stop, wx, tip: K.wearTip(wx), mins: Math.round((leave - Date.now()) / 60000) };
  };

  /* ---------- 📝 test week ---------- */
  K.testWeek = () => {
    const t = K.ymd(), end = K.addDays(t, 7), tests = K.homework.all().filter(h => !h.done && h.type === 'test' && h.due >= t && h.due <= end).sort((a, b) => a.due < b.due ? -1 : 1);
    if (tests.length < 2) return null;
    return { tests, from: t, to: tests[tests.length - 1].due, study: [...Array(7)].map((_, i) => K.studyOn(K.addDays(t, i))).flat() };
  };

  /* ---------- 🚌 how busy will the bus be ----------
     No open feed has live crowding for these buses, so this is a guess: school rush hours, school
     days vs holidays, rain and cold (bikers take the bus), then more and more your own taps
     ("seats / standing / packed") for the same bus at about the same time. */
  K.busLog = K.coll('buslog');   /* { id, date, t, line, wk, hol, rain, level, s:2 } level 0 seats · 1 standing · 2 almost full · 3 packed */
  /* rides logged before "almost full" existed (no s:2) used 2 for packed */
  const lvl = r => r.s === 2 ? r.level : r.level === 2 ? 3 : r.level;
  const toMin = s => { const [h, m] = String(s || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
  const peak = (m, c, w) => Math.max(0, 1 - Math.abs(m - c) / w);
  const hasTimetable = () => { try { return !!((K.school().lessons || []).length || ((K.get('schoolfeed', null) || {}).lessons || []).length); } catch { return false; } };
  K.busDay = s => { const dow = K.fromYmd(s).getDay(), wk = dow > 0 && dow < 6; return { wk, hol: wk && hasTimetable() && !K.lessonsOn(s).length, dow }; };
  K.busCrowd = (s, t, line) => {
    if (!t) return null;
    const { wk, hol, dow } = K.busDay(s), m = toMin(t), why = []; let x;
    if (!wk) { x = 0.25 + 0.3 * peak(m, 14 * 60, 240); why.push('weekend'); }
    else {
      let r = 1.15 * peak(m, 7 * 60 + 40, 55) + 0.8 * peak(m, 16 * 60 + 15, 80) + (dow === 3 ? 0.55 * peak(m, 13 * 60, 60) : 0) + (dow === 5 ? 0.35 * peak(m, 14 * 60 + 30, 60) : 0);
      if (hol) { r *= 0.35; why.push('school holiday'); } else if (r > 0.45) why.push('school rush');
      x = 0.35 + r;
    }
    let rain = false;
    try { const at = K.fromYmd(s); at.setHours(Math.floor(m / 60), m % 60, 0, 0); const wx = K.wxAt(at.getTime());
      if (wx && wx.pp >= 50) { x += 0.35; rain = true; why.push('rain'); } else if (wx && wx.temp <= 2) { x += 0.2; why.push('cold'); } } catch (e) {}
    x *= 1.5;                                    /* rules above are on a 0–2 scale; answers are 0–3 */
    const mine = K.busLog.all().filter(r => r.wk === wk && !!r.hol === !!hol && Math.abs(toMin(r.t) - m) <= 12 && (!line || !r.line || r.line === line));
    if (mine.length) { const n = mine.length, sum = mine.reduce((a, r) => a + lvl(r) + (rain && !r.rain ? 0.4 : !rain && r.rain ? -0.4 : 0), 0);
      x = (x * 2 + sum) / (2 + n); if (n >= 3) why.length = 0; why.push(n > 1 ? `from ${n} of your rides` : 'from 1 ride of yours'); }
    x = Math.max(0, Math.min(3, x));
    const level = x < 1.2 ? 0 : x < 2 ? 1 : x < 2.6 ? 2 : 3;
    return { level, x, n: mine.length, why, icon: ['🟢', '🟡', '🟠', '🔴'][level], label: ['probably seats free', 'busy, maybe standing', 'almost full', 'probably packed'][level],
      short: ['seats free', 'busy', 'almost full', 'packed'][level], sure: mine.length >= 4 ? 'good guess' : mine.length ? 'rough guess' : 'first guess' };
  };
  /* the bus in your morning plan + a quieter one that still gets you there on time */
  K.busGuess = (s, mp) => {
    mp = mp || K.morningPlan(s); if (!mp || !mp.leave) return null;
    const t = (mp.bus && mp.bus.stopTime) || mp.leave, line = (mp.bus && mp.bus.line) || mp.line || '', c = K.busCrowd(s, t, line); if (!c) return null;
    let tip = '';
    if (c.level >= 1 && mp.alts && mp.alts.length) {
      const better = mp.alts.map(a => ({ a, c: K.busCrowd(s, a.t, a.line || line) })).filter(o => o.c && o.c.x < c.x - 0.45 && o.c.level < c.level)
        .sort((p, q) => Math.abs(toMin(p.a.t) - toMin(t)) - Math.abs(toMin(q.a.t) - toMin(t)))[0];
      if (better) { const d = toMin(t) - toMin(better.a.t);
        tip = `The ${better.a.t} is usually quieter (${better.c.short}): leave ${Math.abs(d)} min ${d > 0 ? 'earlier' : 'later'}${d < 0 && better.a.arrive ? `, still at school ${better.a.arrive}` : ''}`; }
    }
    return Object.assign({ t, line, tip }, c);
  };
  K.busText = g => g ? `${g.icon} ${g.label}${g.why.length ? ' (' + g.why.join(', ') + ')' : ''}` : '';
  /* only when Uquna actually saw you on a bus (the ride detector): ask how full it is, during the ride
     or up to an hour after it. It never assumes you took the planned bus. */
  K.busAsk = () => {
    const s = K.ymd(), mp = K.morningPlan(s), rn = K.rideNow && K.rideNow();
    const asked = r => K.busLog.all().some(x => x.date === s && x.trip === r.trip) || K.get('busskip', '') === s + r.trip;
    const q = (r, live) => { const planned = mp && mp.bus && mp.bus.trip === r.trip;
      return { s, t: planned ? mp.bus.stopTime : K.hm(new Date(r.since)), line: planned ? mp.bus.line : (r.name ? (/^\d/.test(r.name) ? 'Bus ' : '') + r.name : ''), trip: r.trip, live }; };
    if (rn) return asked(rn) ? null : q(rn, true);
    const past = (window.UQRide ? UQRide.rides() : []).filter(r => r.trip && r.end && K.ymd(new Date(r.since)) === s && Date.now() - r.end < 60 * 60000 && (r.min || 0) >= 3).pop();
    return past && !asked(past) ? q(past, false) : null;
  };
  K.busReport = level => {
    const q = K.busAsk(); if (!q) return null; const d = K.busDay(q.s); let rain = false;
    try { const at = K.fromYmd(q.s); at.setHours(...q.t.split(':').map(Number), 0, 0); const wx = K.wxAt(at.getTime()); rain = !!(wx && wx.pp >= 50); } catch (e) {}
    const r = K.busLog.upsert({ id: q.s + '@' + q.t, date: q.s, t: q.t, line: q.line, trip: q.trip || '', wk: d.wk, hol: d.hol, rain, level: +level, s: 2 });
    const all = K.busLog.all(); if (all.length > 300) K.busLog.save(all.slice(-300));
    return r;
  };

  /* ---------- 📍 which home are you at tonight? (Middelharnis / Oude-Tonge) ----------
     In the evening (and early morning) Uquna checks where you are. Near the start of another school trip,
     it switches to that trip, plans the bus again and moves the school alarm with it. */
  const distKm = (a, b) => { const r = Math.PI / 180, dLa = (b[0] - a[0]) * r, dLo = (b[1] - a[1]) * r, x = Math.sin(dLa / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLo / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
  const ll = s => String(s || '').split(',').map(Number);
  K.originCfg = () => Object.assign({ on: true, km: 3 }, K.get('origincfg', {}) || {});
  K.originFor = p => { let best = null; for (const t of K.schoolTrips()) { const o = ll(t.a && t.a.place); if (o.length !== 2 || o.some(isNaN)) continue; const d = distKm(p, o); if (!best || d < best.d) best = { trip: t, d }; } return best && best.d <= K.originCfg().km ? best : null; };
  K.here = (maxAge = 10 * 60000) => new Promise(res => { if (!navigator.geolocation) return res(null); navigator.geolocation.getCurrentPosition(p => res([p.coords.latitude, p.coords.longitude]), () => res(null), { enableHighAccuracy: false, timeout: 15000, maximumAge: maxAge }); });
  K.autoOrigin = async (force) => {
    const c = K.originCfg(), h = new Date().getHours(); if (!c.on) return null;
    const day = h >= 16 ? K.addDays(K.ymd(), 1) : h < 10 ? K.ymd() : null; if (!day && !force) return null;
    const T = day || K.addDays(K.ymd(), 1);
    if (!force && Date.now() - (K.get('originchk', 0) || 0) < 20 * 60000) return null; K.put('originchk', Date.now());
    const p = await K.here(); if (!p) return null;
    const hit = K.originFor(p); if (!hit) return null;
    const cur = K.schoolTrip(); if (cur && cur.id === hit.trip.id) return null;
    const before = K.morningPlan(T);
    try { localStorage.setItem('traveler.selected', JSON.stringify(hit.trip.id)); } catch (e) {}
    const after = K.lessonsOn(T).length ? await K.planMorning(T, true) : null;
    const note = { at: Date.now(), day: T, place: hit.trip.a.short || hit.trip.a.name || 'here', was: cur ? (cur.a.short || cur.a.name) : '', wakeWas: before && before.wake, wake: after && after.wake, leave: after && after.leave, line: after && after.line };
    K.put('originnote', note); try { K.syncNativeSoon && K.syncNativeSoon(); } catch (e) {}
    return note;
  };
  K.originNote = () => { const n = K.get('originnote', null); return n && Date.now() - n.at < 14 * 36e5 && n.day >= K.ymd() ? n : null; };

  /* ---------- 🚌 bus detection helpers (lib/ride.js does the GPS matching) ---------- */
  /* GPS runs on Home only around your school trips: from 20 min before you leave until 30 min after you arrive, and after your last lesson */
  K.commuteNow = () => {
    const s = K.ymd(), now = Date.now(), mp = K.morningPlan(s);
    if (mp && mp.leave && now > at(s, mp.leave).getTime() - 20 * 60000 && now < at(s, mp.arrive || mp.leave).getTime() + 30 * 60000) return true;
    const ls = K.lessonsOn(s); if (ls.length) { const e = at(s, ls[ls.length - 1].end).getTime(); if (now > e - 10 * 60000 && now < e + 120 * 60000) return true; }
    return false;
  };
  /* the same windows for the Android app, so it can look for your bus while Uquna is closed (next 7 days) */
  K.rideWindows = () => {
    const out = [], now = Date.now();
    for (let i = 0; i < 7; i++) {
      const s = K.addDays(K.ymd(), i), ls = K.lessonsOn(s); if (!ls.length) continue;
      const mp = K.morningPlan(s), first = ls[0], last = ls[ls.length - 1];
      const m = mp && mp.leave ? [at(s, mp.leave).getTime() - 20 * 60000, at(s, mp.arrive || mp.leave).getTime() + 30 * 60000] : [at(s, first.start).getTime() - 110 * 60000, at(s, first.start).getTime() + 10 * 60000];
      const a = [at(s, last.end).getTime() - 10 * 60000, at(s, last.end).getTime() + 120 * 60000];
      for (const [st, e] of [m, a]) if (e > now) out.push({ s: st, e });
    }
    return out;
  };
  K.rideDest = () => { const tr = K.schoolTrip(); return tr ? { school: ll(tr.b.place), home: ll(tr.a.place) } : {}; };
  K.rideNow = () => { const r = window.UQRide && UQRide.get(); return r && Date.now() - r.lastSeen < 5 * 60000 ? r : null; };
  /* where you get off: near school in the morning, near home after 13:00 */
  K.rideInfo = () => {
    const r = K.rideNow(); if (!r) return null; const tr = K.schoolTrip(), home = new Date().getHours() >= 13, dest = tr ? ll((home ? tr.a : tr.b).place) : null;
    const off = UQRide.getOff(dest && dest.length === 2 ? dest : null);
    return { r, off, home, min: Math.round((Date.now() - r.since) / 60000), dest: tr ? (home ? tr.a.short : tr.b.short) : '' };
  };

  /* ---------- 🥤 your usual Monster time (for the "had one today?" reminder) ----------
     From the last 6 weeks: on how many weekdays (or weekend days) you had a can, and when the first one usually was.
     Only when it's a habit (at least half of those days, 6+ days known). */
  K.monsterHabit = (s = K.ymd()) => {
    const log = K.get('monster', []) || []; if (log.length < 4) return null;
    const we = d => { const g = K.fromYmd(d).getDay(); return g === 0 || g === 6; }, type = we(s), from = K.addDays(s, -42), first = {};
    for (const e of log) if (e.date >= from && e.date < s && we(e.date) === type) { const t = new Date(e.created || 0); const m = t.getHours() * 60 + t.getMinutes(); if (e.created && (first[e.date] == null || m < first[e.date])) first[e.date] = m; }
    const start = (K.get('monster', []) || []).map(e => e.date).sort()[0], span = [...Array(42)].map((_, i) => K.addDays(s, -1 - i)).filter(d => d >= start && we(d) === type).length;
    const days = Object.values(first).sort((a, b) => a - b); if (span < 6 || days.length / span < 0.5) return null;
    const med = days[Math.floor(days.length / 2)];
    return { at: med, rate: days.length / span, hm: `${pad(Math.floor(med / 60))}:${pad(med % 60)}`, weekend: type };
  };

  /* ---------- 📚 study log (Pomodoro) ---------- */
  K.studyLog = K.coll('studylog');   /* { id, date, subject, testId, min, at } */
  K.studyStreak = () => { const days = new Set(K.studyLog.all().map(x => x.date)); let n = 0, d = K.ymd(); if (!days.has(d)) d = K.addDays(d, -1); while (days.has(d)) { n++; d = K.addDays(d, -1); } return n; };
  K.studyBySubject = (from = K.addDays(K.ymd(), -6)) => { const o = {}; K.studyLog.all().filter(x => x.date >= from).forEach(x => { const k = x.subject || 'Other'; o[k] = (o[k] || 0) + (+x.min || 0); }); return o; };

  /* ---------- ⭐ XP and level: everything you do counts ---------- */
  K.xpParts = () => {
    const ses = (K.raw('wl_ses', []) || []).filter(s => s.finishedAt), W = K.get('watch', null) || {}, wd = W.days || {}, goal = K.sleepCfg().goal * 60;
    let habit = 0; for (const h of K.habits.all()) habit += Object.values(h.log || {}).filter(Boolean).length;
    const stepDays = {}; Object.keys(wd).forEach(d => { stepDays[d] = +wd[d].steps || 0; }); const sh = (K.get('steps', {}) || {}).hist || {}; Object.keys(sh).forEach(d => { stepDays[d] = Math.max(stepDays[d] || 0, +sh[d] || 0); });
    const steps = Object.values(stepDays).reduce((a, n) => a + Math.floor(n / 1000), 0);
    const sleepGood = K.sleepLog.all().filter(e => e.wake && K.sleepMins(e) >= goal - 15).length;
    const study = K.studyLog.all().reduce((a, x) => a + (+x.min || 0), 0), studyTicks = Object.keys(K.get('studydone', {}) || {}).length;
    const parts = [['🏋️ Workouts', ses.length * 50, ses.length + ' × 50'], ['📚 Homework & tests', K.homework.all().filter(x => x.done).length * 20, K.homework.all().filter(x => x.done).length + ' × 20'],
      ['📖 Study', Math.round(study / 5) + studyTicks * 10, study + ' min'], ['✅ To-dos', K.tasks.all().filter(x => x.done).length * 10, K.tasks.all().filter(x => x.done).length + ' × 10'],
      ['🔥 Habit ticks', habit * 5, habit + ' × 5'], ['👟 Steps', steps, steps + 'k steps'], ['😴 Good nights', sleepGood * 10, sleepGood + ' × 10']];
    return parts;
  };
  K.levelFor = xp => { let lv = 1, need = 100, base = 0; while (xp >= base + need) { base += need; lv++; need = 100 + (lv - 1) * 50; } return { level: lv, into: xp - base, need }; };
  K.xp = () => { const parts = K.xpParts(), xp = parts.reduce((a, p) => a + p[1], 0); return Object.assign({ xp, parts }, K.levelFor(xp)); };
  K.LEVEL_TITLES = [[1, 'Rookie'], [5, 'Regular'], [10, 'Grinder'], [15, 'Machine'], [20, 'Elite'], [30, 'Legend'], [40, 'Mythic']];
  K.levelTitle = lv => K.LEVEL_TITLES.filter(x => lv >= x[0]).pop()[1];
  /* level up → Wilds coins (100 per level) and a toast; called by Today */
  K.checkLevelUp = () => {
    const x = K.xp(), seen = +(K.raw('hub.levelSeen', 0) || 0);
    if (!seen) { localStorage.setItem('hub.levelSeen', String(x.level)); return null; }
    if (x.level <= seen) return null;
    localStorage.setItem('hub.levelSeen', String(x.level));
    try { const st = K.get('wilds', null); if (st && typeof st.coins === 'number') { st.coins += 100 * (x.level - seen); K.put('wilds', st); } } catch (e) {}
    return x;
  };

  /* ---------- 🏆 best of the week ---------- */
  K.bestOf = start => {
    const end = K.addDays(start, 6), inW = d => d >= start && d <= end, out = [];
    const ses = (K.raw('wl_ses', []) || []).filter(s => s.finishedAt && inW(K.ymd(new Date(s.finishedAt))));
    const bw = ses.filter(s => s.score).sort((a, b) => b.score - a.score)[0] || ses.sort((a, b) => (b.ex || []).length - (a.ex || []).length)[0];
    if (bw) out.push(['🏋️', 'Best workout', `${bw.dayName || 'Workout'}${bw.score ? ' · ' + bw.score + '/10' : ''}`, K.fmtDay(K.ymd(new Date(bw.finishedAt)))]);
    const nights = K.sleepLog.all().filter(e => e.wake && inW(e.wake.slice(0, 10)) && K.sleepMins(e)).sort((a, b) => K.sleepMins(b) - K.sleepMins(a));
    if (nights[0]) { const m = K.sleepMins(nights[0]); out.push(['😴', 'Best sleep', `${Math.floor(m / 60)}h${pad(m % 60)}`, K.fmtDay(nights[0].wake.slice(0, 10))]); }
    try { const plays = JSON.parse(localStorage.getItem('hub.music.plays') || '[]').filter(p => inW(K.ymd(new Date(p.t)))), c = {};
      plays.forEach(p => { const k = (p.name || p.title || '') + (p.artist ? ' · ' + p.artist : ''); if (k.trim()) c[k] = (c[k] || 0) + 1; });
      const top = Object.entries(c).sort((a, b) => b[1] - a[1])[0]; if (top) out.push(['🎵', 'Most played', top[0], top[1] + ' plays']); } catch (e) {}
    const W = K.get('watch', null) || {}, sd = Object.keys(W.days || {}).filter(inW).sort((a, b) => (W.days[b].steps || 0) - (W.days[a].steps || 0))[0];
    if (sd && W.days[sd].steps) out.push(['👟', 'Most steps', W.days[sd].steps.toLocaleString(), K.fmtDay(sd)]);
    const hw = K.homework.all().filter(x => x.done && x.doneAt && inW(K.ymd(new Date(x.doneAt)))).length, td = K.tasks.all().filter(x => x.done && x.doneAt && inW(K.ymd(new Date(x.doneAt)))).length;
    const hs = K.habits.all().filter(h => !h.archived).map(h => [h, K.habitStreak(h).n]).sort((a, b) => b[1] - a[1])[0];
    const wins = [];
    if (hs && hs[1] >= 3) wins.push([`${hs[0].emoji || '🔥'} ${hs[1]}-day ${hs[0].name} streak`, hs[1] * 3]);
    if (hw + td >= 5) wins.push([`${hw + td} things done`, hw + td]);
    const tests = K.homework.all().filter(x => x.type === 'test' && x.done && x.doneAt && inW(K.ymd(new Date(x.doneAt)))); if (tests.length) wins.push([`${tests.length} test${tests.length > 1 ? 's' : ''} done`, 20 * tests.length]);
    if (ses.length >= 3) wins.push([`${ses.length} workouts`, ses.length * 6]);
    const bwn = wins.sort((a, b) => b[1] - a[1])[0]; if (bwn) out.push(['🏆', 'Biggest win', bwn[0], '']);
    return out;
  };

  /* ---------- 💼 payday ---------- */
  K.payCfg = () => Object.assign({ day: 0, lastMonth: true }, (K.get('workcfg', {}) || {}).pay || {});
  K.payday = () => {
    const c = K.payCfg(); if (!c.day) return null;
    const now = new Date(), t = K.ymd(); let d = new Date(now.getFullYear(), now.getMonth(), Math.min(c.day, new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()));
    if (K.ymd(d) < t) d = new Date(now.getFullYear(), now.getMonth() + 1, Math.min(c.day, new Date(now.getFullYear(), now.getMonth() + 2, 0).getDate()));
    const pd = K.ymd(d), m0 = new Date(d.getFullYear(), d.getMonth() - (c.lastMonth ? 1 : 0), 1), m1 = new Date(m0.getFullYear(), m0.getMonth() + 1, 0);
    const shifts = K.shifts.all().filter(x => x.date >= K.ymd(m0) && x.date <= K.ymd(m1)), pay = shifts.reduce((a, x) => a + K.shiftPay(x), 0), hrs = shifts.reduce((a, x) => a + K.shiftHours(x), 0);
    /* subscriptions paid between payday and the payday after */
    const nextPd = new Date(d.getFullYear(), d.getMonth() + 1, Math.min(c.day, new Date(d.getFullYear(), d.getMonth() + 2, 0).getDate()));
    const subs = K.subs.all().filter(s => { for (let x = new Date(d); x < nextPd; x.setDate(x.getDate() + 1)) { if (+s.day === x.getDate() && (s.cycle !== 'yearly' || +s.month === x.getMonth() + 1)) return true; } return false; });
    const subTotal = subs.reduce((a, s) => a + K.num(s.amount), 0);
    return { date: pd, days: K.daysUntil(pd), pay: Math.round(pay * 100) / 100, hours: Math.round(hrs * 10) / 10, month: K.MONTHS[m0.getMonth()], subs, subTotal, left: Math.round((pay - subTotal) * 100) / 100, estimate: K.ymd(m1) >= t };
  };

  /* ---------- ⚖️ week load: does it all fit? ---------- */
  K.dayLoad = s => {
    const mins = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
    const les = K.lessonsOn(s), school = les.length ? Math.max(0, mins(les[les.length - 1].end || les[les.length - 1].start) - mins(les[0].start)) / 60 + 1 : 0;   /* + travel */
    const work = K.shifts.all().filter(x => x.date === s).reduce((a, x) => a + K.shiftHours(x), 0) + (K.shifts.all().some(x => x.date === s) ? 0.5 : 0);
    const study = K.studyOn(s).reduce((a, x) => a + (+x.min || 30), 0) / 60;
    const hw = K.homework.all().filter(h => !h.done && h.type !== 'test' && h.due === K.addDays(s, 1)).length * 0.5;
    let gym = 0; try { const p = K.workoutPlan(s); if (p && (p.exercises || []).length) gym = 1.25; } catch (e) {}
    const sleep = K.sleepCfg().goal, basics = 2.5;   /* eating, showering, getting ready */
    const total = school + work + study + hw + gym + sleep + basics;
    return { s, school, work, study, hw, gym, sleep, basics, total: Math.round(total * 10) / 10, free: Math.round((24 - total) * 10) / 10 };
  };
  K.weekLoad = (start = K.ymd()) => { const days = [...Array(7)].map((_, i) => K.dayLoad(K.addDays(start, i))); return { days, tight: days.filter(d => d.free < 1.5) }; };

  /* ---------- 🎯 what something costs in savings-goal terms ---------- */
  K.mainGoal = () => K.savings.all().filter(g => K.num(g.target) > K.num(g.saved)).sort((a, b) => (a.by || '9') < (b.by || '9') ? -1 : 1)[0] || null;
  K.goalCost = amount => {
    const g = K.mainGoal(); amount = Math.abs(K.num(amount)); if (!g || !amount) return '';
    const left = K.num(g.target) - K.num(g.saved), pct = amount / K.num(g.target) * 100;
    return `${pct >= 1 ? Math.round(pct) : pct.toFixed(1)}% of ${g.emoji || '🎯'} ${g.name} (${K.eur(left)} to go)`;
  };
  /* "skip 3 cans a week" → how many days sooner */
  K.goalSooner = (perWeek, g = K.mainGoal()) => {
    if (!g || !perWeek) return null; const left = K.num(g.target) - K.num(g.saved);
    const mon = K.money.all().filter(t => t.type === 'in' && t.date >= K.addDays(K.ymd(), -56)).reduce((a, t) => a + K.num(t.amount), 0) / 8;   /* in per week */
    const out = K.money.all().filter(t => t.type !== 'in' && t.date >= K.addDays(K.ymd(), -56)).reduce((a, t) => a + Math.abs(K.num(t.amount)), 0) / 8;
    const save = Math.max(1, mon - out);   /* what you keep a week (at least €1) */
    const now = left / save * 7, faster = left / (save + perWeek) * 7;
    return { g, days: Math.max(0, Math.round(now - faster)), weeksNow: Math.round(now / 7), save: Math.round(save * 100) / 100 };
  };
})();
