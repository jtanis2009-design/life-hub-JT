/* Uquna: everything that happens on a day, from every app, plus the reminder engine.
   Used by Calendar, the Today screen and each app. Needs kit.js first. */
(function () {
  const K = window.K;

  /* ---------- data from each app ---------- */
  K.tasks = K.coll('tasks');
  K.homework = K.coll('homework');
  K.grades = K.coll('grades');
  K.events = K.coll('events');
  K.habits = K.coll('habits');
  K.countdowns = K.coll('countdowns');
  K.sleepLog = K.coll('sleep');
  K.notes = K.coll('notes');
  K.money = K.coll('money');
  K.savings = K.coll('savings');
  K.subs = K.coll('subscriptions');
  K.shop = K.coll('shopping');
  K.wish = K.coll('wishlist');
  K.anime = K.coll('anime');
  K.animeAirsToday = a => a.airing && a.airDay != null && +a.airDay === new Date().getDay() && a.status === 'watching';
  K.shaveCfg = () => Object.assign({ areas: ['Face'], every: { Face: 3 }, bladeLife: 6, bladeSince: '', bladesLeft: '', remindAt: '' }, K.get('shavecfg', {}) || {});
  K.shaveDue = () => { const c = K.shaveCfg(), log = K.coll('shave').all().sort((a, b) => a.date < b.date ? 1 : -1);
    return c.areas.filter(a => { const l = log.find(e => (e.areas || []).includes(a)); return l && -K.daysUntil(l.date) >= +(c.every[a] || 3); }); };
  K.alarms = K.coll('alarms');
  /* ---------- 💼 work: shifts and pay ---------- */
  K.shifts = K.coll('shifts');
  K.workCfg = () => { const c = Object.assign({ birth: '', auto: true, own: 0, job: '' }, K.get('workcfg', {}) || {}); c.rate = c.auto || !c.own ? K.minWage(K.workAge()) : +c.own; return c; };
  K.workAge = (on) => { const b = (K.get('workcfg', {}) || {}).birth; if (!b) return 17; const d = K.fromYmd(on || K.ymd()), bd = K.fromYmd(b); let a = d.getFullYear() - bd.getFullYear(); if (d.getMonth() < bd.getMonth() || (d.getMonth() === bd.getMonth() && d.getDate() < bd.getDate())) a--; return a; };
  /* legal minimum per hour: adult rate × youth percentage (Rijksoverheid); update every January and July */
  const WAGE = [['2026-01-01', 14.71, { 15: .30, 16: .345, 17: .395, 18: .475, 19: .55, 20: .80 }], ['2026-07-01', 14.99, { 15: .30, 16: .345, 17: .395, 18: .475, 19: .55, 20: .80 }]];
  K.minWage = (age, on) => { const d = on || K.ymd(), row = WAGE.filter(w => w[0] <= d).pop() || WAGE[0], pct = age >= 21 ? 1 : (row[2][Math.max(15, age)] || row[2][15]); return Math.round(row[1] * pct * 100) / 100; };
  K.shiftHours = s => { const [a, b] = [s.start, s.end].map(t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; }); let m = b - a; if (m < 0) m += 1440; return Math.max(0, m - (+s.brk || 0)) / 60; };
  K.shiftPay = s => { const c = K.get('workcfg', {}) || {}, rate = c.auto === false && c.own ? +c.own : K.minWage(K.workAge(s.date), s.date); return Math.round(K.shiftHours(s) * rate * 100) / 100; };
  /* the alarm's time on a day ("HH:MM") or null when it doesn't ring that day */
  K.alarmTime = (a, s) => {
    /* a change for one day only (Uquna or the Alarms app): "HH:MM", or "off" to skip that day */
    const ov = a.dayTimes && a.dayTimes[s]; if (ov) return ov === 'off' ? null : ov;
    const t = alarmBase(a, s); if (!t || !a.shift) return t;
    const [h, m] = t.split(':').map(Number), x = ((h * 60 + m + +a.shift) % 1440 + 1440) % 1440;   /* a lasting shift: always N minutes later/earlier */
    return K.pad(Math.floor(x / 60)) + ':' + K.pad(x % 60);
  };
  const alarmBase = (a, s) => {
    if (a.smart) {
      const first = K.lessonsOn(s)[0];
      if (!first) return a.time || null;
      const mp = K.morningPlan(s); if (mp && mp.wake) return mp.wake;     /* from the real bus times */
      const [h, m] = first.start.split(':').map(Number), t = h * 60 + m - (+K.sleepCfg().wakeBefore || 75);
      return t > 0 ? K.pad(Math.floor(t / 60)) + ':' + K.pad(t % 60) : null;
    }
    if (a.days && a.days.length) return a.days.includes(K.fromYmd(s).getDay()) ? a.time : null;
    return a.once === s ? a.time : null;
  };
  K.alarmNextOnce = t => (t > K.hm(new Date()) ? K.ymd() : K.addDays(K.ymd(), 1));
  K.nextAlarm = (from = Date.now()) => {
    let best = null;
    for (const a of K.alarms.all()) if (a.on) for (let i = 0; i < 8; i++) {
      const s = K.addDays(K.ymd(), i), t = K.alarmTime(a, s); if (!t) continue;
      const [h, m] = t.split(':').map(Number), d = K.fromYmd(s); d.setHours(h, m, 0, 0);
      if (d.getTime() > from && (!best || d.getTime() < best.at)) best = { a, at: d.getTime(), key: a.id + ':' + s };
      if (d.getTime() > from) break;
    }
    return best;
  };
  K.sleepCfg = () => Object.assign({ goal: 8.5, wakeBefore: 75, remind: false }, K.get('sleepcfg', {}) || {});
  /* minutes asleep for one log entry (bed and wake are full ISO-like local times "YYYY-MM-DDTHH:MM") */
  K.sleepMins = e => { const m = Math.round((new Date(e.wake) - new Date(e.bed)) / 60000); return isFinite(m) && m > 0 ? m : 0; };
  K.lastSleep = () => K.sleepLog.all().filter(e => e.bed && e.wake && K.sleepMins(e)).sort((a, b) => a.wake < b.wake ? 1 : -1)[0];
  /* tomorrow's (or a day's) suggested bedtime from the first lesson, the sleep goal and getting-ready time */
  K.bedtimeFor = s => {
    const c = K.sleepCfg(), first = K.lessonsOn(s)[0];
    const mp = first && K.morningPlan(s);
    const wakeHm = mp && mp.wake ? mp.wake : first ? first.start : (c.wakeDefault || '08:00');
    const [h, m] = wakeHm.split(':').map(Number);
    const wake = K.fromYmd(s); wake.setHours(h, m - (first && !(mp && mp.wake) ? +c.wakeBefore : 0), 0, 0);
    const bed = new Date(wake.getTime() - c.goal * 36e5);
    return { wake, bed, first };
  };
  /* ---------- school mornings from real bus times ----------
     first lesson − “be there early” → the latest connection that still gets you there (Traveler’s trip,
     home → school) → leave time − “getting ready” = wake time. Cached per day in hub.mornings. */
  /* ready = minutes from the alarm until you're on the bus (at least an hour);
     earlier = how many buses before the last one that still makes it ('auto' = 2–4, aiming for `spare` minutes of margin) */
  K.morningCfg = () => {
    const c = Object.assign({ ready: 60, early: 10, bus: true, earlier: 'auto', spare: 20 }, K.get('morning', {}) || {});
    if (!c.v2) { c.ready = Math.max(60, +c.ready || 0); c.v2 = 1; try { K.put('morning', c); } catch {} }
    return c;
  };
  const TRIPS = [{ id: 'mh-glr', a: { short: 'Middelharnis', place: '51.7554,4.160899' }, b: { short: 'Grafisch Lyceum', place: '51.9275955,4.478099' } },
    { id: 'ot-glr', a: { short: 'Oude-Tonge', place: '51.695873,4.2125177' }, b: { short: 'Grafisch Lyceum', place: '51.9275955,4.478099' } }];
  K.schoolTrips = () => K.raw('traveler.trips', null) || TRIPS;
  K.schoolTrip = () => { const ts = K.raw('traveler.trips', null) || TRIPS, sel = K.raw('traveler.selected', 'mh-glr'); return ts.find(t => t.id === sel) || ts[0] || null; };
  K.morningPlan = s => { const m = (K.get('mornings', {}) || {})[s]; const first = K.lessonsOn(s)[0]; return m && first && m.first === first.start ? m : null; };
  const MODE = { BUS: 'Bus', TRAM: 'Tram', SUBWAY: 'Metro', METRO: 'Metro', RAIL: 'Train', REGIONAL_RAIL: 'Train', COACH: 'Bus', FERRY: 'Ferry' };
  K.planMorning = async (s, force) => {
    const first = K.lessonsOn(s)[0], c = K.morningCfg(); if (!first || c.bus === false) return null;
    const all0 = K.get('mornings', {}) || {}, old = all0[s];
    const fresh = old && old.first === first.start && Date.now() - (old.at || 0) < (K.daysUntil(s) <= 0 ? 15 * 60e3 : 6 * 36e5);
    if (fresh && !force) return old;
    const trip = K.schoolTrip(); if (!trip) return null;
    const [h, m] = first.start.split(':').map(Number), target = K.fromYmd(s); target.setHours(h, m - (+c.early || 0), 0, 0);
    try {
      const ride = it => it.legs.find(l => !['WALK', 'BIKE', 'CAR'].includes(l.mode));
      const board = it => Date.parse((ride(it) || it).startTime);
      const get = async cursor => { const q = new URLSearchParams(Object.assign({ fromPlace: trip.a.place, toPlace: trip.b.place, time: target.toISOString(), arriveBy: 'true', numItineraries: '12', searchWindow: '10800' }, cursor ? { pageCursor: cursor } : {}));
        const r = await fetch('https://api.transitous.org/api/v5/plan?' + q); if (!r.ok) throw new Error(r.status); return r.json(); };
      let data = await get(), all = data.itineraries || [];
      const ok = its => its.filter(it => Date.parse(it.endTime) <= target.getTime() + 60000 && !it.legs.some(l => l.cancelled || (l.from && l.from.cancelled)));
      /* one option per first bus (the same bus can show up with different walks): keep the latest you can leave home for it */
      const options = its => { const m = new Map(); for (const it of ok(its)) { const r0 = ride(it), k = r0 ? (r0.tripId || r0.scheduledStartTime) : it.startTime, o = m.get(k); if (!o || Date.parse(it.startTime) > Date.parse(o.startTime)) m.set(k, it); } return [...m.values()].sort((x, y) => board(y) - board(x)); };
      let opts = options(all);
      if (opts.length < 5 && data.previousPageCursor) { try { all = all.concat((await get(data.previousPageCursor)).itineraries || []); opts = options(all); } catch {} }
      if (!opts.length) return old || null;
      /* the last bus that still gets you there, then 2–4 buses earlier, whichever gives enough margin */
      const last = opts[0], spare = (+c.spare || 20) * 60000;
      let k = c.earlier === 'auto' || !c.earlier ? [2, 3, 4].find(i => opts[i] && board(last) - board(opts[i]) >= spare) : +c.earlier;
      if (k == null) k = 4; k = Math.max(0, Math.min(k, opts.length - 1));
      const it = opts[k], r0 = ride(it);
      const leave = new Date(it.startTime), boardAt = new Date(board(it));
      let wake = new Date(boardAt.getTime() - Math.max(60, +c.ready || 60) * 60000);
      /* close to the alarm, it may move earlier (a cancelled bus) but never later */
      if (old && old.first === first.start && old.wake) { const ow = K.fromYmd(s); const [wh, wm] = old.wake.split(':').map(Number); ow.setHours(wh, wm, 0, 0); if (Date.now() > ow.getTime() - 3 * 36e5 && wake > ow) wake = ow; }
      const plan = { first: first.start, subject: first.subject, leave: K.hm(leave), arrive: K.hm(new Date(it.endTime)), wake: K.hm(wake),
        line: r0 ? `${MODE[r0.mode] || 'Ride'} ${r0.routeShortName || r0.displayName || ''}`.trim() : '', from: trip.a.short || trip.a.name, at: Date.now(),
        alts: [k + 2, k + 1, k - 1].filter(i => i >= 0 && i < opts.length).map(i => { const o = opts[i], r1 = ride(o); return { t: K.hm(new Date(board(o))), leave: K.hm(new Date(o.startTime)), arrive: K.hm(new Date(o.endTime)), line: r1 ? `${MODE[r1.mode] || 'Bus'} ${r1.routeShortName || ''}`.trim() : '' }; }),
        earlier: k, lastBus: K.hm(new Date(board(last))), spare: Math.round((board(last) - board(it)) / 60000),
        bus: r0 && r0.tripId ? { trip: r0.tripId, line: `${MODE[r0.mode] || 'Bus'} ${r0.routeShortName || ''}`.trim(), sched: r0.scheduledStartTime, time: r0.startTime, stopTime: K.hm(boardAt), stop: (r0.from || {}).name || '',
          headsign: r0.headsign || '', fromPlace: trip.a.place, toPlace: trip.b.place, qtime: it.startTime, spare: Math.round((board(last) - board(it)) / 60000) } : null };
      for (const d in all0) if (d < K.addDays(K.ymd(), -2)) delete all0[d];
      all0[s] = plan; K.put('mornings', all0);
      return plan;
    } catch { return old || null; }
  };
  /* ⏰ once you have a timetable, Uquna adds the school alarm by itself (once; delete it and it stays gone) */
  K.ensureSchoolAlarm = () => {
    if (K.get('autoalarm', 0) || K.alarms.all().some(a => a.smart)) return null;
    const has = K.school().lessons.length || ((K.get('schoolfeed', null) || {}).lessons || []).length; if (!has) return null;
    const tones = (K.get('alarmtones', []) || []).filter(t => t.status !== 'blocked' && t.status !== 'gone');
    const a = { id: 'school-auto', smart: true, label: 'School', time: '', days: [], on: true, snooze: 9, fade: 10, vol: 100, beepsAfter: 1,
      sound: tones.length > 1 ? 'shuffle' : tones.length ? tones[0].id : 'beep' };
    K.alarms.upsert(a); K.put('autoalarm', Date.now());
    return a;
  };
  if (typeof document !== 'undefined') setTimeout(() => {   /* after cloud sync had a moment to bring alarms from your other devices */
    try { const a = K.ensureSchoolAlarm(); if (!a) return; K.planMorning(K.nextSchoolDay() || K.ymd()).catch(() => {});
      K.toast('⏰ School alarm added: it rings at least an hour before your bus on every school day. Change it in Alarms.'); } catch {}
  }, 8000);
  /* the next school day with lessons (today if school hasn't started yet) */
  K.nextSchoolDay = () => { for (let i = 0; i < 10; i++) { const d = K.addDays(K.ymd(), i), f = K.lessonsOn(d)[0]; if (f && (i > 0 || f.start > K.hm(new Date()))) return d; } return null; };

  /* ---------- morning brief: one notification that sums up the day ---------- */
  K.briefCfg = () => Object.assign({ on: true, time: 'wake', days: 'all' }, K.get('brief', {}) || {});   /* 'wake' = 10 min after your first alarm (07:30 without one) */
  K.briefTime = s => { const c = K.briefCfg(); if (c.time !== 'wake') return c.time; const ts = K.alarms.all().filter(a => a.on).map(a => K.alarmTime(a, s)).filter(Boolean).sort(); if (!ts.length) return '07:30'; const [h, m] = ts[0].split(':').map(Number), t = h * 60 + m + 10; return K.pad(Math.floor(t / 60) % 24) + ':' + K.pad(t % 60); };
  K.briefFor = s => {
    const L = [], ls = K.lessonsOn(s), hol = K.isHoliday(s), mp = K.morningPlan(s), w = K.workoutData();
    if (hol) L.push(`🌴 ${hol.name || 'Holiday'}`);
    else if (ls.length) L.push(`🏫 ${K.plural(ls.length, 'lesson')}, first ${ls[0].subject} ${ls[0].start}, done ${ls[ls.length - 1].end}`);
    if (mp) L.push(`🚌 Leave ${mp.leave}${mp.line ? ' · ' + mp.line : ''} (at school ${mp.arrive})`);
    const tests = K.homework.all().filter(h => !h.done && h.type === 'test' && h.due === s);
    if (tests.length) L.push(`📝 Test${tests.length > 1 ? 's' : ''}: ${tests.map(h => h.subject || h.title).join(', ')}`);
    const hw = K.homework.all().filter(h => !h.done && h.type !== 'test' && h.due === s);
    if (hw.length) L.push(`📚 Due today: ${hw.map(h => (h.subject ? h.subject + ' ' : '') + h.title).slice(0, 3).join(', ')}`);
    const t2 = K.homework.all().filter(h => !h.done && h.type === 'test' && h.due === K.addDays(s, 1));
    if (t2.length) L.push(`⚠️ Test tomorrow: ${t2.map(h => h.subject || h.title).join(', ')}`);
    const ev = K.events.all().filter(e => K.occursOn(e.date, e.repeat, s));
    for (const e of ev.slice(0, 2)) L.push(`${e.birthday ? '🎂' : '📅'} ${e.title}${e.start ? ' ' + e.start : ''}`);
    const todo = K.tasks.all().filter(t => !t.done && t.due && t.due <= s), late = todo.filter(t => t.due < s).length;
    if (todo.length) L.push(`✅ ${K.plural(todo.length, 'to-do')}${late ? ` (${late} overdue)` : ''}: ${todo.slice(0, 2).map(t => t.title).join(', ')}${todo.length > 2 ? '…' : ''}`);
    for (const x of K.shifts.all().filter(x => x.date === s)) L.push(`💼 Work ${x.start}–${x.end} (${K.eur(K.shiftPay(x))})`);
    const st = K.studyOn(s).filter(x => !x.done); if (st.length) L.push(`📖 Study: ${st.map(x => `${x.test.subject || x.test.title} ${x.min} min`).join(', ')}`);
    const plan = K.workoutPlan(s, w); if (plan && (plan.exercises || []).length && !(w.skips || []).some(x => x.date === s)) L.push(`🏋️ ${plan.name || 'Workout'}`);
    const hb = K.habits.all().filter(h => !h.archived && !h.auto && (!h.goal || h.goal === 'daily') && K.habitDueOn(h, s)); if (hb.length) L.push(`🔥 Habits: ${hb.slice(0, 4).map(h => (h.emoji || '') + h.name).join(', ')}`);
    for (const c of K.countdowns.all()) if (K.occursOn(c.date, c.yearly ? 'yearly' : '', s)) L.push(`🎉 ${c.title} is today!`);
    const wa = K.get('watch', null), wn = wa && wa.days && wa.days[s];   /* ⌚ last night from the watch */
    if (wn && wn.sleep) { const r = wa.ready && wa.ready.date === s ? wa.ready : null, m = wn.sleep.mins;
      if (wa.sick && wa.sick.date === s) L.unshift(`🤒 ${wa.sick.level === 'high' ? 'Rest day advised' : 'Take it easier today'}: ${wa.sick.why.join(', ')}`);
      L.unshift(`⌚ Slept ${Math.floor(m / 60)}h${String(m % 60).padStart(2, '0')}${wn.rhr ? ' · resting ' + wn.rhr + ' bpm' : ''}${r ? ' · readiness ' + r.score + ' (' + r.label.toLowerCase() + ')' : ''}`); }
    const d = K.fromYmd(s);
    return { title: `☀️ Good morning! ${K.DAYS[d.getDay()]} ${d.getDate()} ${K.MONTHS[d.getMonth()].slice(0, 3)}`, body: L.length ? L.join('\n') : 'Nothing planned today. Enjoy! 😎' };
  };
  K.briefToday = s => { const c = K.briefCfg(); if (!c.on) return false; const wd = K.fromYmd(s).getDay();
    return c.days === 'all' || (c.days === 'weekdays' && wd >= 1 && wd <= 5) || (c.days === 'school' && K.lessonsOn(s).length > 0); };

  K.monthSpent = (ym = K.ymd().slice(0, 7)) => K.money.all().filter(t => t.type !== 'in' && String(t.date).slice(0, 7) === ym).reduce((a, t) => a + K.num(t.amount), 0);
  K.eur = n => { const v = Math.round(K.num(n) * 100) / 100, [a, c] = Math.abs(v).toFixed(2).split('.'); return (v < 0 ? '-' : '') + '€' + a.replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + c; };
  K.school = () => Object.assign({ lessons: [], subjects: [], holidays: [], remindHw: true, remindTime: '19:00', firstLesson: '' }, K.get('school', {}) || {});
  K.saveSchool = s => K.put('school', s);

  K.subjectColor = name => {
    const s = K.school().subjects.find(x => x.name.toLowerCase() === String(name || '').toLowerCase());
    if (s && s.color) return s.color;
    let h = 0; for (const ch of String(name || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return K.colors[h % (K.colors.length - 1)];
  };
  K.isHoliday = s => K.school().holidays.find(h => h.from && s >= h.from && s <= (h.to || h.from)) || ((K.get('schoolfeed', null) || {}).holidays || []).map(h => ({ from: h.date, to: h.date, name: h.name })).find(h => h.from === s && !(K.get('schoolfeed').lessons || []).some(l => l.date === s && !l.cancelled));
  /* imported timetable (calendar link / file / screenshot): dated lessons for the weeks it covers */
  K.feedCovers = s => { const f = K.get('schoolfeed', null); return !!(f && f.lessons && f.lessons.length && s >= f.from && s <= f.to); };
  /* one-day school changes (hub.schoolday): { "YYYY-MM-DD": { from: "HH:MM" } } school starts later, { off: true } no school,
     { until: "HH:MM" } ends early. The school alarm and bus plan follow by themselves. */
  K.schoolDay = s => ((K.get('schoolday', {}) || {})[s]) || null;
  K.lessonsOn = (s, withCancelled) => {
    const ov = K.schoolDay(s); if (ov && ov.off) return [];
    const ls = lessonsRaw(s, withCancelled); if (!ov) return ls;
    return ls.map(l => Object.assign({}, l)).filter(l => {
      if (ov.from && l.start < ov.from) { if (l.end && l.end > ov.from) l.start = ov.from; else return false; }   /* a lesson that runs past the new start keeps its rest */
      return !ov.until || l.start < ov.until;
    });
  };
  const lessonsRaw = (s, withCancelled) => {
    if (K.isHoliday(s)) return [];
    if (K.feedCovers(s)) return K.get('schoolfeed').lessons.filter(l => l.date === s && (withCancelled || !l.cancelled)).sort((a, b) => a.start < b.start ? -1 : 1);
    const wd = K.fromYmd(s).getDay();
    return K.school().lessons.filter(l => +l.day === wd).sort((a, b) => a.start < b.start ? -1 : 1);
  };

  /* ---------- workout data (from the Workout app, read only) ---------- */
  const W = () => ({
    days: K.raw('wl_days', []) || [], routines: K.raw('wl_rt', []) || [], sessions: K.raw('wl_ses', []) || [],
    water: K.raw('wl_water', []) || [], weights: K.raw('wl_wt', []) || [], skips: K.raw('wl_skips', []) || [],
    meals: K.raw('wl_meals', []) || [], prof: K.raw('wl_prof', {}) || {},
  });
  K.workoutPlan = (s, w = W()) => {
    const d = w.days.find(x => x.date === s); if (d) return d;
    const wd = K.fromYmd(s).getDay();
    return w.routines.filter(r => (r.weekday | 0) === wd && (!r.effectiveFrom || String(r.effectiveFrom) <= s))
      .sort((a, b) => String(a.effectiveFrom || '') < String(b.effectiveFrom || '') ? 1 : -1)[0] || null;
  };
  K.workoutDone = (s, w = W()) => w.sessions.find(x => x.finishedAt && K.ymd(new Date(x.finishedAt)) === s);
  K.waterOn = (s, w = W()) => {
    const e = w.water.find(x => x.date === s) || {};
    const ws = w.weights.filter(x => +x.kg > 0).sort((a, b) => a.date < b.date ? -1 : 1);
    const kg = ws.length ? +ws[ws.length - 1].kg : K.num(w.prof.weightKg);
    let goal = K.num(w.prof.waterGoal) || (kg ? Math.round(kg * 35 / 250) * 250 : 2500);
    const plan = K.workoutPlan(s, w);
    if (K.workoutDone(s, w) || (plan && (plan.exercises || []).length)) goal += 500;
    return { ml: K.num(e.ml), goal };
  };
  K.proteinOn = (s, w = W()) => ({ g: Math.round(w.meals.filter(m => m.date === s).reduce((a, m) => a + K.num(m.protein), 0)), goal: K.num(w.prof.proteinGoal) });
  K.workoutData = W;

  /* ---------- habits ---------- */
  K.AUTO = [['', 'I tick it myself'], ['gym', 'Finished a workout'], ['water', 'Hit my water goal'], ['protein', 'Hit my protein goal'], ['tasks', 'Did all of today’s to-dos'], ['homework', 'No homework left for tomorrow'], ['sleep', 'Slept my sleep goal'], ['steps', 'Hit my step goal']];
  K.habitDone = (h, s) => {
    if (h.log && h.log[s]) return true;
    if (!h.auto) return false;
    const w = W();
    if (h.auto === 'gym') return !!K.workoutDone(s, w);
    if (h.auto === 'water') { const x = K.waterOn(s, w); return x.ml > 0 && x.ml >= x.goal; }
    if (h.auto === 'protein') { const x = K.proteinOn(s, w); return x.goal > 0 && x.g >= x.goal; }
    if (h.auto === 'tasks') { const t = K.tasks.all().filter(t => t.due === s || (t.done && t.doneAt && K.ymd(new Date(t.doneAt)) === s)); return t.length > 0 && t.every(x => x.done || (x.repeat && x.due > s)); }
    if (h.auto === 'steps') return K.stepsOn(s) >= K.stepGoal();
    if (h.auto === 'sleep') { const e = K.sleepLog.all().find(x => x.wake && x.wake.slice(0, 10) === s); return !!e && K.sleepMins(e) >= K.sleepCfg().goal * 60 - 15; }
    if (h.auto === 'homework') { if (s !== K.ymd()) return false; return K.homework.all().filter(x => x.due === K.addDays(s, 1)).every(x => x.done) && K.homework.all().some(x => x.due === K.addDays(s, 1)); }
    return false;
  };
  /* is the habit planned on that day? daily habits: every day (or chosen weekdays); "n per week": any day */
  K.habitDueOn = (h, s) => !h.days || !h.days.length || h.days.includes(K.fromYmd(s).getDay());
  K.habitStreak = h => {
    let n = 0, s = K.ymd();
    if (h.goal && h.goal !== 'daily') {          /* weekly goal: count full weeks that hit it */
      let wk = K.weekStart(s);
      const cnt = w => { let c = 0; for (let i = 0; i < 7; i++) if (K.habitDone(h, K.addDays(w, i))) c++; return c; };
      if (cnt(wk) >= +h.goal) n++;
      wk = K.addDays(wk, -7);
      for (let i = 0; i < 104 && cnt(wk) >= +h.goal; i++) { n++; wk = K.addDays(wk, -7); }
      return { n, unit: 'week' };
    }
    /* daily: walk forward through the last 400 days. Every 7 days in a row earns a freeze (max 2);
       a missed day uses one automatically, so one bad day doesn't wipe the streak */
    const today = s, keys = Object.keys(h.log || {}).sort(), first = keys[0] || today;
    let d = first < K.addDays(today, -400) ? K.addDays(today, -400) : first, run = 0, freezes = 0, best = 0, total = 0, saved = [];
    for (let i = 0; i < 402 && d <= today; i++, d = K.addDays(d, 1)) {
      if (!K.habitDueOn(h, d)) continue;
      if (K.habitDone(h, d)) { run++; total++; if (run % 7 === 0) freezes = Math.min(2, freezes + 1); best = Math.max(best, run); }
      else if (d === today) continue;                                    /* today isn't over yet */
      else if (run > 0 && freezes > 0) { freezes--; saved.push(d); }
      else run = 0;
    }
    return { n: run, unit: 'day', freezes, best, total, saved: saved.filter(x => x >= K.addDays(today, -7)) };
  };

  /* ---------- one day, every app ----------
     returns [{ kind, time, end, title, sub, color, href, done, id }] sorted by time (all-day first) */
  /* ---------- 📚 study planner: every open test gets study sessions on the days before it ----------
     settings hub.studycfg { on, days: how many sessions (default 3), min: minutes each, time: reminder time, skipWeekend }
     a test can override with h.study = { days, min }; ticks live in hub.studydone { "testId|date": 1 } */
  K.studyCfg = () => Object.assign({ on: true, days: 3, min: 30, time: '17:00', skipWeekend: false }, K.get('studycfg', {}) || {});
  K.studyPlan = h => {
    const c = K.studyCfg(); if (!c.on || !h || h.done || h.type !== 'test' || !h.due) return [];
    const n = Math.max(1, Math.min(7, +((h.study || {}).days || c.days))), min = +((h.study || {}).min || c.min), out = [], made = h.created ? K.ymd(new Date(h.created)) : '';
    for (let back = 1, guard = 0; out.length < n && guard < 21; back++, guard++) {
      const d = K.addDays(h.due, -back); if (made && d < made && out.length) break;
      const wd = K.fromYmd(d).getDay(); if (c.skipWeekend && (wd === 0 || wd === 6)) continue;
      out.unshift({ date: d, min });
    }
    return out.map((x, i) => Object.assign(x, { n: i + 1, of: out.length, done: !!(K.get('studydone', {}) || {})[h.id + '|' + x.date], test: h }));
  };
  K.studyOn = s => K.homework.all().flatMap(K.studyPlan).filter(x => x.date === s);
  K.studyTick = (testId, date, on) => { const d = K.get('studydone', {}) || {}; if (on) d[testId + '|' + date] = 1; else delete d[testId + '|' + date]; K.put('studydone', d); };
  K.agenda = (s, opts = {}) => {
    const out = [], R = K.root, w = W();
    for (const e of K.events.all()) if (K.occursOn(e.date, e.repeat, s) && (!e.until || s <= e.until))
      out.push({ kind: 'event', id: e.id, time: e.start || '', end: e.end || '', title: e.title, sub: e.repeat === 'yearly' && e.birthday ? 'Birthday' : (e.place || ''), color: e.color || '#e5383b', href: R + 'calendar/#' + s });
    if (opts.lessons !== false) for (const l of K.lessonsOn(s))
      out.push({ kind: 'lesson', id: l.id, time: l.start, end: l.end, title: l.subject, sub: [l.room, l.teacher].filter(Boolean).join(' · '), color: K.subjectColor(l.subject), href: R + 'school/' });
    for (const h of K.homework.all()) if (h.due === s)
      out.push({ kind: h.type === 'test' ? 'test' : 'homework', id: h.id, time: '', title: (h.type === 'test' ? 'Test: ' : '') + (h.subject ? h.subject + ' — ' : '') + h.title, sub: h.type === 'test' ? 'Test' : 'Homework', color: K.subjectColor(h.subject), done: h.done, href: R + 'school/#homework' });
    for (const x of K.studyOn(s)) if (!x.done || opts.done)
      out.push({ kind: 'study', id: x.test.id + '|' + s, time: '', title: `📚 Study: ${x.test.subject || x.test.title}`, sub: `${x.min} min · session ${x.n} of ${x.of} · test ${K.fmtDay(x.test.due)}`, color: K.subjectColor(x.test.subject), done: x.done, href: R + 'school/#homework' });
    for (const w of K.shifts.all()) if (w.date === s)
      out.push({ kind: 'shift', id: w.id, time: w.start, end: w.end, title: `💼 Work${(K.get('workcfg', {}) || {}).job ? ' · ' + K.get('workcfg', {}).job : ''}`, sub: `${w.start}–${w.end} · ${K.eur(K.shiftPay(w))}`, color: '#f2c94c', href: R + 'work/' });
    for (const t of K.tasks.all()) if (t.due === s && (!t.done || opts.done))
      out.push({ kind: 'task', id: t.id, time: t.time || '', title: t.title, sub: t.list && t.list !== 'Inbox' ? t.list : 'To-do', color: '#ff3b4e', done: t.done, href: R + 'todo/' });
    for (const c of K.countdowns.all()) if (K.occursOn(c.date, c.yearly ? 'yearly' : '', s))
      out.push({ kind: 'countdown', id: c.id, time: '', title: (c.emoji ? c.emoji + ' ' : '') + c.title, sub: 'Countdown day', color: c.color || '#ffcf5c', href: R + 'countdowns/' });
    const plan = K.workoutPlan(s, w), done = K.workoutDone(s, w);
    if (done) out.push({ kind: 'workout', time: K.hm(new Date(done.startedAt || done.finishedAt)), title: done.dayName || 'Workout', sub: 'Workout done', color: '#ff5a5a', done: true, href: R + 'workout/' });
    else if (plan && (plan.exercises || []).length && s >= K.ymd()) out.push({ kind: 'workout', time: '', title: plan.name || 'Workout', sub: `Workout · ${(plan.exercises || []).length} exercises`, color: '#ff5a5a', href: R + 'workout/' });
    const hol = K.isHoliday(s);
    if (hol && opts.lessons !== false) out.push({ kind: 'holiday', time: '', title: hol.name || 'School holiday', sub: 'No school', color: '#6fdc8c', href: R + 'school/#settings' });
    return out.sort((a, b) => (a.time || '') < (b.time || '') ? -1 : (a.time || '') > (b.time || '') ? 1 : 0);
  };

  /* ---------- reminders ----------
     Every reminder has an id, a time and a text. While Uquna is open (or was opened recently),
     due reminders show as phone notifications. Each one only shows once. */
  const at = (s, hm) => { const [h, m] = (hm || '08:00').split(':').map(Number); const d = K.fromYmd(s); d.setHours(h, m || 0, 0, 0); return d.getTime(); };
  /* ---------- 📊 weekly review (Monday → Sunday) ---------- */
  K.reviewCfg = () => Object.assign({ on: true, time: '19:00' }, K.get('review', {}) || {});
  K.weekReview = start => {
    const days = [...Array(7)].map((_, i) => K.addDays(start, i)), end = days[6], today = K.ymd(), past = days.filter(d => d <= today);
    const inW = s => !!s && s >= start && s <= end, w = W();
    const r = { start, end, days: past.length };
    r.workouts = past.filter(d => K.workoutDone(d, w)).length;
    r.water = past.filter(d => { const x = K.waterOn(d, w); return x.ml > 0 && x.ml >= x.goal; }).length;
    const sl = K.sleepLog.all().filter(e => e.wake && inW(e.wake.slice(0, 10)) && K.sleepMins(e));
    r.sleepAvg = sl.length ? Math.round(sl.reduce((a, e) => a + K.sleepMins(e), 0) / sl.length) : 0; r.sleepNights = sl.length;
    const mon = K.money.all().filter(t => inW(t.date));
    r.spent = mon.filter(t => t.type !== 'in').reduce((a, t) => a + Math.abs(K.num(t.amount)), 0);
    r.earned = mon.filter(t => t.type === 'in').reduce((a, t) => a + Math.abs(K.num(t.amount)), 0);
    let due = 0, kept = 0; for (const h of K.habits.all()) for (const d of past) if (K.habitDueOn(h, d)) { due++; if (K.habitDone(h, d)) kept++; }
    r.habitsDue = due; r.habitsKept = kept;
    const doneIn = c => c.all().filter(x => x.done && x.doneAt && inW(K.ymd(new Date(x.doneAt)))).length;
    r.tasks = doneIn(K.tasks); r.homework = doneIn(K.homework);
    r.anime = K.anime.all().reduce((a, x) => a + Object.entries(x.log || {}).filter(([d]) => inW(d)).reduce((b, [, n]) => b + n, 0), 0);
    try { const plays = JSON.parse(localStorage.getItem('hub.music.plays') || '[]').filter(p => inW(K.ymd(new Date(p.t)))); r.musicMin = Math.round(plays.reduce((a, p) => a + (p.ms || 200000), 0) / 60000); r.songs = plays.length; } catch { r.musicMin = 0; }
    const snaps = K.get('owsnaps', []) || [], before = snaps.filter(x => x.d < start).pop() || snaps.find(x => inW(x.d)), after = snaps.filter(x => x.d <= end).pop();
    if (before && after && before !== after) { const g = k => ((after[k] || {}).gp || 0) - ((before[k] || {}).gp || 0), wn = k => ((after[k] || {}).gw || 0) - ((before[k] || {}).gw || 0), t = k => ((after[k] || {}).tp || 0) - ((before[k] || {}).tp || 0);
      r.owGames = g('qp') + g('comp'); r.owWins = wn('qp') + wn('comp'); r.owHours = Math.round((t('qp') + t('comp')) / 360) / 10; }
    /* logged matches (PC helper / screenshots) see every mode: use them when there are any */
    try { if (window.OW && OW.matchStats) { const t0 = K.fromYmd(start).getTime(), o = OW.matchStats(t0, t0 + 7 * 864e5);
      if (o.games) { r.owGames = Math.max(r.owGames || 0, o.games); r.owWins = o.games >= (r.owGames || 0) ? o.wins : r.owWins; if (o.sec) r.owHours = Math.round(o.sec / 360) / 10;
        r.owPotg = o.potg; r.owStreak = o.longest; r.owTop = o.heroList[0] ? o.heroList[0].name : '';
        const mp = o.mapList.filter(x => x.games >= 2 && x.wr != null).sort((a, b) => b.wr - a.wr)[0]; r.owMap = mp ? `${mp.name} (${mp.wr}%)` : ''; } } } catch (e) {}
    return r;
  };
  K.reviewLines = r => {
    const L = [];
    if (r.workouts) L.push(`🏋️ ${K.plural(r.workouts, 'workout')}`);
    if (r.sleepAvg) L.push(`😴 ${Math.floor(r.sleepAvg / 60)}h ${K.pad(r.sleepAvg % 60)} sleep a night`);
    if (r.habitsDue) L.push(`🔥 ${Math.round(r.habitsKept / r.habitsDue * 100)}% of habits kept`);
    if (r.homework || r.tasks) L.push(`✅ ${[r.homework ? K.plural(r.homework, 'homework task') : '', r.tasks ? K.plural(r.tasks, 'to-do') : ''].filter(Boolean).join(' + ')} done`);
    if (r.spent) L.push(`💸 ${K.eur(r.spent)} spent`);
    if (r.musicMin) L.push(`🎵 ${r.musicMin >= 120 ? Math.round(r.musicMin / 60) + ' h' : r.musicMin + ' min'} of music`);
    if (r.owGames) L.push(`🎮 ${K.plural(r.owGames, 'Overwatch game')} (${r.owWins} won)`);
    if (r.anime) L.push(`🎬 ${K.plural(r.anime, 'episode')}`);
    return L;
  };
  /* ---------- 👟 steps (from the Android app's step counter; kept in hub.steps so every device sees them) ---------- */
  K.stepGoal = () => +((K.get('stepcfg', {}) || {}).goal || 8000);
  K.stepsOn = s => { s = s || K.ymd(); const w = K.get('watch', null), wd = w && w.days && w.days[s];
    if (wd && wd.steps) return +wd.steps;   /* ⌚ Garmin watch is the step counter once it's connected */
    const h = (K.get('steps', {}) || {}).hist || {}; return +h[s] || 0; };
  K.stepsKm = s => { const w = K.get('watch', null), wd = w && w.days && w.days[s || K.ymd()]; return wd && wd.km ? wd.km : null; };
  K.stepsFromWatch = s => { const w = K.get('watch', null), wd = w && w.days && w.days[s || K.ymd()]; return !!(wd && wd.steps); };
  /* 🥚 for the Android app: how many phone steps each warming egg still needs, so it can tell you when one is ready (and show it on the widget) */
  K.eggWatch = () => { try {
    const ws = K.get('wilds', null); if (!ws || !ws.eggs || !ws.eggs.length) return null;
    const today = K.ymd(), base = +(((K.get('steps', {}) || {}).hist || {})[today]) || 0, es = ws.eggStep || {}, pend = es.day === today ? Math.max(0, base - (+es.n || 0)) : 0;
    const NAMES = { 2000: 'Moss egg', 4000: 'Tide egg', 7000: 'Dusk egg', 10000: 'Sun egg' };
    const list = ws.eggs.filter(e => !e.ready && e.inc).map(e => { const inc = (ws.incs || []).find(i => i.id === e.inc) || {};
      return { id: e.id, name: e.frost ? 'Frozen egg' : NAMES[e.need] || 'Your egg', left: Math.max(1, Math.ceil((e.need - e.have) / (inc.boost || 1)) - pend) }; });
    return { day: today, base, ready: ws.eggs.filter(e => e.ready).length, list, notify: K.notifCfg().egg !== false };
  } catch (e) { return null; } };
  K.readSteps = () => { if (!K.native || !K.native.steps || !K.native.stepsAllowed()) return null;
    try { const j = JSON.parse(K.native.steps()); if (!j.hist) return null; const old = K.get('steps', {}) || {}; K.put('steps', { hist: Object.assign({}, old.hist || {}, j.hist), at: Date.now() }); return j; } catch { return null; } };
  /* ---------- 🔔 extra notifications (each can be turned off in Settings → Reminders) ---------- */
  K.NOTIFS = [['egg', '🥚 An egg is ready to hatch (Android app)'], ['water', '💧 Drink water (every 2 hours, 10:00–20:00, when you’re behind)'], ['workout', '🏋️ Workout planned today (16:00)'], ['streak', '🔥 Habit streak at risk (20:30)'],
    ['steps', '👟 Step goal not reached yet (19:00)'], ['leave', '🚌 Time to leave for school (10 min before)'], ['caf', '☕ Last call for caffeine'], ['busq', '🚌 Ask how full the bus was (only after Uquna sees you on one)'], ['update', '✨ When Uquna updates (what’s new)'], ['monster', '🥤 Forgot to log your usual Monster?'], ['plan', '🌙 Plan tomorrow (21:00)'], ['home', '🏠 Ride home after the last lesson'], ['focus', '🔒 Focus time starting'], ['study', '📚 Study session for a test'], ['work', '💼 Work shift (1 hour before)'], ['rain', '☔ Rain coming before you leave for school'],
    ['checkin', '🌙 Evening check-in: tomorrow’s first lesson, tests and your alarm (21:30)'], ['noalarm', '⏰ No alarm set for a school day tomorrow (21:00)'],
    ['duetoday', '📚 Homework due today that isn’t done (07:15)'], ['overdue', '✅ Overdue to-dos (18:00)'], ['budget', '💸 Budget almost used up (19:00)'],
    ['bday', '🎂 Birthday tomorrow (19:00)'], ['soon', '⏳ Countdown in 7 days and tomorrow'], ['sleepdebt', '😴 Big sleep debt this week (21:00)'], ['rhr', '❤️ Resting heart rate up 3 days in a row (watch, 09:00)'], ['food', '🍽️ Log your food: breakfast 10:00, lunch 13:30, dinner 19:30 and an evening check (21:15) when nothing is logged']];
  K.notifCfg = () => Object.assign({ egg: true, water: true, workout: true, streak: true, steps: true, leave: true, home: true, focus: true, study: true, work: true, rain: true, checkin: true, noalarm: true, duetoday: true, overdue: true, budget: true, bday: true, soon: true, sleepdebt: true, food: true, rhr: true }, K.get('notifcfg', {}) || {});
  K.reminders = () => {
    const out = [], R = K.root;
    for (const t of K.tasks.all()) if (!t.done && t.remind && t.due)
      out.push({ id: `task:${t.id}:${t.due}:${t.time}`, at: at(t.due, t.time || '08:00'), title: t.title, body: t.time ? `To-do · ${t.time}` : 'To-do today', url: R + 'todo/' });
    const sc = K.school();
    if (sc.remindHw !== false) for (const h of K.homework.all()) if (!h.done && h.due) {
      const label = h.type === 'test' ? 'Test tomorrow' : 'Due tomorrow';
      out.push({ id: `hw:${h.id}:${h.due}`, at: at(K.addDays(h.due, -1), sc.remindTime || '19:00'), title: `${label}: ${h.subject ? h.subject + ' — ' : ''}${h.title}`, body: h.type === 'test' ? 'Time to study.' : 'Is it finished?', url: R + 'school/#homework' });
      if (h.type === 'test') out.push({ id: `test3:${h.id}:${h.due}`, at: at(K.addDays(h.due, -3), sc.remindTime || '19:00'), title: `Test in 3 days: ${h.subject || ''} ${h.title}`.trim(), body: 'Start studying today.', url: R + 'school/#homework' });
    }
    const today = K.ymd();
    for (const e of K.events.all()) if (e.remind !== '' && e.remind != null) for (const s of [today, K.addDays(today, 1)]) if (K.occursOn(e.date, e.repeat, s)) {
      const min = +e.remind, t0 = at(s, e.start || '09:00') - min * 60000;
      out.push({ id: `ev:${e.id}:${s}`, at: t0, title: e.title, body: e.start ? `${min ? `In ${min >= 60 ? min / 60 + ' h' : min + ' min'} · ` : ''}${e.start}${e.place ? ' · ' + e.place : ''}` : (e.birthday ? 'Birthday today 🎂' : 'Today'), url: R + 'calendar/' });
    }
    for (const h of K.habits.all()) if (h.remindAt && K.habitDueOn(h, today) && !K.habitDone(h, today))
      out.push({ id: `hb:${h.id}:${today}`, at: at(today, h.remindAt), title: `${h.emoji || '🔥'} ${h.name}`, body: `Keep your streak going (${K.habitStreak(h).n}).`, url: R + 'habits/' });
    for (const c of K.countdowns.all()) for (const s of [today]) if (K.occursOn(c.date, c.yearly ? 'yearly' : '', s))
      out.push({ id: `cd:${c.id}:${s}`, at: at(s, '08:00'), title: `${c.emoji || '🎉'} ${c.title}`, body: 'It’s today!', url: R + 'countdowns/' });
    if (K.reviewCfg().on && K.fromYmd(today).getDay() === 0) { const L = K.reviewLines(K.weekReview(K.addDays(today, -6)));
      out.push({ id: `review:${today}`, at: at(today, K.reviewCfg().time), title: '🎁 Your week, Wrapped', body: L.length ? L.slice(0, 5).join('\n') : 'Open it to see your week.', url: R + 'review/#wrapped' }); }
    if (K.briefToday(today)) { const b = K.briefFor(today); out.push({ id: `brief:${today}`, at: at(today, K.briefTime(today)), title: b.title, body: b.body + ' · Tap to hear it', url: R + 'assistant/?brief=1' }); }
    const sc2 = K.sleepCfg();
    if (sc2.remind) { if (K.bedPlan) { const bp = K.bedPlan(K.addDays(today, 1));   /* bedtime coach: sleep debt moves it earlier, wind down 45 min before */
        out.push({ id: `bed:${today}`, at: bp.wind.getTime(), title: `😴 Wind down: bed at ${K.hm(bp.bed)}`, body: `Screens dimmer, no caffeine, get your stuff ready for tomorrow.${bp.extra ? ` ${bp.extra} min earlier than usual to pay back your sleep debt.` : ''} Alarm ${K.hm(bp.wake)}.`, url: R + 'sleep/' }); }
      else { const b = K.bedtimeFor(K.addDays(today, 1)).bed; out.push({ id: `bed:${today}`, at: b.getTime() - 30 * 60000, title: '😴 Bedtime in 30 minutes', body: `Be in bed by ${K.hm(b)} to get ${sc2.goal} h of sleep.`, url: R + 'sleep/' }); } }
    if (K.cafCutoff && K.notifCfg().caf !== false) { const cc = K.cafCutoff();   /* ☕ last call for caffeine (only on days you've had caffeine before) */
      if (K.cafLog().some(x => x.t > Date.now() - 14 * 864e5)) out.push({ id: `caf:${today}`, at: cc.cut.getTime() - 30 * 60000, title: `☕ Last call for caffeine: ${K.hm(cc.cut)}`, body: `After that it keeps you up past your bedtime (${K.hm(cc.bed)}). ${cc.why[0].toUpperCase() + cc.why.slice(1)}.`, url: R + 'sleep/' }); }
    if (K.testWeek && K.notifCfg().study !== false) { const tw = K.testWeek(); if (tw) out.push({ id: `tw:${today}`, at: at(today, '07:30'), title: `📝 Test week: ${tw.tests.length} tests in 7 days`, body: tw.tests.map(x => `${x.subject || x.title} ${K.fmtDay(x.due)}`).join(', ') + '. Shorter workouts, longer focus, study blocks are planned.', url: R + 'school/' }); }
    if (K.monsterHabit && K.notifCfg().monster !== false) { const mh = K.monsterHabit(today);   /* 🥤 usual Monster, nothing logged yet */
      if (mh && !(K.get('monster', []) || []).some(e => e.date === today) && !(K.get('monsternone', {}) || {})[today]) { const t = Math.min(mh.at + 75, 21 * 60);
        out.push({ id: `monster:${today}`, at: at(today, `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`), title: '🥤 Had a Monster today?', body: `You usually have one around ${mh.hm}. Tap to log it, or say none.`, url: R + 'monster/?ask=1' }); } }
    { const lb = +(K.raw('hub.lastBackup', 0) || 0), hasData = Object.keys(localStorage).some(k => /^wl_ses/.test(k));   /* 🛟 weekly backup check (Sunday 19:30) */
      if (hasData && K.fromYmd(today).getDay() === 0 && Date.now() - lb > 7 * 864e5) out.push({ id: `backup:${today}`, at: at(today, '19:30'), title: '🛟 Back up your data', body: lb ? `Your last backup is ${Math.floor((Date.now() - lb) / 864e5)} days old. One tap: Settings → Backup.` : 'You have no backup yet. If your phone breaks, your history is gone. One tap: Settings → Backup.', url: R + '#settings' }); }
    if (K.notifCfg().plan !== false && !(K.get('planned', {}) || {})[K.addDays(today, 1)]) out.push({ id: `plan:${today}`, at: at(today, '21:00'), title: '🌙 Plan tomorrow (2 minutes)', body: 'Lessons, bus, workout, to-dos and your alarm on one screen.', url: R + 'tomorrow/' });
    for (const a of K.anime.all()) if (a.remind && K.animeAirsToday(a))
      out.push({ id: `ani:${a.id}:${today}`, at: at(today, a.airTime || '18:00') + 60 * 60000, title: `🎬 New episode: ${a.title}`, body: `Episode ${(a.ep || 0) + 1} should be out now.`, url: R + 'anime/' });
    const shc = K.shaveCfg(), due = K.shaveDue();
    if (shc.remindAt && due.length) out.push({ id: `shave:${today}`, at: at(today, shc.remindAt), title: '🪒 Time to shave', body: due.join(', '), url: R + 'shaving/' });
    if (!document.getElementById('night')) for (const a of K.alarms.all()) if (a.on) { const t = K.alarmTime(a, today);
      if (t) { out.push({ id: `alarm:${a.id}:${today}`, at: at(today, t), title: '⏰ ' + (a.label || 'Alarm'), body: 'Your alarm. (Use night mode or the Clock app for a loud alarm.)', url: R + 'alarm/' });
        for (let k = 1; k <= (a.backups ?? 3); k++) out.push({ id: `alarm:${a.id}:${today}:b${k}`, at: at(today, t) + k * (a.gap || 10) * 60000, title: `⏰ Back-up alarm ${k + 1}`, body: 'Still in bed? Time to get up!', url: R + 'alarm/' }); } }
    /* 21:00: put tomorrow's alarms in the Clock app (the only alarm Android always rings, phone locked or not) */
    if (K.get('clockremind', true) !== false) { const tmw = K.addDays(today, 1), al = K.alarms.all().filter(a => a.on && K.alarmTime(a, tmw));
      if (al.length) { const a = al[0], t = K.alarmTime(a, tmw), n = (a.backups ?? 3) + 1;
        out.push({ id: `clockset:${tmw}`, at: at(today, '21:00'), title: `⏰ Tomorrow: ${t}. Set it in your Clock app`, body: `Tap, then tap each time (${n} alarm${n > 1 ? 's' : ''}). Your phone's Clock rings even when it's locked.`, url: R + 'alarm/#clock' }); } }
    const nc = K.notifCfg(), w0 = W();
    if (nc.water) { const wt = K.waterOn(today, w0); if (wt.goal) for (const hh of [10, 12, 14, 16, 18, 20]) { const share = wt.goal * (hh - 8) / 14;
      if (wt.ml < share - 250) out.push({ id: `water:${today}:${hh}`, at: at(today, K.pad(hh) + ':00'), title: '💧 Time for some water', body: `${wt.ml} of ${wt.goal} ml so far today.`, url: R + 'workout/' }); } }
    if (nc.food) {   /* 🍽️ nudges to log meals, only when that part of the day has nothing logged */
      const ms = (w0.meals || []).filter(m => m.date === today), hr = m => new Date(m.at || 0).getHours(), fu = R + 'workout/?view=food';
      const has = (a, b) => ms.some(m => m.at && hr(m) >= a && hr(m) < b);
      if (!has(5, 11)) out.push({ id: `food:${today}:b`, at: at(today, '10:00'), title: '🍳 Logged your breakfast?', body: 'Tap to add it: a photo works too.', url: fu });
      if (!has(11, 16)) out.push({ id: `food:${today}:l`, at: at(today, '13:30'), title: '🥪 What did you have for lunch?', body: ms.length ? `${ms.length} item${ms.length > 1 ? 's' : ''} logged so far today.` : 'Nothing logged yet today.', url: fu });
      if (!has(16, 22)) out.push({ id: `food:${today}:d`, at: at(today, '19:30'), title: '🍝 Log your dinner', body: 'Takes 10 seconds: snap a photo or search.', url: fu });
      const kc = ms.reduce((a, m) => a + K.num(m.kcal), 0), goal = K.num(w0.prof.calGoal);
      if (goal ? kc < goal * .6 : ms.length < 3) out.push({ id: `food:${today}:e`, at: at(today, '21:15'), title: '🍽️ Food log looks light today', body: goal ? `${Math.round(kc)} of ${goal} kcal logged. Anything missing?` : `Only ${ms.length} item${ms.length === 1 ? '' : 's'} logged. Anything missing?`, url: fu });
    }
    const wa = K.get('watch', null);
    if (wa && wa.days) {
      /* ❤️ resting heart rate clearly up 3 days in a row (often getting sick or overtrained) */
      const ds = Object.keys(wa.days).sort(), last3 = ds.slice(-3), base = ds.slice(-17, -3).map(d => wa.days[d].rhr).filter(Boolean);
      const b = base.length >= 5 ? base.reduce((a, x) => a + x, 0) / base.length : 0;
      if (nc.rhr !== false && b && last3.length === 3 && last3[2] === today && last3.every(d => (wa.days[d].rhr || 0) >= b + 5))
        out.push({ id: `rhr:${today}`, at: at(today, '09:00'), title: `❤️ Resting heart rate is up (${wa.days[today].rhr} vs ${Math.round(b)})`, body: '3 days in a row. Could be stress, bad sleep or getting sick: take it easy today.', url: R });
      /* 🤒 resting HR up and HRV down today: maybe getting sick */
      const sk = wa.sick && wa.sick.date === today ? wa.sick : null;
      if (nc.rhr !== false && sk) out.push({ id: `sick:${today}`, at: at(today, '08:30'), title: sk.level === 'high' ? '🤒 Your watch says: take a rest day' : '🤒 Your body seems stressed today', body: sk.why.join(', ') + '. ' + sk.text, url: R + 'garmin/' });
      /* 👟 evening nudge when you're close to the step goal */
      const sg = K.stepGoal ? K.stepGoal() : 8000, st = K.stepsOn(today), left = sg - st;
      if (nc.steps !== false && left > 300 && left < 3500) out.push({ id: `steptip:${today}`, at: at(today, '19:45'), title: `👟 ${left.toLocaleString()} steps to your goal`, body: `About ${Math.max(5, Math.round(left / 100))} minutes of walking gets you there.`, url: R });
    }
    if (nc.workout) { const pl = K.workoutPlan(today, w0); if (pl && (pl.exercises || []).length && !K.workoutDone(today, w0) && !(w0.skips || []).some(x => x.date === today))
      out.push({ id: `wo:${today}`, at: at(today, '16:00'), title: `🏋️ ${pl.name || 'Workout'} today`, body: `${K.plural(pl.exercises.length, 'exercise')} planned. Still going?`, url: R + 'workout/' }); }
    if (nc.streak) { const risk = K.habits.all().filter(h => !h.archived && K.habitDueOn(h, today) && !K.habitDone(h, today) && (K.habitStreak(h).n || 0) >= 3);
      if (risk.length) out.push({ id: `streak:${today}`, at: at(today, '20:30'), title: `🔥 Keep your streak${risk.length > 1 ? 's' : ''} alive`, body: risk.map(h => `${h.emoji || ''} ${h.name} (${K.habitStreak(h).n} days)`).join(', '), url: R + 'habits/' }); }
    if (nc.steps && (K.get('steps', {}) || {}).hist) { const st = K.stepsOn(today), g = K.stepGoal();
      if (st < g) out.push({ id: `steps:${today}`, at: at(today, '19:00'), title: '👟 A walk tonight?', body: `${st.toLocaleString()} of ${g.toLocaleString()} steps so far.`, url: R }); }
    const mp = K.morningPlan(today);
    if (nc.leave && mp && mp.leave) { const [lh, lm] = mp.leave.split(':').map(Number), t = K.fromYmd(today); t.setHours(lh, lm - 10, 0, 0);
      out.push({ id: `leave:${today}`, at: t.getTime(), title: `🚌 Leave in 10 minutes`, body: `${mp.line || 'Your bus'} ${mp.bus ? mp.bus.stopTime : mp.leave}${mp.bus && mp.bus.stop ? ' from ' + mp.bus.stop : ''} · at school ${mp.arrive}${(() => { try { const g = K.busGuess(today, mp); return g ? ' · ' + g.icon + ' ' + g.short + (g.tip ? '. ' + g.tip : '') : ''; } catch { return ''; } })()}${K.wxAt && K.wxAt(t.getTime()) ? ' · ' + K.wearTip(K.wxAt(t.getTime())) : ''}`, url: R + 'travel/' }); }
    if (nc.home) { const ls = K.lessonsOn(today); if (ls.length) { const e = ls[ls.length - 1].end; out.push({ id: `home:${today}`, at: at(today, e) - 5 * 60000, title: '🏠 School’s almost out', body: `Last lesson ends ${e}. Check your ride home on Today.`, url: R }); } }
    if (nc.work) for (const w of K.shifts.all()) if (w.remind !== false && (w.date === today || w.date === K.addDays(today, 1)))
      out.push({ id: `shift:${w.id}`, at: at(w.date, w.start) - 60 * 60000, title: `💼 Work at ${w.start}`, body: `${w.start}–${w.end}${w.note ? ' · ' + w.note : ''} · ${K.eur(K.shiftPay(w))}`, url: R + 'work/' });
    if (nc.study) { const ss = K.studyOn(today).filter(x => !x.done); if (ss.length) out.push({ id: `study:${today}`, at: at(today, K.studyCfg().time), title: `📚 Study time: ${ss.map(x => x.test.subject || x.test.title).join(' + ')}`,
      body: ss.map(x => `${x.min} min · session ${x.n} of ${x.of} (test ${K.fmtDay(x.test.due)})`).join('\n'), url: R + 'school/#homework' }); }
    if (nc.focus) { const fc = K.get('focus', null); if (fc && (fc.apps || []).length) for (const s of fc.schedules || []) if (s.on && (!s.days.length || s.days.includes(K.fromYmd(today).getDay())))
      out.push({ id: `focus:${s.id}:${today}`, at: at(today, s.from), title: `🔒 ${s.name}: focus time`, body: `${K.plural(fc.apps.length, 'app')} blocked until ${s.to}.`, url: R + 'focus/' }); }
    for (const sb of K.subs.all()) if (sb.day) {
      const d = new Date(); const next = new Date(d.getFullYear(), d.getMonth(), +sb.day); if (K.ymd(next) < today) next.setMonth(next.getMonth() + 1);
      if (sb.cycle === 'yearly' && sb.month && next.getMonth() + 1 !== +sb.month) continue;
      const due = K.ymd(next);
      out.push({ id: `sub:${sb.id}:${due}`, at: at(K.addDays(due, -1), '19:00'), title: `💳 ${sb.name} renews tomorrow`, body: `${K.eur(sb.amount)} will be charged. Still using it?`, url: R + 'money/#subs' });
    }
    /* ---------- important extras ---------- */
    const tmw = K.addDays(today, 1), tl = K.lessonsOn(tmw), alarmTmw = K.alarms.all().some(a => a.on && K.alarmTime(a, tmw));
    const testsTmw = K.homework.all().filter(h => !h.done && h.type === 'test' && h.due === tmw), hwTmw = K.homework.all().filter(h => !h.done && h.type !== 'test' && h.due === tmw);
    if (nc.checkin && (tl.length || testsTmw.length || hwTmw.length)) out.push({ id: `checkin:${today}`, at: at(today, '21:30'), title: '🌙 Ready for tomorrow?',
      body: [tl.length ? `First lesson: ${tl[0].subject} at ${tl[0].start}` : '', testsTmw.length ? `📝 Test: ${testsTmw.map(h => h.subject || h.title).join(', ')}` : '', hwTmw.length ? `📚 Due: ${hwTmw.map(h => h.subject || h.title).join(', ')}` : '', alarmTmw ? '' : '⚠️ No alarm set!'].filter(Boolean).join('\n'), url: R + 'assistant/?checkin=1' });
    if (nc.noalarm && tl.length && !alarmTmw) out.push({ id: `noalarm:${today}`, at: at(today, '21:00'), title: '⏰ No alarm for tomorrow', body: `School starts at ${tl[0].start}. Tap to set an alarm.`, url: R + 'alarm/' });
    if (nc.duetoday) { const hw = K.homework.all().filter(h => !h.done && h.due === today); if (hw.length) out.push({ id: `due:${today}`, at: at(today, '07:15'), title: `📚 Due today: ${hw.length === 1 ? (hw[0].subject || hw[0].title) : hw.length + ' things'}`, body: hw.map(h => `${h.type === 'test' ? '📝 ' : ''}${h.subject ? h.subject + ' — ' : ''}${h.title}`).join('\n'), url: R + 'school/#homework' }); }
    if (nc.overdue) { const od = K.tasks.all().filter(t => !t.done && t.due && t.due < today); if (od.length) out.push({ id: `overdue:${today}`, at: at(today, '18:00'), title: `✅ ${K.plural(od.length, 'overdue to-do')}`, body: od.slice(0, 4).map(t => t.title).join(', '), url: R + 'todo/' }); }
    if (nc.budget) { const b = K.get('budgets', {}) || {}, ym = today.slice(0, 7), spent = {};
      for (const t of K.money.all()) if (t.type !== 'in' && String(t.date).slice(0, 7) === ym) spent[t.cat] = (spent[t.cat] || 0) + K.num(t.amount);
      const hot = Object.keys(b).filter(c => K.num(b[c]) > 0 && (spent[c] || 0) >= .8 * K.num(b[c]));
      if (hot.length) out.push({ id: `budget:${today}:${hot.join(',')}`, at: at(today, '19:00'), title: `💸 Budget ${hot.some(c => spent[c] > K.num(b[c])) ? 'gone over' : 'almost used up'}`, body: hot.map(c => `${c}: ${K.eur(spent[c] || 0)} of ${K.eur(K.num(b[c]))}`).join('\n'), url: R + 'money/#budgets' }); }
    if (nc.bday) for (const e of K.events.all()) if (e.birthday && K.occursOn(e.date, 'yearly', tmw)) out.push({ id: `bday:${e.id}:${tmw}`, at: at(today, '19:00'), title: `🎂 Tomorrow: ${e.title}`, body: 'Got a message or present ready?', url: R + 'calendar/' });
    if (nc.soon) for (const c of K.countdowns.all()) for (const [d, label] of [[K.addDays(today, 7), 'in 7 days'], [tmw, 'tomorrow']]) if (K.occursOn(c.date, c.yearly ? 'yearly' : '', d))
      out.push({ id: `soon:${c.id}:${d}`, at: at(today, '18:30'), title: `${c.emoji || '⏳'} ${c.title} ${label}`, body: label === 'tomorrow' ? 'Almost there!' : 'One week to go.', url: R + 'countdowns/' });
    if (nc.sleepdebt) { const g = K.sleepCfg().goal * 60, wk = K.sleepLog.all().filter(e => e.bed && e.wake && K.sleepMins(e) && e.wake.slice(0, 10) > K.addDays(today, -7)), debt = wk.reduce((a, e) => a + (g - K.sleepMins(e)), 0);
      if (wk.length >= 3 && debt >= 240) out.push({ id: `sleepdebt:${today}`, at: at(today, '21:00'), title: `😴 ${Math.round(debt / 60)} hours of sleep debt this week`, body: 'An early night tonight would really help.', url: R + 'sleep/' }); }
    return out;
  };

  K.canNotify = () => 'Notification' in window;
  K.native = window.LifeHubNative || null;   /* inside the Uquna Android app */
  K.notifyOn = () => K.native ? K.native.notificationsOn() : K.canNotify() && Notification.permission === 'granted';
  K.askNotify = async () => {
    if (K.native) { if (!K.native.notificationsOn()) K.native.openNotificationSettings(); return K.native.notificationsOn(); }
    if (!K.canNotify()) { K.toast('This browser can’t show notifications'); return false; }
    const p = await Notification.requestPermission();
    if (p !== 'granted') K.toast('Notifications are blocked. Allow them in Chrome’s site settings.');
    return p === 'granted';
  };
  K.showNotification = async (title, body, url, tag) => {
    if (K.native) { K.native.notify(String(title), String(body || ''), String(url || '')); return; }
    const opts = { body, tag, icon: K.root + 'icons/icon-192.png', badge: K.root + 'icons/icon-192.png', data: { url }, vibrate: [200, 100, 200] };
    try { const reg = await navigator.serviceWorker?.ready; if (reg) { await reg.showNotification(title, opts); return; } } catch {}
    try { new Notification(title, opts); } catch {}
  };
  K.checkReminders = () => {
    const fired = K.get('fired', {}) || {}, now = Date.now(); let changed = false;
    for (const r of K.reminders()) {
      if (fired[r.id] || r.at > now || r.at < now - 12 * 36e5) continue;   /* only ones due in the last 12 hours */
      fired[r.id] = now; changed = true;
      if (K.native) continue;                          /* the app already showed it at the right time */
      if (K.notifyOn()) K.showNotification(r.title, r.body, r.url, r.id); else K.toast('🔔 ' + r.title);
    }
    if (changed) {                                   /* forget ones older than 3 weeks */
      for (const k in fired) if (now - fired[k] > 21 * 864e5) delete fired[k];
      try { localStorage.setItem('hub.fired', JSON.stringify(fired)); } catch {}
    }
  };
  /* the next reminder coming up, for "next reminder at ..." */
  K.nextReminder = () => K.reminders().filter(r => r.at > Date.now()).sort((a, b) => a.at - b.at)[0];
  /* when you're logged in, wait for the first cloud sync, so reminders already sent while Uquna was closed don't show twice */
  const firstCheck = () => { let auth = null; try { auth = JSON.parse(localStorage.getItem('wl_auth') || 'null'); } catch {} if (auth && auth.rt) setTimeout(K.checkReminders, 4000); else K.checkReminders(); };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', firstCheck, { once: true }); else firstCheck();
  setInterval(K.checkReminders, 30000);

  /* ---------- 📱 in the Android app: hand every alarm and reminder of the coming days to the phone ---------- */
  K.syncNative = async () => {
    if (!K.native) return;
    const now = Date.now(), out = [], tones = K.get('alarmtones', []) || [];
    const files = tones.filter(t => t.kind === 'file' && t.fileId);
    const soundFor = async a => {
      let t = a.sound === 'random' || a.sound === 'shuffle' ? files[Math.floor(Math.random() * files.length)] : tones.find(x => x.id === a.sound);
      if (!t || t.kind !== 'file') return { sound: '', start: 0 };   /* YouTube/Spotify/beeps: the phone's own alarm sound */
      const name = 'tone_' + t.fileId;
      if (!K.native.hasSound(name)) { if (!K.files) return { sound: '', start: 0 }; try { const f = await K.files.get(t.fileId); if (f) { const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(',')[1] || ''); fr.readAsDataURL(f.blob); }); K.native.saveSound(name, b64); } } catch {} }
      return { sound: name, start: t.start || 0 };
    };
    for (const a of K.alarms.all()) if (a.on) for (let i = 0; i < 7; i++) {
      const s = K.addDays(K.ymd(), i), t = K.alarmTime(a, s); if (!t) continue;
      const [h, m] = t.split(':').map(Number), d = K.fromYmd(s); d.setHours(h, m, 0, 0);
      const snd = await soundFor(a), mp = a.smart ? K.morningPlan(s) : null, first = K.lessonsOn(s)[0];
      const info = [first ? `🏫 ${first.subject} ${first.start}` : '', mp && mp.bus ? `🚌 ${mp.line} ${mp.bus.stopTime}` : '',
        K.homework.all().filter(x => !x.done && x.type === 'test' && x.due === s).map(x => '📝 Test: ' + (x.subject || x.title)).join(' · ')].filter(Boolean).join('  ·  ');
      const n = a.backups ?? 3, gap = (a.gap || 10) * 60000;
      for (let k = 0; k <= n; k++) { const at = d.getTime() + k * gap; if (at <= now) continue;
        out.push(Object.assign({ id: `${a.id}:${s}:${k}`, at, group: `${a.id}:${s}`, label: (a.label || 'Alarm') + (k ? ` · back-up ${k + 1}` : ''), snooze: +a.snooze || 9, fade: Math.min(15, a.fade ?? 10), info }, snd)); }
    }
    try { K.native.setAlarms(JSON.stringify(out)); } catch {}
    try { if (K.native.setRideWindows && K.rideWindows) K.native.setRideWindows(JSON.stringify(K.rideWindows()), JSON.stringify(K.rideDest()), (K.get('ridecfg', {}) || {}).on !== false); } catch {}
    try { if (K.native.setBlocks && K.get('focus', null)) K.native.setBlocks(JSON.stringify(K.get('focus', {}))); } catch {}
    try { K.readSteps(); } catch {}
    /* the home screen widget */
    try { if (K.native.setWidget) {
      const nx = K.nextAlarm(), today = K.ymd(), w = window.LHBus && LHBus.watches()[0], bs = w ? (LHBus.state()[w.trip + '@' + w.sched] || {}) : null, mp = K.morningPlan(K.nextSchoolDay() || today);
      const tt = nx ? new Date(nx.at) : null, when = tt ? (K.ymd(tt) === today ? '' : K.ymd(tt) === K.addDays(today, 1) ? 'tomorrow ' : K.DAYS_SHORT[tt.getDay()] + ' ') : '';
      const bus = w ? `🚌 ${w.line} ${K.hm(new Date(bs.time || w.time || w.sched))}${bs.cancelled ? ' · cancelled' : bs.delay >= 2 ? ` · +${bs.delay} min` : bs.live ? ' · on time' : ''}` : mp && mp.bus ? `🚌 ${mp.line} ${mp.bus.stopTime} (${K.ymd() === (K.nextSchoolDay() || '') ? 'today' : 'next school day'})` : '';
      const ag = K.agenda(today).filter(x => !x.done && x.kind !== 'lesson' && x.kind !== 'workout'), tests = K.homework.all().filter(h => !h.done && h.type === 'test' && h.due === K.addDays(today, 1));
      const next = tests.length ? `📝 Test tomorrow: ${tests.map(h => h.subject || h.title).join(', ')}` : ag.length ? ag.slice(0, 2).map(x => x.title).join(' · ') : '';
      K.native.setWidget(JSON.stringify({ alarm: nx ? `⏰ ${when}${K.hm(tt)} · ${nx.a.label || 'Alarm'}` : '⏰ No alarm set', bus, next, stepGoal: K.stepGoal(), eggs: K.eggWatch() }));
    } } catch {}
    const rem = K.reminders().filter(r => r.at > now && !/^(alarm|clockset):/.test(r.id)).sort((a, b) => a.at - b.at).slice(0, 80)
      .map(r => ({ id: r.id, at: r.at, title: r.title, body: r.body, url: new URL(r.url || K.root, location.href).href }));
    try { K.native.setReminders(JSON.stringify(rem)); } catch {}
  };
  if (K.native) {
    let t = 0; K.syncNativeSoon = () => { clearTimeout(t); t = setTimeout(K.syncNative, 1500); };
    for (const c of [K.alarms, K.tasks, K.homework, K.events, K.habits, K.countdowns]) for (const fn of ['upsert', 'remove']) { const o = c[fn]; c[fn] = (...x) => { const r = o.apply(c, x); K.syncNativeSoon(); return r; }; }
    const pm = K.planMorning; K.planMorning = async (...x) => { const r = await pm(...x); K.syncNativeSoon(); return r; };
    setTimeout(K.syncNative, 3000); setInterval(K.syncNative, 15 * 60000);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') K.syncNativeSoon(); });
  } else K.syncNativeSoon = () => {};
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') K.checkReminders(); });
})();
