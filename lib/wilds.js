/* Wilds: Uquna roams the FAL-125 worlds on its own, 24/7.
   Nothing has to stay open: every time any Uquna page opens, Wilds.run() plays every minute that passed
   since the last time (up to 7 days), with a random number seeded by the minute, so two devices get the same result.
   Saved as "hub.wilds" (so it goes along with cloud sync). Needs data.js (window.WILDS_DATA).
   v2: squad of 4 next to Uquna, type affinity, speed, bond stars from duplicates, rare Breach variants,
       Containment Registry milestones with permanent bonuses, richer away report. */
(function () {
  if (window.Wilds) return;
  const KEY = 'hub.wilds', STEP = 60000, MAX = 7 * 24 * 60, SQUAD = 4;
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const put = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); localStorage.setItem('hub.changedAt', String(Date.now())); } catch (e) {} };
  const D = () => window.WILDS_DATA || { worlds: [], roster: [], hero: { s: [158, 11, 11, 6] } };
  let keyMap = null;
  const byKey = k => { if (!keyMap) { keyMap = {}; for (const c of D().roster) keyMap[c.k] = c; } return keyMap[k]; };

  /* seeded random: mulberry32 */
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

  const RARITY = ['Common', 'Uncommon', 'Rare', 'Legendary'], RW = [50, 30, 15, 5], CATCH = [0.6, 0.42, 0.25, 0.1];
  const CELL_PRICE = 15, BERRY_PRICE = 25, BREACH_ODDS = 1 / 512;
  const UPS = { lure: { n: 'Scent lure', d: 'More creatures come out of the grass', max: 8 }, cell: { n: 'Reinforced cells', d: '+15% catch chance per level', max: 8 },
    scan: { n: 'Breach scanner', d: '+25% chance to find a Breach variant per level', max: 6 } };
  const upCost = (st, k) => Math.round((k === 'scan' ? 400 : 120) * Math.pow(2.2, (st.up && st.up[k]) || 0));

  /* ---------- type affinity: each type is strong against the next one in the ring ---------- */
  const TYPES = ['Angel', 'Demon', 'Human', 'Machine', 'Virtual', 'Anomaly', 'Cosmic', 'Hybrid', 'Animalistic'];
  const TYPE_ICON = { Angel: '🪽', Demon: '😈', Human: '🧍', Machine: '⚙️', Virtual: '💾', Anomaly: '❓', Cosmic: '🌌', Hybrid: '🧬', Animalistic: '🐾' };
  const typeMult = (a, d) => { const i = TYPES.indexOf(a), j = TYPES.indexOf(d); if (i < 0 || j < 0) return 1; if ((i + 1) % 9 === j) return 1.25; if ((j + 1) % 9 === i) return 0.8; return 1; };
  const beats = t => TYPES[(TYPES.indexOf(t) + 1) % 9], weakTo = t => TYPES[(TYPES.indexOf(t) + 8) % 9];
  const HERO_TYPE = 'Animalistic';

  /* ---------- bond stars: duplicates make the one you have stronger ---------- */
  const stars = n => n >= 2 ? Math.min(5, Math.floor(Math.log2(n))) : 0;
  const nextStarAt = n => n >= 32 ? null : Math.pow(2, stars(n) + 1);

  /* ---------- Containment Registry: milestones from the collection, each with a permanent bonus ---------- */
  function badges(st) {
    const R = D().roster, W = D().worlds, out = [], caught = Object.keys(st.dex).length;
    for (const n of [10, 25, 50, 100, R.length]) out.push({ id: 'c' + n, name: n === R.length ? 'Full Registry' : `${n} contained`, goal: `Catch ${n} different creatures`, have: Math.min(caught, n), need: n, bonus: '+3% squad power', pow: 0.03 });
    W.forEach((w, i) => { const pool = R.filter(c => c.w === i), got = pool.filter(c => st.dex[c.k]).length;
      out.push({ id: 'w' + i + 'h', name: `${w}: half`, goal: `Catch half of ${w}`, have: Math.min(got, Math.ceil(pool.length / 2)), need: Math.ceil(pool.length / 2), bonus: '+4% coins', coin: 0.04, world: i });
      out.push({ id: 'w' + i + 'f', name: `${w}: cleared`, goal: `Catch all ${pool.length} in ${w}`, have: got, need: pool.length, bonus: '+5% catch chance', cat: 0.05, world: i }); });
    const br = Object.values(st.dex).reduce((a, m) => a + (m.breach ? 1 : 0), 0);
    for (const n of [1, 5, 15]) out.push({ id: 'b' + n, name: `Breach hunter ${n}`, goal: `Catch ${n} Breach variant${n > 1 ? 's' : ''}`, have: Math.min(br, n), need: n, bonus: '+10% Breach chance', brc: 0.1 });
    out.forEach(b => b.done = b.have >= b.need);
    return out;
  }
  let bonusCache = { sig: '', v: null };
  function bonus(st) {
    const sig = Object.keys(st.dex).length + ':' + Object.values(st.dex).reduce((a, m) => a + (m.breach ? 1 : 0), 0);
    if (bonusCache.sig === sig && bonusCache.st === st) return bonusCache.v;
    const v = { pow: 1, coin: 1, cat: 1, brc: 1, done: 0 };
    for (const b of badges(st)) if (b.done) { v.done++; v.pow += b.pow || 0; v.coin += b.coin || 0; v.cat += b.cat || 0; v.brc += b.brc || 0; }
    bonusCache = { sig, st, v }; return v;
  }

  const xpNeed = l => Math.round(25 * Math.pow(l, 1.75));
  const worldLvl = w => w * 8 + 1;                      /* hero level needed to go in */
  const power = (s, l) => (s[0] / 10 + s[1] + s[2] + s[3]) * (1 + l * 0.12);
  const heroPow = st => power(D().hero.s, st.lvl) * 1.75;   /* Uquna is Containment Level EXTREME */
  const memberPow = (st, k) => { const c = byKey(k), m = st.dex[k]; return c && m ? power(c.s, m.lvl) * (1 + 0.06 * stars(m.n)) * (m.breach ? 1.1 : 1) : 0; };
  /* squad power against one wild type (no type = neutral) */
  function teamPow(st, wildType) {
    let p = heroPow(st) * (wildType ? typeMult(HERO_TYPE, wildType) : 1);
    for (const k of st.team) { const c = byKey(k); if (c) p += memberPow(st, k) * 0.5 * (wildType ? typeMult(c.t, wildType) : 1); }
    return p * bonus(st).pow;
  }
  const squadSpd = st => { const sp = [D().hero.s[3]].concat(st.team.map(k => (byKey(k) || { s: [0, 0, 0, 6] }).s[3])); return sp.reduce((a, b) => a + b, 0) / sp.length; };

  function fresh(now) {
    const t = Math.floor(now / STEP) * STEP;
    return { v: 2, seed: (Math.random() * 1e9) | 0, born: now, t, lvl: 1, xp: 0, coins: 30, cells: 5, berries: 1, world: 0, maxWorld: 0,
      up: { lure: 0, cell: 0, scan: 0 }, autoWorld: true, autoBuy: true, catchDupes: true, team: [], dex: {}, rest: 0,
      log: [{ t: now, m: 'Uquna broke out of containment and walked into the tall grass.' }],
      total: { steps: 0, fights: 0, wins: 0, caught: 0, breach: 0 }, seen: now };
  }
  function migrate(st) {
    if (!st) return st;
    if ((st.v || 1) < 2) { st.v = 2; st.up = Object.assign({ lure: 0, cell: 0, scan: 0 }, st.up || {}); st.total.breach = st.total.breach || 0;
      if (st.catchDupes === false) st.catchDupes = true;   /* duplicates now give bond stars */
      addLog(st, Date.now(), 'Wilds got bigger: your squad has 4 slots now, plus type affinity, bond stars, Breach variants and the Registry.', 'world'); }
    st.team = (st.team || []).filter(k => st.dex[k]).slice(0, SQUAD);
    return st;
  }
  const load = () => migrate(get());

  function addLog(st, t, m, kind) { st.log.unshift({ t, m, k: kind || '' }); if (st.log.length > 150) st.log.length = 150; }
  function gainXp(st, n, t, rep) {
    st.xp += n;
    while (st.xp >= xpNeed(st.lvl)) { st.xp -= xpNeed(st.lvl); st.lvl++; if (rep) rep.levels++; addLog(st, t, `Uquna reached level ${st.lvl}.`, 'lvl');
      const w = D().worlds; if (st.maxWorld + 1 < w.length && st.lvl >= worldLvl(st.maxWorld + 1)) { st.maxWorld++; if (rep) rep.worlds.push(st.maxWorld); addLog(st, t, `New world opened: ${w[st.maxWorld]}.`, 'world'); if (st.autoWorld) st.world = st.maxWorld; } }
    for (const k of st.team) { const m = st.dex[k]; if (!m) continue; m.xp = (m.xp || 0) + Math.round(n * 0.8); while (m.xp >= xpNeed(m.lvl)) { m.xp -= xpNeed(m.lvl); m.lvl++; } }
  }
  function pickWild(st, r) {
    const pool = D().roster.filter(c => c.w === st.world); if (!pool.length) return null;
    const tot = pool.reduce((a, c) => a + RW[c.r], 0); let x = r() * tot, c = pool[0];
    for (const p of pool) { x -= RW[p.r]; if (x <= 0) { c = p; break; } }
    return { c, lvl: Math.max(1, Math.round(worldLvl(st.world) * 0.8) + Math.floor(r() * 4) + c.r) };
  }
  const breachChance = st => BREACH_ODDS * (1 + 0.25 * ((st.up && st.up.scan) || 0)) * bonus(st).brc;
  /* returns 'new' | 'dupe' and gives bond stars / Breach */
  function addToDex(st, c, lvl, t, breach) {
    const m = st.dex[c.k];
    if (m) { const before = stars(m.n); m.n++; m.xp = (m.xp || 0) + xpNeed(m.lvl) / 2; while (m.xp >= xpNeed(m.lvl)) { m.xp -= xpNeed(m.lvl); m.lvl++; }
      if (breach) m.breach = (m.breach || 0) + 1;
      if (stars(m.n) > before) addLog(st, t, `${c.n} reached ${'★'.repeat(stars(m.n))} bond (${m.n} caught).`, 'lvl');
      return 'dupe'; }
    st.dex[c.k] = { lvl, xp: 0, n: 1, at: t, breach: breach ? 1 : 0 };
    if (st.team.length < SQUAD) st.team.push(c.k);
    else if (st.autoTeam !== false) { const weakest = st.team.slice().sort((a, b) => memberPow(st, a) - memberPow(st, b))[0];
      if (power(c.s, lvl) > memberPow(st, weakest) * 1.15) st.team[st.team.indexOf(weakest)] = c.k; }
    return 'new';
  }
  function winChance(st, w) {
    const P = teamPow(st, w.c.t) * (squadSpd(st) >= w.c.s[3] ? 1.08 : 0.95), W = power(w.c.s, w.lvl) * 1.15 * (w.breach ? 1.3 : 1);
    return Math.min(0.96, Math.max(0.05, 0.5 + (P - W) / (P + W) * 1.8));
  }
  const catchChance = (st, w, hurt) => Math.min(0.95, CATCH[w.c.r] * Math.pow(1.15, (st.up && st.up.cell) || 0) * bonus(st).cat * (w.breach ? 1.5 : 1) * (1 + (hurt || 0)));

  /* one minute of roaming */
  function step(st, t, rep) {
    st.total.steps++;
    if (st.rest > t) return;
    const r = rng(hashStr(st.seed + ':' + t));
    if (r() > 0.35 + 0.04 * ((st.up && st.up.lure) || 0)) { if (r() < 0.02) { st.coins += 5; rep.coins += 5; } return; }
    const w = pickWild(st, r); if (!w) return;
    w.breach = rng(hashStr(st.seed + ':b:' + t))() < breachChance(st);   /* own seed, so older rolls stay the same */
    st.total.fights++; rep.fights++;
    if (r() < winChance(st, w)) {
      st.total.wins++; rep.wins++;
      const c = Math.round((2 + Math.round(w.lvl * 0.45)) * bonus(st).coin); st.coins += c; rep.coins += c;
      gainXp(st, 4 + w.lvl * 2, t, rep);
      const owned = !!st.dex[w.c.k], badgesBefore = bonus(st).done;
      if (st.cells > 0 && (!owned || w.breach || (st.catchDupes && st.cells > 5 && (t / STEP) % 3 === 0))) {
        st.cells--;
        if (r() < catchChance(st, w)) { st.total.caught++; const res = addToDex(st, w.c, w.lvl, t, w.breach);
          if (w.breach) { st.total.breach++; rep.breaches.push(w.c.k); addLog(st, t, `⚠ BREACH! Caught a Breach ${w.c.n} (Lv ${w.lvl})!`, 'breach'); }
          if (res === 'new') { rep.caught.push(w.c.k); if (!w.breach) addLog(st, t, `Caught ${w.c.n} (Lv ${w.lvl}, ${RARITY[w.c.r]})!`, 'catch'); } else rep.dupes++;
          const after = bonus(st).done; if (after > badgesBefore) { const nb = badges(st).filter(b => b.done).slice(-1)[0]; rep.badges += after - badgesBefore; addLog(st, t, `Registry milestone: ${nb ? nb.name : 'new badge'}.`, 'world'); }
          if (!rep.best || w.breach > !!rep.best.breach || (w.breach === !!rep.best.breach && w.c.r > rep.best.r)) rep.best = { k: w.c.k, r: w.c.r, breach: w.breach, lvl: w.lvl, isNew: res === 'new' }; }
        else { if (w.c.r >= 2 || w.breach) { addLog(st, t, `${w.breach ? 'Breach ' : ''}${w.c.n} broke out of the cell and got away.`, 'miss'); rep.close.push(w.c.k); } }
      }
    } else {
      rep.losses++;
      if (st.berries > 0 && w.c.r < 3) { st.berries--; addLog(st, t, `Lost to ${w.c.n}. Ate a berry and kept going.`, 'lose'); }
      else { st.rest = t + 15 * STEP; addLog(st, t, `Lost to ${w.c.n} (Lv ${w.lvl}). Resting for 15 minutes.`, 'lose'); }
    }
    if (st.autoBuy) { while (st.cells < 8 && st.coins >= CELL_PRICE + 30) { st.coins -= CELL_PRICE; st.cells++; } if (st.berries < 2 && st.coins >= BERRY_PRICE + 40) { st.coins -= BERRY_PRICE; st.berries++; } }
  }

  /* play every minute since the last save; returns a report of what happened */
  function run(now) {
    now = now || Date.now();
    const raw = localStorage.getItem(KEY);
    let st = load(), isNew = false;
    if (!st) { st = fresh(now); isNew = true; }
    const rep = { from: st.t, steps: 0, fights: 0, wins: 0, losses: 0, caught: [], breaches: [], close: [], dupes: 0, levels: 0, coins: 0, badges: 0, worlds: [], best: null, lvlFrom: st.lvl, isNew };
    let n = Math.floor((now - st.t) / STEP);
    if (n > MAX) { st.t = now - MAX * STEP; st.t -= st.t % STEP; n = MAX; }
    for (let i = 0; i < n; i++) { st.t += STEP; step(st, st.t, rep); }
    rep.steps = n;
    if (isNew || n > 0 || JSON.stringify(st) !== raw) put(st);
    return { st, rep };
  }
  /* the nearest thing to aim for, for the away report and Today card */
  function nextGoal(st) {
    const W = D().worlds;
    if (st.maxWorld + 1 < W.length) { const need = worldLvl(st.maxWorld + 1); return { text: `${W[st.maxWorld + 1]} opens at Lv ${need}`, pct: Math.min(1, (st.lvl - 1 + st.xp / xpNeed(st.lvl)) / (need - 1)) }; }
    const b = badges(st).filter(x => !x.done).sort((a, c) => c.have / c.need - a.have / a.need)[0];
    return b ? { text: `${b.goal} (${b.have}/${b.need})`, pct: b.have / b.need } : { text: 'Everything contained!', pct: 1 };
  }

  window.Wilds = { KEY, STEP, SQUAD, RARITY, CELL_PRICE, BERRY_PRICE, UPS, upCost, TYPES, TYPE_ICON, HERO_TYPE, typeMult, beats, weakTo, stars, nextStarAt,
    badges, bonus, breachChance, run, load, save: put, byKey, xpNeed, worldLvl, power, heroPow, memberPow, teamPow, squadSpd,
    winChance, catchChance, addToDex, gainXp, addLog, pickWild, rng, nextGoal, data: D,
    reset() { localStorage.removeItem(KEY); },
    /* short line for the Today tile */
    summary() { const { st } = run(); const caught = Object.keys(st.dex).length; const resting = st.rest > Date.now();
      return { lvl: st.lvl, caught, total: D().roster.length, world: D().worlds[st.world] || '', resting, last: st.log[0], goal: nextGoal(st), team: st.team.slice() }; },
  };
})();
