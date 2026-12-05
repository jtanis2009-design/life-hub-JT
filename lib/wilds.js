/* Wilds: Uquna roams the FAL-125 worlds on its own, 24/7.
   Nothing has to stay open: every time any Uquna page opens, Wilds.run() plays every minute that passed
   since the last time (up to 7 days), with a random number seeded by the minute, so two devices get the same result.
   Saved as "hub.wilds" (so it goes along with cloud sync). Needs wilds/data.js (window.WILDS_DATA). */
(function () {
  if (window.Wilds) return;
  const KEY = 'hub.wilds', STEP = 60000, MAX = 7 * 24 * 60;
  const get = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };
  const put = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); localStorage.setItem('hub.changedAt', String(Date.now())); } catch (e) {} };
  const D = () => window.WILDS_DATA || { worlds: [], roster: [], hero: { s: [158, 11, 11, 6] } };
  const byKey = k => D().roster.find(c => c.k === k);

  /* seeded random: mulberry32 */
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const hashStr = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

  const RARITY = ['Common', 'Uncommon', 'Rare', 'Legendary'], RW = [50, 30, 15, 5], CATCH = [0.6, 0.42, 0.25, 0.1];
  const CELL_PRICE = 15, BERRY_PRICE = 25;
  /* upgrades bought in the shop: lure = more encounters, cell = better catch chance */
  const UPS = { lure: { n: 'Scent lure', d: 'More creatures come out of the grass', max: 8 }, cell: { n: 'Reinforced cells', d: '+15% catch chance per level', max: 8 } };
  const upCost = (st, k) => Math.round(120 * Math.pow(2.2, (st.up && st.up[k]) || 0));
  const xpNeed = l => Math.round(25 * Math.pow(l, 1.75));
  const worldLvl = w => w * 8 + 1;                      /* hero level needed to go in */
  const power = (s, l) => (s[0] / 10 + s[1] + s[2] + s[3]) * (1 + l * 0.12);
  const heroPow = st => power(D().hero.s, st.lvl) * 1.5;   /* Uquna is Containment Level EXTREME */
  const teamPow = st => heroPow(st) + st.team.reduce((a, k) => { const c = byKey(k), m = st.dex[k]; return a + (c && m ? power(c.s, m.lvl) * 0.6 : 0); }, 0);

  function fresh(now) {
    const t = Math.floor(now / STEP) * STEP;
    return { v: 1, seed: (Math.random() * 1e9) | 0, born: now, t, lvl: 1, xp: 0, coins: 30, cells: 5, berries: 1, world: 0, maxWorld: 0,
      up: { lure: 0, cell: 0 }, autoWorld: true, autoBuy: true, catchDupes: false, team: [], dex: {}, rest: 0, log: [{ t: now, m: 'Uquna broke out of containment and walked into the tall grass.' }],
      total: { steps: 0, fights: 0, wins: 0, caught: 0 }, seen: now };
  }
  const load = () => get() || null;

  function addLog(st, t, m, kind) { st.log.unshift({ t, m, k: kind || '' }); if (st.log.length > 150) st.log.length = 150; }
  function gainXp(st, n, t, rep) {
    st.xp += n;
    while (st.xp >= xpNeed(st.lvl)) { st.xp -= xpNeed(st.lvl); st.lvl++; if (rep) rep.levels++; addLog(st, t, `Uquna reached level ${st.lvl}.`, 'lvl');
      const w = D().worlds; if (st.maxWorld + 1 < w.length && st.lvl >= worldLvl(st.maxWorld + 1)) { st.maxWorld++; addLog(st, t, `New world opened: ${w[st.maxWorld]}.`, 'world'); if (st.autoWorld) st.world = st.maxWorld; } }
    for (const k of st.team) { const m = st.dex[k]; if (!m) continue; m.xp = (m.xp || 0) + Math.round(n * 0.8); while (m.xp >= xpNeed(m.lvl)) { m.xp -= xpNeed(m.lvl); m.lvl++; } }
  }
  function pickWild(st, r) {
    const pool = D().roster.filter(c => c.w === st.world); if (!pool.length) return null;
    const tot = pool.reduce((a, c) => a + RW[c.r], 0); let x = r() * tot, c = pool[0];
    for (const p of pool) { x -= RW[p.r]; if (x <= 0) { c = p; break; } }
    return { c, lvl: Math.max(1, Math.round(worldLvl(st.world) * 0.8) + Math.floor(r() * 4) + c.r) };
  }
  function addToDex(st, c, lvl, t) {
    const m = st.dex[c.k];
    if (m) { m.n++; m.xp = (m.xp || 0) + xpNeed(m.lvl) / 2; while (m.xp >= xpNeed(m.lvl)) { m.xp -= xpNeed(m.lvl); m.lvl++; } return false; }
    st.dex[c.k] = { lvl, xp: 0, n: 1, at: t };
    if (st.team.length < 3) st.team.push(c.k);
    else { const weakest = st.team.slice().sort((a, b) => power(byKey(a).s, st.dex[a].lvl) - power(byKey(b).s, st.dex[b].lvl))[0];
      if (st.autoTeam !== false && power(c.s, lvl) > power(byKey(weakest).s, st.dex[weakest].lvl)) st.team[st.team.indexOf(weakest)] = c.k; }
    return true;
  }
  const winChance = (st, w) => { const P = teamPow(st), W = power(w.c.s, w.lvl) * 1.15; return Math.min(0.96, Math.max(0.05, 0.5 + (P - W) / (P + W) * 1.8)); };
  const catchChance = (st, w, hurt) => Math.min(0.95, CATCH[w.c.r] * Math.pow(1.15, (st.up && st.up.cell) || 0) * (1 + (hurt || 0)));

  /* one minute of roaming */
  function step(st, t, rep) {
    st.total.steps++;
    if (st.rest > t) return;
    const r = rng(hashStr(st.seed + ':' + t));
    if (r() > 0.35 + 0.04 * ((st.up && st.up.lure) || 0)) { if (r() < 0.02) { st.coins += 5; rep.coins += 5; } return; }
    const w = pickWild(st, r); if (!w) return;
    st.total.fights++; rep.fights++;
    if (r() < winChance(st, w)) {
      st.total.wins++; rep.wins++;
      const c = 1 + Math.round(w.lvl * 0.35); st.coins += c; rep.coins += c;
      gainXp(st, 4 + w.lvl * 2, t, rep);
      const owned = !!st.dex[w.c.k];
      if (st.cells > 0 && (!owned || st.catchDupes)) {
        st.cells--;
        if (r() < catchChance(st, w)) { st.total.caught++; const isNew = addToDex(st, w.c, w.lvl, t);
          if (isNew) { rep.caught.push(w.c.k); addLog(st, t, `Caught ${w.c.n} (Lv ${w.lvl}, ${RARITY[w.c.r]})!`, 'catch'); } else rep.dupes++; }
        else if (w.c.r >= 2) addLog(st, t, `${w.c.n} broke out of the cell and got away.`, 'miss');
      }
    } else {
      rep.losses++;
      if (st.berries > 0 && w.c.r < 3) { st.berries--; addLog(st, t, `Lost to ${w.c.n}. Ate a berry and kept going.`, 'lose'); }
      else { st.rest = t + 15 * STEP; addLog(st, t, `Lost to ${w.c.n} (Lv ${w.lvl}). Resting for 15 minutes.`, 'lose'); }
    }
    if (st.autoBuy) { while (st.cells < 8 && st.coins >= CELL_PRICE + 10) { st.coins -= CELL_PRICE; st.cells++; } if (st.berries < 2 && st.coins >= BERRY_PRICE + 40) { st.coins -= BERRY_PRICE; st.berries++; } }
  }

  /* play every minute since the last save; returns a report of what happened */
  function run(now) {
    now = now || Date.now();
    let st = load(), isNew = false;
    if (!st) { st = fresh(now); isNew = true; }
    const rep = { from: st.t, steps: 0, fights: 0, wins: 0, losses: 0, caught: [], dupes: 0, levels: 0, coins: 0, lvlFrom: st.lvl, isNew };
    let n = Math.floor((now - st.t) / STEP);
    if (n > MAX) { st.t = now - MAX * STEP; st.t -= st.t % STEP; n = MAX; }
    for (let i = 0; i < n; i++) { st.t += STEP; step(st, st.t, rep); }
    rep.steps = n;
    if (n > 0 || isNew) put(st);
    return { st, rep };
  }

  window.Wilds = { UPS, upCost, KEY, STEP, RARITY, CELL_PRICE, BERRY_PRICE, run, load, save: put, byKey, xpNeed, worldLvl, power, heroPow, teamPow,
    winChance, catchChance, addToDex, gainXp, addLog, pickWild, rng, data: D,
    reset() { localStorage.removeItem(KEY); },
    /* short line for the Today tile */
    summary() { const { st } = run(); const caught = Object.keys(st.dex).length; const resting = st.rest > Date.now();
      return { lvl: st.lvl, caught, total: D().roster.length, world: D().worlds[st.world] || '', resting, last: st.log[0] }; },
  };
})();
