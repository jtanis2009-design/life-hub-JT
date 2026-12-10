/* Wilds: Uquna roams the FAL-125 worlds on its own, 24/7.
   Nothing has to stay open: every time any Uquna page opens, Wilds.run() plays every minute that passed
   since the last time (up to 7 days), with a random number seeded by the minute, so two devices get the same result.
   Saved as "hub.wilds" (so it goes along with cloud sync). Needs data.js (window.WILDS_DATA).
   v2: squad of 4 next to Uquna, type affinity, speed, bond stars from duplicates, rare Breach variants,
       Containment Registry milestones with permanent bonuses, richer away report.
   v3: Field focus, Recon Sweeps (missions for creatures not in the squad), daily Incident Reports and a
       check-in calendar, Warden fights and Clearance Levels, and date-based Containment Breach days.
   v4: seasonal festivals (Frostbreach in December: frost shards, advent doors, Frostbitten looks, shard exchange),
       Ascension (spend duplicate essence and coins to raise a creature's tier), and The Experimental Ringer,
       a roguelike climb with one creature, boons every floor and a daily same-seed run.
   v5: squad abilities (each creature's build gives the squad a bonus, slot 1 leads and doubles it), Re-containment
       (optional prestige with Containment Seals), a Buddy that finds items and gains hearts, and Rush charges.
   New random rolls always use their own seed (":b:", ":v:", ":w:", ":f:", sweep id) so older minutes replay the same. */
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
  /* ✨ Second forms: only a few characters have one. They awaken at a level and a bond, by your choice, for good. */
  const EVO = {
    hole: { n: 'Devil Form', lvl: 35, star: 2, img: 'hole_devil.webp', t: 'Demon', s: [132, 19, 9, 11], why: 'The holes stop scaring him. He becomes them.',
      mv: ['Pocket Dimension', 'The holes open and swallow the target into a pocket dimension. 1.9x, ignores DEF, and Marks it.'] },
    lycion: { n: 'Rage Form', lvl: 30, star: 2, img: 'lycion_rage.webp', t: 'Demon', s: [150, 17, 8, 10], why: 'The mask comes off, and it never goes back on.',
      mv: ['Unmasked', 'The mask comes off and the jaws open. 2.1x, and +20% ATK for 3 turns.'] },
    velara: { n: 'Sinner Form', lvl: 40, star: 2, img: 'velara_sinner.webp', t: 'Demon', s: [178, 13, 14, 7], why: 'Her body gives out and the Sinner takes over for good.',
      mv: ["Sinner's Judgment", 'Charges up and brings the blood down. 1.8x, and executes a target under 35% HP.'] },
    shatter: { n: 'Active Form', lvl: 30, star: 2, img: 'shatter_active.webp', t: 'Cosmic', s: [126, 19, 8, 9], why: 'His back breaks open into a living black hole.',
      mv: ['Event Horizon', 'His back opens and pulls the target in. 1.7x, stuns it, and he heals for 25% of the damage dealt.'] },
  };
  const evoOf = (st, k) => st.dex[k] && st.dex[k].evo && EVO[k] ? EVO[k] : null;
  /* the creature as it is now in your save: its second form changes stats, type and look */
  const formOf = (st, k) => { const c = byKey(k), e = c && evoOf(st, k); return e ? Object.assign({}, c, { s: e.s, t: e.t, img: e.img, form: e.n }) : c; };
  const canEvolve = (st, k) => { const e = EVO[k], m = st.dex[k]; return !!(e && m && !m.evo && m.lvl >= e.lvl && stars(m.n) >= e.star); };
  function evolve(st, k, t) { if (!canEvolve(st, k)) return false; st.dex[k].evo = 1; addLog(st, t || Date.now(), `✨ ${byKey(k).n} awakened its ${EVO[k].n}!`, 'catch'); return true; }
  const memberPow = (st, k) => { const c = formOf(st, k), m = st.dex[k]; return c && m ? power(c.s, m.lvl) * (1 + 0.06 * stars(m.n)) * (m.breach ? 1.1 : 1) * (1 + ASC_POW * (m.asc || 0)) * (m.frost ? 1.03 : 1) * (m.shiny ? 1.05 : 1) : 0; };

  /* ---------- squad abilities: each creature's build gives the squad a bonus; slot 1 is the leader and doubles its own ---------- */
  const TRAITS = { pow: { d: v => `+${v}% squad power` }, xp: { d: v => `+${v}% XP` }, coin: { d: v => `+${v}% coins` }, catch: { d: v => `+${v}% catch chance` },
    guard: { d: v => `+${v}% chance to win close fights` }, rest: { d: v => `rests ${v}% shorter` }, warden: { d: v => `+${v}% power against Wardens` }, breach: { d: v => `+${v}% Breach chance` } };
  const BUILD = { Burst: ['pow', 6], Bruiser: ['pow', 5], Duelist: ['pow', 6], Charger: ['pow', 5], Sweeper: ['pow', 5], Bomber: ['pow', 6], Retaliator: ['guard', 3],
    Execute: ['warden', 15], Hunter: ['catch', 10], Medic: ['rest', 25], Regenerator: ['rest', 20], Protector: ['guard', 3], Guardian: ['guard', 3], Warden: ['warden', 12],
    Controller: ['catch', 7], Disruptor: ['catch', 6], Debuffer: ['catch', 6], Plague: ['breach', 15], Leech: ['coin', 10], Amplifier: ['xp', 10] };
  const traitOf = c => { const b = BUILD[c && c.b] || ['pow', 4]; return { kind: b[0], v: b[1], build: (c && c.b) || 'Bruiser', name: (c && c.a) || '' }; };
  const traitText = (c, lead) => { const t = traitOf(c); return TRAITS[t.kind].d(t.v * (lead ? 2 : 1)); };
  let traitCache = { sig: '', v: null };
  function squadTraits(st) {
    const sig = (st.team || []).join();
    if (traitCache.sig === sig && traitCache.v) return traitCache.v;
    const v = { pow: 0, xp: 0, coin: 0, catch: 0, guard: 0, rest: 0, warden: 0, breach: 0 };
    const h = traitOf(D().hero); v[h.kind] += h.v;   /* Uquna's own: Monochrome Hell */
    (st.team || []).forEach((k, i) => { const t = traitOf(byKey(k)); v[t.kind] += t.v * (i === 0 ? 2 : 1); });
    v.rest = Math.min(70, v.rest); traitCache = { sig, v }; return v;
  }

  /* ---------- Re-containment: start over from world 1, keep the Registry, earn a Containment Seal ---------- */
  const seals = st => st.seals || 0;
  const sealBonus = st => ({ xp: 0.25 * seals(st), coin: 0.1 * seals(st), pow: 0.05 * seals(st) });
  const canRecontain = st => st.maxWorld >= D().worlds.length - 1 && st.lvl >= worldLvl(D().worlds.length - 1);
  function recontain(st, now) {
    if (!canRecontain(st)) return false;
    settleSweeps(st, now, null);
    st.seals = seals(st) + 1; st.lvl = 1; st.xp = 0; st.world = 0; st.maxWorld = 0; st.clear = {}; st.wmeter = {}; st.rest = 0;
    st.coins = Math.round(st.coins * 0.1) + 30; st.cells = Math.max(st.cells, 10);
    addLog(st, now, `♻️ Re-containment! Uquna went back to the Containment Facility with Seal ${st.seals}: +${st.seals * 25}% XP, +${st.seals * 10}% coins, +${st.seals * 5}% power for good. Your Registry stays.`, 'world');
    return true;
  }

  /* ---------- Buddy: one creature walks beside Uquna, gains hearts and finds things ---------- */
  const BUDDY_TIERS = [[0, 'Buddy'], [5, 'Good Buddy'], [20, 'Great Buddy'], [60, 'Ultra Buddy'], [150, 'Best Buddy']];
  const buddyTier = st => { const h = (st.bud && st.bud.hearts) || 0; let i = 0; BUDDY_TIERS.forEach((x, j) => { if (h >= x[0]) i = j; }); return i; };
  function addHearts(st, n, t, why) { if (!st.bud || !st.dex[st.bud.k]) return; const before = buddyTier(st); st.bud.hearts = (st.bud.hearts || 0) + n;
    const after = buddyTier(st); if (after > before) addLog(st, t, `💞 ${byKey(st.bud.k).n} is now your ${BUDDY_TIERS[after][1]}${why ? ' (' + why + ')' : ''}.`, 'catch'); }
  function setBuddy(st, k) { if (!st.dex[k]) return false; if (st.bud && st.bud.k === k) return true; st.bud = { k, hearts: 0, found: 0 }; return true; }
  function buddyFind(st, t, rep) {
    if (!st.bud || !st.dex[st.bud.k]) return; const r = rng(hashStr(st.seed + ':bd:' + t)), tier = buddyTier(st);
    if (r() > 0.025 + tier * 0.006) return;
    const x = r(), m = 1 + tier; let what;
    if (x < 0.45) { const c = 10 * m; st.coins += c; what = `${c} coins`; if (rep) rep.coins += c; }
    else if (x < 0.75) { st.cells += m; what = `${m} cell${m > 1 ? 's' : ''}`; }
    else if (x < 0.92) { st.berries += 1; what = 'a berry'; }
    else { const d = st.dex[st.bud.k]; d.n++; what = 'a lost copy of itself (+1 bond)'; }
    st.bud.found = (st.bud.found || 0) + 1; if (rep) rep.buddy = (rep.buddy || 0) + 1;
    if (st.bud.found % 5 === 1) addLog(st, t, `🎒 ${byKey(st.bud.k).n} found ${what}.`, '');
    if (r() < 0.08) addHearts(st, 1, t);
  }

  /* ---------- Rush: burn a charge to fight 25 encounters right now ---------- */
  const RUSH_MAX = 2, RUSH_EVERY = 45 * 60000, RUSH_SIZE = 25;
  function rushCharges(st, now) { st.rush = st.rush || { n: RUSH_MAX, t: now }; while (st.rush.n < RUSH_MAX && now - st.rush.t >= RUSH_EVERY) { st.rush.n++; st.rush.t += RUSH_EVERY; } if (st.rush.n >= RUSH_MAX) st.rush.t = now; return st.rush.n; }
  function rush(st, now) {
    if (clearance(st) < 1 || st.rest > now || rushCharges(st, now) < 1) return null;
    if (st.rush.n === RUSH_MAX) st.rush.t = now; st.rush.n--;
    const rep = { fights: 0, wins: 0, losses: 0, caught: [], breaches: [], close: [], dupes: 0, levels: 0, coins: 0, badges: 0, worlds: [], best: null, found: 0, wardens: [], sweeps: [] };
    for (let i = 1; i <= RUSH_SIZE && st.rest <= now; i++) step(st, now + i, rep, true);
    addLog(st, now, `⚡ Rush: ${rep.fights} fights, ${rep.wins} won, ${rep.caught.length} new catch${rep.caught.length === 1 ? '' : 'es'}.`, 'world');
    return rep;
  }

  /* ---------- Ascension: every duplicate leaves essence; spend it with coins to raise a creature's tier ---------- */
  const ASC_POW = 0.15, ASC = [{ ess: 3, lvl: 15, coins: 400 }, { ess: 7, lvl: 30, coins: 2000 }, { ess: 15, lvl: 50, coins: 8000 }];
  const ASC_NAME = ['', 'Ascended I', 'Ascended II', 'Ascended III'];
  const essence = m => Math.max(0, (m.n - 1) - (m.ess || 0));
  function ascCost(st, k) { const m = st.dex[k], c = byKey(k); if (!m || !c) return null; const a = m.asc || 0; if (a >= ASC.length) return null;
    const x = ASC[a]; return { ess: x.ess, lvl: x.lvl, coins: Math.round(x.coins * (1 + c.r * 0.5)), ok: essence(m) >= x.ess && m.lvl >= x.lvl && st.coins >= Math.round(x.coins * (1 + c.r * 0.5)) }; }
  function ascend(st, k, t) { const cost = ascCost(st, k); if (!cost || !cost.ok) return false; const m = st.dex[k];
    m.ess = (m.ess || 0) + cost.ess; st.coins -= cost.coins; m.asc = (m.asc || 0) + 1; addLog(st, t || Date.now(), `✨ ${byKey(k).n} became ${ASC_NAME[m.asc]} (+${Math.round(ASC_POW * 100 * m.asc)}% power).`, 'catch'); return true; }

  /* ---------- seasonal festivals ---------- */
  const FESTIVALS = [{ id: 'frost', n: 'Frostbreach', i: '❄️', from: '12-01', to: '01-06',
    d: 'The facility\'s cooling failed and the worlds froze over. Wins drop frost shards, a new door opens every day until the 25th, and some creatures turn up Frostbitten.' }];
  function festivalOn(t) { const d = ymd(t), md = d.slice(5); for (const f of FESTIVALS) { const inR = f.from <= f.to ? md >= f.from && md <= f.to : md >= f.from || md <= f.to;
      if (inR) { const y = +d.slice(0, 4) - (f.from > f.to && md <= f.to ? 1 : 0); return Object.assign({ key: f.id + y, year: y }, f); } } return null; }
  function festState(st, f) { if (!f) return null; if (!st.fest || st.fest.key !== f.key) st.fest = { key: f.key, shards: 0, doors: [], frostCaught: 0, buff: 0, title: false, total: 0 }; return st.fest; }
  const FROST_ODDS = 1 / 30;
  /* 🌨 one 2-hour blizzard a day during Frostbreach: 3× Frostbitten, 2× shards */
  const blizzardHour = day => 8 + hashStr('bz:' + day) % 13;
  const blizzard = t => { const f = festivalOn(t); if (!f || f.id !== 'frost') return false; const h = new Date(t).getHours(), b = blizzardHour(ymd(t)); return h >= b && h < b + 2; };
  const ITEM_IDS = ['charm', 'band', 'patch', 'shell', 'fang', 'strap', 'tag'];
  function frozenEgg(st, opts) {
    st.eggs = st.eggs || []; if (st.eggs.length >= 9) return false;
    const pool = D().roster.filter(c => c.w <= Math.max(st.maxWorld || 0, 1)), r = Math.random(), rar = r < 0.45 ? 0 : r < 0.78 ? 1 : r < 0.95 ? 2 : 3;
    const list = pool.filter(c => c.r === rar), c = (opts && opts.k && byKey(opts.k)) || (list.length ? list : pool)[Math.floor(Math.random() * (list.length || pool.length))];
    const e = Object.assign({ id: Math.random().toString(36).slice(2, 8), k: c.k, need: 3000, have: 0, t: Date.now(), frost: 1, inc: '' }, opts || {}, { k: c.k }); st.eggs.push(e);
    if (window.WB && st.autoInc !== false) { const f = window.WB.freeInc(st); if (f) e.inc = f.id; } return true;
  }
  /* one reward per advent door, 1 to 25 */
  const DOOR = n => n === 25 ? { shards: 50, cells: 10, berries: 5, coins: 1000 } : n % 7 === 0 ? { shards: 20, berries: 2 } : n % 5 === 0 ? { cells: 6, coins: 200 } : n % 2 ? { shards: 8, coins: 60 } : { shards: 5, cells: 3 };
  function openDoor(st, n, now) { const f = festivalOn(now), fs = festState(st, f); if (!fs || f.id !== 'frost') return null;
    const d = ymd(now); if (d.slice(5, 7) !== '12' || +d.slice(8) < n || n < 1 || n > 25 || fs.doors.includes(n)) return null;
    const r = Object.assign({}, DOOR(n)); fs.doors.push(n); fs.shards += r.shards || 0; fs.total += r.shards || 0; st.cells += r.cells || 0; st.berries += r.berries || 0; st.coins += r.coins || 0;
    /* bonus surprises behind some doors (v7) */
    if (n === 25) { if (frozenEgg(st, { shiny: 1, need: 2500 })) r.egg = '✨🥚 a Shiny Frozen egg'; else { fs.shards += 40; r.shards += 40; } }
    else if (n % 4 === 0) { if (frozenEgg(st)) r.egg = '🥚 a Frozen egg'; }
    else if (n % 6 === 3) { const id = ITEM_IDS[n % ITEM_IDS.length]; st.items = st.items || {}; st.items[id] = (st.items[id] || 0) + 1; r.item = id; }
    else if (n % 10 === 1) { fs.lure = Math.max(fs.lure || 0, now) + 6 * 3600000; r.lure = 6; }
    fs.got = fs.got || {}; fs.got[n] = r; return r; }
  const SHARD_SHOP = [{ id: 'cells', n: '5 containment cells', cost: 10 }, { id: 'berries', n: '3 berries', cost: 12 }, { id: 'buff', n: 'Cold snap: ×2 Breach chance for 24 hours', cost: 30 },
    { id: 'frost', n: 'Frostbite one of your creatures (chosen in its card)', cost: 40 }, { id: 'title', n: 'Title: Winter Warden (+5% coins while the festival lasts)', cost: 120 },
    { id: 'lure', n: '✨ Shiny lure: 3× shiny chance for 24 hours', cost: 60 }, { id: 'egg', n: '🥚 Frozen egg: hatches Frostbitten after 3,000 steps', cost: 45 },
    { id: 'paint', n: '🎨 Paint a new look on one of your creatures (chosen in its card)', cost: 35 }, { id: 'hero', n: '🧊 Frozen Uquna: an icy look for Uquna, for good', cost: 150 }];
  function shardBuy(st, id, now, key) { const f = festivalOn(now), fs = festState(st, f), it = SHARD_SHOP.find(x => x.id === id); if (!fs || !it || fs.shards < it.cost) return false;
    if (id === 'title' && fs.title) return false; if (id === 'frost' && (!st.dex[key] || st.dex[key].frost)) return false;
    if (id === 'hero' && st.heroLook === 'frost') return false; if (id === 'egg' && (st.eggs || []).length >= 9) return false;
    if (id === 'paint') { const c = byKey(key), m = st.dex[key]; if (!c || !m) return false; const left = allLooks(c).filter(x => x !== 'sh' && !(m.looks || []).includes(x)); if (!left.length) return false;
      fs.shards -= it.cost; giveLook(st, c, left[Math.floor(Math.random() * left.length)], now, true); addLog(st, now, `🎨 Painted ${c.n}: ${lookName(c, m.skin)}.`, 'catch'); return true; }
    if (id === 'lure') { fs.shards -= it.cost; fs.lure = Math.max(fs.lure || 0, now) + 24 * 3600000; return true; }
    if (id === 'egg') { fs.shards -= it.cost; frozenEgg(st); return true; }
    if (id === 'hero') { fs.shards -= it.cost; st.heroLook = 'frost'; return true; }
    fs.shards -= it.cost; if (id === 'cells') st.cells += 5; else if (id === 'berries') st.berries += 3; else if (id === 'buff') fs.buff = Math.max(fs.buff, now) + 24 * 3600000;
    else if (id === 'frost') { st.dex[key].frost = 1; fs.frostCaught++; } else if (id === 'title') fs.title = true; return true; }
  /* squad power against one wild type (no type = neutral) */
  function teamPow(st, wildType) {
    let p = heroPow(st) * (wildType ? typeMult(HERO_TYPE, wildType) : 1);
    for (const k of st.team) { const c = formOf(st, k); if (c) p += memberPow(st, k) * 0.5 * (wildType ? typeMult(c.t, wildType) : 1); }
    return p * bonus(st).pow * (1 + 0.02 * clearance(st)) * (1 + squadTraits(st).pow / 100) * (1 + sealBonus(st).pow) * (1 + 0.05 * Math.min(3, (st.dir && st.dir.champ) || 0));
  }
  const squadSpd = st => { const sp = [D().hero.s[3]].concat(st.team.map(k => (byKey(k) || { s: [0, 0, 0, 6] }).s[3])); return sp.reduce((a, b) => a + b, 0) / sp.length; };

  function fresh(now) {
    const t = Math.floor(now / STEP) * STEP;
    return { v: 2, seed: (Math.random() * 1e9) | 0, born: now, t, lvl: 1, xp: 0, coins: 30, cells: 5, berries: 1, world: 0, maxWorld: 0,
      up: { lure: 0, cell: 0, scan: 0 }, autoWorld: true, autoBuy: true, catchDupes: true, team: [], dex: {}, rest: 0,
      log: [{ t: now, m: 'Uquna broke out of containment and walked into the tall grass.' }],
      total: { steps: 0, fights: 0, wins: 0, caught: 0, breach: 0, wardens: 0, sweeps: 0, tasks: 0 }, seen: now,
      v3: true, focus: 'hunt', sweeps: [], clear: {}, wmeter: {}, daily: null, checkin: { month: '', days: [], claimed: [] } };
  }
  function migrate(st) {
    if (!st) return st;
    if ((st.v || 1) < 2) { st.v = 2; st.up = Object.assign({ lure: 0, cell: 0, scan: 0 }, st.up || {}); st.total.breach = st.total.breach || 0;
      if (st.catchDupes === false) st.catchDupes = true;   /* duplicates now give bond stars */
      addLog(st, Date.now(), 'Wilds got bigger: your squad has 4 slots now, plus type affinity, bond stars, Breach variants and the Registry.', 'world'); }
    if (!st.v3) { st.v3 = true; st.v = 3; st.focus = st.focus || 'hunt'; st.sweeps = st.sweeps || []; st.clear = st.clear || {}; st.wmeter = st.wmeter || {};
      st.checkin = st.checkin || { month: '', days: [], claimed: [] }; Object.assign(st.total, { wardens: 0, sweeps: 0, tasks: 0 }, st.total);
      for (let i = 0; i < st.maxWorld; i++) st.clear[i] = 1;   /* worlds you already passed count as cleared */
      addLog(st, Date.now(), 'New: Field focus, Recon Sweeps, Incident Reports, Wardens with Clearance Levels and Breach days.', 'world'); }
    const away = new Set((st.sweeps || []).flatMap(x => x.keys));
    st.team = (st.team || []).filter(k => st.dex[k] && !away.has(k)).slice(0, SQUAD);
    return st;
  }
  const load = () => migrate(get());

  function addLog(st, t, m, kind) { st.log.unshift({ t, m, k: kind || '' }); if (st.log.length > 150) st.log.length = 150; }
  function gainXp(st, n, t, rep) {
    st.xp += n;
    while (st.xp >= xpNeed(st.lvl)) { st.xp -= xpNeed(st.lvl); st.lvl++; if (rep) rep.levels++; addLog(st, t, `Uquna reached level ${st.lvl}.`, 'lvl');
      openWorlds(st, t, rep); }
    for (const k of st.team) { const m = st.dex[k]; if (!m) continue; m.xp = (m.xp || 0) + Math.round(n * 0.8); while (m.xp >= xpNeed(m.lvl)) { m.xp -= xpNeed(m.lvl); m.lvl++; } }
  }
  /* ---------- Field focus: one choice for what Uquna does while you're away ---------- */
  const FOCUS = { hunt: { n: 'Hunt', i: '⚔️', d: '+30% XP' }, catch: { n: 'Catch', i: '🧪', d: '+25% catch chance, −15% XP' },
    forage: { n: 'Forage', i: '🌾', d: '+50% coins, sometimes finds cells and berries' }, breach: { n: 'Breach watch', i: '📡', d: '×2 Breach chance, −20% coins', cl: 2 } };
  const focusOf = st => FOCUS[st.focus] ? st.focus : 'hunt';

  /* ---------- local dates ---------- */
  const pad = n => String(n).padStart(2, '0');
  const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

  /* ---------- Containment Breach days: the same event for everyone on a date ---------- */
  function eventFor(day) {
    const d = new Date(day + 'T12:00:00'), dow = d.getDay(), r = rng(hashStr('wilds-event:' + day)), R = D().roster;
    if (dow === 6) return { kind: 'breach', n: 'Breach Saturday', d: 'Breach variants are 3× as common today.', i: '⚠' };
    if (dow === 0) return { kind: 'coins', n: 'Payday Sunday', d: '+50% coins from every win today.', i: '🪙' };
    if (r() < 0.5) { const t = TYPES[Math.floor(r() * TYPES.length)]; return { kind: 'type', type: t, n: `${t} surge`, d: `${TYPE_ICON[t]} ${t}-type creatures show up 3× as often today.`, i: TYPE_ICON[t] }; }
    const c = R[Math.floor(r() * R.length)];
    return { kind: 'visitor', key: c.k, n: `${c.n} got loose`, d: `${c.n} escaped from ${D().worlds[c.w]} and can turn up in every world today (1 in 8 encounters).`, i: '🚨' };
  }

  /* ---------- Wardens: the strongest creature of each world; beat it to raise your Clearance ---------- */
  const WARDEN_EVERY = 40;
  const wardenOf = w => D().roster.filter(c => c.w === w).sort((a, b) => (b.r - a.r) || (power(b.s, 1) - power(a.s, 1)))[0];
  const clearance = st => Object.keys(st.clear || {}).length;
  const CL_PERKS = [[1, 'A 2nd Recon Sweep slot'], [2, 'Breach watch focus'], [3, 'A 3rd Recon Sweep slot'], [4, 'One more Incident reroll a day'], [6, '+10% Recon rewards'], [8, 'A 4th Recon Sweep slot']];
  const sweepSlots = st => 1 + (clearance(st) >= 1) + (clearance(st) >= 3) + (clearance(st) >= 8);

  function openWorlds(st, t, rep) {
    const w = D().worlds;
    while (st.maxWorld + 1 < w.length && st.lvl >= worldLvl(st.maxWorld + 1) && (st.clear || {})[st.maxWorld]) {
      st.maxWorld++; if (rep) rep.worlds.push(st.maxWorld); addLog(st, t, `New world opened: ${w[st.maxWorld]}.`, 'world'); if (st.autoWorld) st.world = st.maxWorld; }
  }
  function pickWild(st, r, t) {
    const pool = D().roster.filter(c => c.w === st.world); if (!pool.length) return null;
    const ev = t ? eventFor(ymd(t)) : null, wt = c => RW[c.r] * (ev && ev.kind === 'type' && c.t === ev.type ? 3 : 1) * (t && window.WB ? window.WB.envWeight(c, t) : 1);
    const tot = pool.reduce((a, c) => a + wt(c), 0); let x = r() * tot, c = pool[0];
    for (const p of pool) { x -= wt(p); if (x <= 0) { c = p; break; } }
    if (ev && ev.kind === 'visitor' && rng(hashStr(st.seed + ':v:' + t))() < 0.125) c = byKey(ev.key) || c;
    return { c, lvl: Math.max(1, Math.round(worldLvl(st.world) * 0.8) + Math.floor(r() * 4) + c.r) };
  }
  const breachChance = (st, t) => BREACH_ODDS * (1 + 0.25 * ((st.up && st.up.scan) || 0)) * bonus(st).brc
    * (focusOf(st) === 'breach' ? 2 : 1) * (t && eventFor(ymd(t)).kind === 'breach' ? 3 : 1) * (t && st.fest && st.fest.buff > t ? 2 : 1) * (1 + squadTraits(st).breach / 100);
  /* ✨ Looks. Shiny: very rare, golden sparkle, +5% power. Variants: the character's own recolours from Story-Oc.
     Skins: its alternate sprites (rarer). Rolled on every catch with its own seed, so older rolls stay the same. */
  const SHINY_ODDS = 1 / 300, VAR_ODDS = 1 / 40, SKIN_ODDS = 1 / 150;
  const lureOn = (st, t) => !!((st.fest && st.fest.lure > (t || Date.now())) || st.lureUntil > (t || Date.now()));
  function rollLook(st, c, r, t) {
    const x = r(), sh = SHINY_ODDS * (lureOn(st, t) ? 3 : 1);
    if (x < sh) return 'sh';
    if (c.sk && x < sh + SKIN_ODDS) return 's:' + Math.floor(r() * c.sk.length);
    if (c.v && x < sh + SKIN_ODDS + VAR_ODDS) return 'v:' + Math.floor(r() * c.v.length);
    return null;
  }
  const lookName = (c, id) => !id ? 'Normal' : id === 'sh' ? 'Shiny' : id === 'br' ? 'Breach' : id === 'fr' ? 'Frostbitten'
    : id[0] === 'v' ? ((c.v || [])[+id.slice(2)] || ['?'])[0] : id[0] === 's' ? ((c.sk || [])[+id.slice(2)] || ['?'])[0] : id;
  /* every look a creature can have (not counting Breach and Frostbitten) */
  const allLooks = c => ['sh'].concat((c.v || []).map((x, i) => 'v:' + i), (c.sk || []).map((x, i) => 's:' + i));
  function giveLook(st, c, id, t, quiet) {
    const m = st.dex[c.k]; if (!m || !id) return false; m.looks = m.looks || [];
    if (id === 'sh') { m.shiny = (m.shiny || 0) + 1; st.total.shiny = (st.total.shiny || 0) + 1; }
    const isNew = !m.looks.includes(id); if (isNew) { m.looks.push(id); m.skin = id; }
    if (!quiet) addLog(st, t, id === 'sh' ? `✨ SHINY! Caught a shiny ${c.n}!` : `🎨 Caught ${c.n} in a rare look: ${lookName(c, id)}${isNew ? '' : ' (again)'}.`, id === 'sh' ? 'breach' : 'catch');
    return isNew;
  }
  /* returns 'new' | 'dupe'. look: undefined = roll one, null = none, or a look id */
  function addToDex(st, c, lvl, t, breach, look) {
    const res = addToDex0(st, c, lvl, t, breach);
    const id = look === undefined ? rollLook(st, c, rng(hashStr(st.seed + ':lk:' + c.k + ':' + t)), t) : look;
    if (id) giveLook(st, c, id, t);
    return res;
  }
  /* gives bond stars / Breach */
  function addToDex0(st, c, lvl, t, breach) {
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
    return Math.min(0.96, Math.max(0.05, 0.5 + (P - W) / (P + W) * 1.8 + squadTraits(st).guard / 100));
  }
  const catchChance = (st, w, hurt) => Math.min(0.95, CATCH[w.c.r] * Math.pow(1.15, (st.up && st.up.cell) || 0) * bonus(st).cat * (w.breach ? 1.5 : 1) * (focusOf(st) === 'catch' ? 1.25 : 1) * (1 + squadTraits(st).catch / 100) * (1 + (hurt || 0)));

  /* one minute of roaming */
  function step(st, t, rep, force) {
    if (!force) st.total.steps++;
    if (st.rest > t) return;
    const r = rng(hashStr(st.seed + ':' + t));
    if (!force) { buddyFind(st, t, rep); if (r() > 0.35 + 0.04 * ((st.up && st.up.lure) || 0)) { if (r() < 0.02) { st.coins += 5; rep.coins += 5; } return; } } else r();
    const day = ymd(t), ev = eventFor(day), foc = focusOf(st);
    ensureDaily(st, t);
    /* Warden: once the meter of this world is full, its Warden steps out instead of a wild creature */
    st.wmeter = st.wmeter || {};
    if (!(st.clear || {})[st.world] && (st.wmeter[st.world] || 0) >= WARDEN_EVERY) { wardenFight(st, t, rep, rng(hashStr(st.seed + ':w:' + t))); return; }
    const w = pickWild(st, r, t); if (!w) return;
    w.breach = rng(hashStr(st.seed + ':b:' + t))() < breachChance(st, t);   /* own seed, so older rolls stay the same */
    st.total.fights++; rep.fights++;
    if (!(st.clear || {})[st.world]) st.wmeter[st.world] = (st.wmeter[st.world] || 0) + 1;
    if (r() < winChance(st, w)) {
      st.total.wins++; rep.wins++;
      const c = Math.round((2 + Math.round(w.lvl * 0.45)) * bonus(st).coin * (foc === 'forage' ? 1.5 : foc === 'breach' ? 0.8 : 1) * (ev.kind === 'coins' ? 1.5 : 1) * (1 + squadTraits(st).coin / 100 + sealBonus(st).coin)); st.coins += c; rep.coins += c;
      gainXp(st, Math.round((4 + w.lvl * 2) * (foc === 'hunt' ? 1.3 : foc === 'catch' ? 0.85 : 1) * (1 + squadTraits(st).xp / 100 + sealBonus(st).xp)), t, rep);
      taskProgress(st, 'win', w, t); taskProgress(st, 'subdue', w, t);
      const fx = festivalOn(t); if (fx) { const fs = festState(st, fx), fr = rng(hashStr(st.seed + ':fx:' + t)); const bz = blizzard(t); if (fr() < 0.06 * (bz ? 2 : 1)) { fs.shards++; fs.total++; rep.shards = (rep.shards || 0) + 1; }
        if (fs.title) { st.coins += Math.round(c * 0.05); } w.frost = fr() < FROST_ODDS * (bz ? 3 : 1); }
      if (foc === 'forage') { const f = rng(hashStr(st.seed + ':f:' + t))(); if (f < 0.04) { st.cells++; rep.found++; } else if (f < 0.06) { st.berries++; rep.found++; } }
      const owned = !!st.dex[w.c.k], badgesBefore = bonus(st).done;
      if (st.cells > 0 && (!owned || w.breach || (st.catchDupes && st.cells > 5 && (t / STEP) % 3 === 0))) {
        st.cells--;
        if (r() < catchChance(st, w)) { st.total.caught++; const res = addToDex(st, w.c, w.lvl, t, w.breach);
          if (w.frost && st.dex[w.c.k] && !st.dex[w.c.k].frost) { st.dex[w.c.k].frost = 1; if (st.fest) st.fest.frostCaught++; addLog(st, t, `❄️ Caught a Frostbitten ${w.c.n}!`, 'breach'); rep.frost = (rep.frost || 0) + 1; } taskProgress(st, 'catch', w, t); taskProgress(st, 'type', w, t);
          if (w.breach) { st.total.breach++; rep.breaches.push(w.c.k); addLog(st, t, `⚠ BREACH! Caught a Breach ${w.c.n} (Lv ${w.lvl})!`, 'breach'); }
          if (res === 'new') { rep.caught.push(w.c.k); if (!w.breach) addLog(st, t, `Caught ${w.c.n} (Lv ${w.lvl}, ${RARITY[w.c.r]})!`, 'catch'); } else rep.dupes++;
          const after = bonus(st).done; if (after > badgesBefore) { const nb = badges(st).filter(b => b.done).slice(-1)[0]; rep.badges += after - badgesBefore; addLog(st, t, `Registry milestone: ${nb ? nb.name : 'new badge'}.`, 'world'); }
          if (!rep.best || w.breach > !!rep.best.breach || (w.breach === !!rep.best.breach && w.c.r > rep.best.r)) rep.best = { k: w.c.k, r: w.c.r, breach: w.breach, lvl: w.lvl, isNew: res === 'new' }; }
        else { if (w.c.r >= 2 || w.breach) { addLog(st, t, `${w.breach ? 'Breach ' : ''}${w.c.n} broke out of the cell and got away.`, 'miss'); rep.close.push(w.c.k); } }
      }
    } else {
      rep.losses++;
      if (st.berries > 0 && w.c.r < 3) { st.berries--; addLog(st, t, `Lost to ${w.c.n}. Ate a berry and kept going.`, 'lose'); }
      else { const mins = Math.max(4, Math.round(15 * (1 - squadTraits(st).rest / 100))); st.rest = t + mins * STEP; addLog(st, t, `Lost to ${w.c.n} (Lv ${w.lvl}). Resting for ${mins} minutes.`, 'lose'); }
    }
    if (st.autoBuy) { while (st.cells < 8 && st.coins >= CELL_PRICE + 30) { st.coins -= CELL_PRICE; st.cells++; } if (st.berries < 2 && st.coins >= BERRY_PRICE + 40) { st.coins -= BERRY_PRICE; st.berries++; } }
  }

  /* play every minute since the last save; returns a report of what happened */
  function run(now) {
    now = now || Date.now();
    const raw = localStorage.getItem(KEY);
    let st = load(), isNew = false;
    if (!st) { st = fresh(now); isNew = true; }
    const rep = { from: st.t, steps: 0, fights: 0, wins: 0, losses: 0, caught: [], breaches: [], close: [], dupes: 0, levels: 0, coins: 0, badges: 0, worlds: [], best: null, lvlFrom: st.lvl, isNew,
      found: 0, wardens: [], sweeps: [], tasksDone: 0 };
    let n = Math.floor((now - st.t) / STEP);
    if (n > MAX) { st.t = now - MAX * STEP; st.t -= st.t % STEP; n = MAX; }
    for (let i = 0; i < n; i++) { st.t += STEP; step(st, st.t, rep); if (st.sweeps && st.sweeps.length && st.sweeps[0].end <= st.t) settleSweeps(st, st.t, rep); }
    settleSweeps(st, st.t, rep); ensureDaily(st, now);
    rep.steps = n;
    if (isNew || n > 0 || JSON.stringify(st) !== raw) put(st);
    return { st, rep };
  }
  /* ---------- Warden fight (auto) ---------- */
  function wardenFight(st, t, rep, r) {
    const c = wardenOf(st.world); if (!c) return;
    const w = { c, lvl: worldLvl(st.world) + 6, warden: true };
    st.total.fights++; rep.fights++;
    const P = teamPow(st, c.t) * (1 + squadTraits(st).warden / 100), Wp = power(c.s, w.lvl) * 1.9, ch = Math.min(0.9, Math.max(0.03, 0.5 + (P - Wp) / (P + Wp) * 1.8));
    if (r() < ch) { wardenWin(st, t, rep); }
    else { st.wmeter[st.world] = WARDEN_EVERY - 15; st.rest = t + 20 * STEP; rep.losses++; addLog(st, t, `Warden ${c.n} of ${D().worlds[st.world]} beat the squad. Uquna rests for 20 min and tries again later.`, 'lose'); }
  }
  function wardenWin(st, t, rep) {
    const c = wardenOf(st.world); st.clear = st.clear || {}; st.clear[st.world] = 1; st.total.wardens = (st.total.wardens || 0) + 1; st.wmeter[st.world] = 0;
    const coins = 50 + worldLvl(st.world) * 10; st.coins += coins; st.cells += 3; if (rep) { rep.coins += coins; rep.wardens.push(c.k); }
    const res = addToDex(st, c, worldLvl(st.world) + 6, t, false, null); if (res === 'new' && rep) rep.caught.push(c.k);
    addLog(st, t, `🛡 Warden ${c.n} of ${D().worlds[st.world]} contained! Clearance Level ${clearance(st)}. +${coins} coins, +3 cells.`, 'catch');
    const perk = CL_PERKS.find(p => p[0] === clearance(st)); if (perk) addLog(st, t, `Clearance ${perk[0]} unlocked: ${perk[1]}.`, 'world');
    openWorlds(st, t, rep);
  }
  const wardenReady = st => !(st.clear || {})[st.world] && (st.wmeter || {})[st.world] >= WARDEN_EVERY;

  /* ---------- Recon Sweeps: creatures not in the squad go on missions ---------- */
  const SWEEP_HOURS = [1, 2, 4, 8];
  function startSweep(st, keys, world, hours, now) {
    keys = keys.filter(k => st.dex[k] && !st.team.includes(k)).slice(0, 3);
    if (!keys.length || (st.sweeps || []).length >= sweepSlots(st) || world > st.maxWorld) return null;
    const start = Math.floor(now / STEP) * STEP, sw = { id: start.toString(36) + keys.join('').slice(0, 6), keys, world, start, end: start + hours * 3600000, h: hours };
    st.sweeps = (st.sweeps || []).concat(sw).sort((a, b) => a.end - b.end); return sw;
  }
  function sweepPreview(st, keys, world, hours) {
    const pw = keys.reduce((a, k) => a + memberPow(st, k), 0), wp = power([120, 12, 9, 9], worldLvl(world));
    const eff = Math.min(1.5, Math.max(0.3, pw / (wp * 2))) * (clearance(st) >= 6 ? 1.1 : 1);
    return { eff, coins: Math.round(hours * (12 + worldLvl(world) * 2) * eff * keys.length) };
  }
  function settleSweeps(st, t, rep) {
    if (!st.sweeps || !st.sweeps.length) return;
    const left = [];
    for (const sw of st.sweeps) {
      if (sw.end > t) { left.push(sw); continue; }
      const r = rng(hashStr(st.seed + ':s:' + sw.id)), pv = sweepPreview(st, sw.keys, sw.world, sw.h), got = { coins: pv.coins, cells: 0, berries: 0, catches: [] };
      for (let h = 0; h < sw.h; h++) { if (r() < 0.35 * pv.eff) got.cells++; if (r() < 0.15) got.berries++;
        if (r() < 0.14 * pv.eff) { const pool = D().roster.filter(c => c.w === sw.world), c = pool[Math.floor(r() * pool.length)]; if (c) { const br = r() < BREACH_ODDS * 4; const res = addToDex(st, c, worldLvl(sw.world), sw.end, br); got.catches.push(c.k); if (res === 'new' && rep) rep.caught.push(c.k); } } }
      st.coins += got.coins; st.cells += got.cells; st.berries += got.berries; st.total.sweeps = (st.total.sweeps || 0) + 1;
      for (const k of sw.keys) { const m = st.dex[k]; if (!m) continue; m.xp = (m.xp || 0) + Math.round(sw.h * 12 * worldLvl(sw.world)); while (m.xp >= xpNeed(m.lvl)) { m.xp -= xpNeed(m.lvl); m.lvl++; } }
      const names = sw.keys.map(k => (byKey(k) || {}).n).join(', ');
      addLog(st, sw.end, `🔭 Recon Sweep in ${D().worlds[sw.world]} is back (${names}): +${got.coins} coins${got.cells ? `, +${got.cells} cells` : ''}${got.berries ? `, +${got.berries} berries` : ''}${got.catches.length ? `, brought back ${got.catches.map(k => byKey(k).n).join(', ')}` : ''}.`, 'world');
      if (rep) { rep.coins += got.coins; rep.sweeps.push({ world: sw.world, keys: sw.keys, got }); }
    }
    st.sweeps = left;
  }

  /* ---------- Incident Reports: 3 tasks a day, seeded from the date ---------- */
  function makeTask(st, r, kind) {
    const worlds = [], types = new Set();
    for (let i = 0; i <= st.maxWorld; i++) worlds.push(i);
    for (const c of D().roster) if (c.w <= st.maxWorld) types.add(c.t);
    const T = [...types], w = worlds[Math.floor(r() * worlds.length)], ty = T[Math.floor(r() * T.length)];
    if (kind === 'subdue') return { kind, world: w, need: 20 + Math.floor(r() * 3) * 10, have: 0 };
    if (kind === 'type') return { kind, type: ty, need: 2 + Math.floor(r() * 2), have: 0 };
    if (kind === 'catch') return { kind, need: 4 + Math.floor(r() * 4), have: 0 };
    return { kind: 'win', need: 60 + Math.floor(r() * 5) * 20, have: 0 };
  }
  const KINDS = ['subdue', 'type', 'catch', 'win'];
  function ensureDaily(st, t) {
    const day = ymd(t); if (st.daily && st.daily.day === day) return;
    const r = rng(hashStr(st.seed + ':d:' + day)), tasks = [];
    while (tasks.length < 3) { const k = KINDS[Math.floor(r() * KINDS.length)]; if (!tasks.some(x => x.kind === k)) tasks.push(makeTask(st, r, k)); }
    st.daily = { day, tasks, rerolls: 0, bonus: false };
  }
  function taskText(x) {
    const W = D().worlds;
    return x.kind === 'subdue' ? `Subdue ${x.need} creatures in ${W[x.world]}` : x.kind === 'type' ? `Contain ${x.need} ${TYPE_ICON[x.type]} ${x.type}-type creatures`
      : x.kind === 'catch' ? `Catch ${x.need} creatures (duplicates count)` : `Win ${x.need} fights`;
  }
  function taskProgress(st, kind, w, t) {
    if (!st.daily || st.daily.day !== ymd(t)) return;
    for (const x of st.daily.tasks) { if (x.kind !== kind || x.have >= x.need) continue;
      if (kind === 'subdue' && st.world !== x.world) continue; if (kind === 'type' && w.c.t !== x.type) continue;
      x.have++; if (x.have >= x.need) addLog(st, t, `📋 Incident Report done: ${taskText(x)}. Claim it in Reports.`, 'world'); }
  }
  const taskReward = x => ({ coins: x.kind === 'win' ? 80 : 60, cells: x.kind === 'catch' || x.kind === 'type' ? 3 : 2 });
  function claimTask(st, i) {
    const x = st.daily && st.daily.tasks[i]; if (!x || x.have < x.need || x.claimed) return null;
    const rw = taskReward(x); x.claimed = true; addHearts(st, 1, Date.now(), 'Incident Report'); st.coins += rw.coins; st.cells += rw.cells; st.total.tasks = (st.total.tasks || 0) + 1;
    if (!st.daily.bonus && st.daily.tasks.every(y => y.claimed)) { st.daily.bonus = true; st.berries += 2; st.coins += 100; rw.bonus = true; }
    return rw;
  }
  const rerollsLeft = st => st.daily ? 1 + (clearance(st) >= 4) - st.daily.rerolls : 0;
  function rerollTask(st, i) {
    const d = st.daily; if (!d || rerollsLeft(st) <= 0 || !d.tasks[i] || d.tasks[i].claimed) return false;
    const r = rng(hashStr(st.seed + ':rr:' + d.day + ':' + d.rerolls)); d.rerolls++;
    const kinds = KINDS.filter(k => !d.tasks.some((x, j) => j !== i && x.kind === k));
    d.tasks[i] = makeTask(st, r, kinds[Math.floor(r() * kinds.length)]); return true;
  }

  /* ---------- check-in calendar: no streak to lose, rewards for days checked in this month ---------- */
  const CHECKIN_GOALS = [[3, { cells: 5 }], [7, { coins: 300 }], [14, { berries: 3, cells: 5 }], [21, { coins: 1000 }], [28, { cells: 15, berries: 5 }]];
  function checkIn(st, now) {
    const day = ymd(now), month = day.slice(0, 7); st.checkin = st.checkin || { month: '', days: [], claimed: [] };
    if (st.checkin.month !== month) st.checkin = { month, days: [], claimed: [] };
    if (st.checkin.days.includes(day)) return null;
    st.checkin.days.push(day); st.coins += 20; st.cells += 1; addHearts(st, 2, now, 'checked in');
    const out = { coins: 20, cells: 1, goals: [] };
    for (const [n, g] of CHECKIN_GOALS) if (st.checkin.days.length >= n && !st.checkin.claimed.includes(n)) { st.checkin.claimed.push(n); st.coins += g.coins || 0; st.cells += g.cells || 0; st.berries += g.berries || 0; out.goals.push([n, g]); }
    return out;
  }

  /* ---------- The Experimental Ringer: a roguelike climb ---------- */
  const BOONS = [
    { id: 'atk', n: 'Sharpened claws', d: '+25% attack' }, { id: 'hp', n: 'Thick hide', d: '+25% max HP and heal that much' }, { id: 'spd', n: 'Adrenaline', d: '+3 speed' },
    { id: 'heal', n: 'Field medic', d: 'Heal 60% of max HP now' }, { id: 'crit', n: 'Lucky strike', d: '+12% chance to hit twice as hard' }, { id: 'leech', n: 'Leech', d: 'Heal 20% of the damage you deal' },
    { id: 'def', n: 'Plating', d: '+30% defence' }, { id: 'wind', n: 'Second wind', d: 'Survive one hit that would knock you out' }, { id: 'boss', n: 'Warden hunter', d: '+35% damage to bosses' },
    { id: 'mimic', n: 'Type mimic', d: 'Your hits are never resisted' }];
  const ringBoss = f => f % 5 === 0;
  function ringStart(st, k, daily, now) {
    const c = byKey(k), m = st.dex[k]; if (!c || !m) return null; st.ring = st.ring || { best: 0, dailyBest: 0, dailyDay: '', runs: 0, marks: [] };
    const day = ymd(now); if (daily && st.ring.dailyDay === day) return null;
    if (daily) { st.ring.dailyDay = day; st.ring.dailyBest = 0; }
    const bonus = 1 + 0.03 * stars(m.n) + 0.05 * (m.asc || 0), hp = Math.round(c.s[0] * 2.4 * bonus);
    st.ring.run = { seed: daily ? hashStr('ringer:' + day) : hashStr(st.seed + ':ring:' + now), k, daily, floor: 1, hp, max: hp, atk: c.s[1] * 1.5 * bonus, def: c.s[2], spd: c.s[3], crit: 0.05, leech: 0, wind: 0, boss: 0, mimic: 0, boons: [], offer: null, last: null, over: false };
    return st.ring.run;
  }
  function ringEnemy(run) {
    const r = rng(hashStr(run.seed + ':e:' + run.floor)), maxR = Math.min(3, Math.floor(run.floor / 6) + (ringBoss(run.floor) ? 1 : 0));
    const pool = D().roster.filter(c => c.r <= maxR), c = pool[Math.floor(r() * pool.length)], lvl = Math.round(3 + run.floor * 1.5), sc = 0.72 * Math.pow(1.085, run.floor), b = ringBoss(run.floor);
    return { c, lvl, boss: b, hp: Math.round(c.s[0] * sc * (b ? 1.6 : 1)), atk: c.s[1] * sc * (b ? 1.2 : 1), def: c.s[2] * sc, spd: c.s[3] };
  }
  function ringFight(st) {
    const run = st.ring && st.ring.run; if (!run || run.over || run.offer) return null;
    const e = ringEnemy(run), r = rng(hashStr(run.seed + ':f:' + run.floor)), c = byKey(run.k), lines = [];
    let ehp = e.hp, round = 0;
    const mine = () => { let m = typeMult(c.t, e.c.t); if (run.mimic && m < 1) m = 1; let d = Math.max(1, run.atk * m * (0.85 + r() * 0.3) - e.def * 0.5) * (e.boss ? 1 + run.boss : 1);
      const cr = r() < run.crit; if (cr) d *= 2; d = Math.round(d); ehp -= d; if (run.leech) run.hp = Math.min(run.max, run.hp + Math.round(d * run.leech));
      if (round < 4 || ehp <= 0) lines.push(`${c.n} hits for ${d}${cr ? ' (critical!)' : ''}${m > 1 ? ', super effective' : m < 1 ? ', resisted' : ''}.`); };
    const theirs = () => { const d = Math.round(Math.max(1, e.atk * typeMult(e.c.t, c.t) * (0.85 + r() * 0.3) - run.def * 0.5)); run.hp -= d;
      if (run.hp <= 0 && run.wind) { run.wind = 0; run.hp = 1; lines.push(`Second wind! ${c.n} hangs on with 1 HP.`); }
      if (round < 4 || run.hp <= 0) lines.push(`${e.c.n} hits back for ${d}.`); };
    const first = run.spd >= e.spd;
    while (ehp > 0 && run.hp > 0 && round < 40) { round++; if (first) { mine(); if (ehp > 0) theirs(); } else { theirs(); if (run.hp > 0) mine(); } }
    if (round >= 4 && ehp <= 0 || run.hp <= 0) lines.splice(Math.min(lines.length - 1, 8), 0, `… ${round} rounds …`);
    const win = ehp <= 0 && run.hp > 0;
    run.last = { e: { k: e.c.k, lvl: e.lvl, boss: e.boss }, win, lines: lines.slice(-10) };
    if (win) { run.hp = Math.max(1, run.hp); const o = rng(hashStr(run.seed + ':o:' + run.floor)), ids = BOONS.map(b => b.id); run.offer = [];
      while (run.offer.length < 3) { const id = ids[Math.floor(o() * ids.length)]; if (!run.offer.includes(id) && !(id === 'wind' && run.wind) && !(id === 'mimic' && run.mimic)) run.offer.push(id); } }
    else { run.over = true; ringFinish(st); }
    return run.last;
  }
  function ringPick(st, id) {
    const run = st.ring && st.ring.run; if (!run || !run.offer || !run.offer.includes(id)) return false;
    if (id === 'atk') run.atk *= 1.25; else if (id === 'hp') { const add = Math.round(run.max * 0.25); run.max += add; run.hp += add; } else if (id === 'spd') run.spd += 3;
    else if (id === 'heal') run.hp = Math.min(run.max, run.hp + Math.round(run.max * 0.6)); else if (id === 'crit') run.crit += 0.12; else if (id === 'leech') run.leech += 0.2;
    else if (id === 'def') run.def *= 1.3; else if (id === 'wind') run.wind = 1; else if (id === 'boss') run.boss += 0.35; else if (id === 'mimic') run.mimic = 1;
    run.hp = Math.min(run.max, run.hp + Math.round(run.max * 0.2));   /* a short breather between floors */
    run.boons.push(id); run.offer = null; run.floor++; return true;
  }
  const RING_MARKS = [[10, { cells: 10 }, 'Floor 10'], [20, { coins: 3000, berries: 5 }, 'Floor 20'], [30, { cells: 30, coins: 10000 }, 'Floor 30']];
  function ringFinish(st) {
    const R = st.ring, run = R.run, cleared = run.floor - 1, mult = run.daily ? 2 : 1;
    const rw = { coins: Math.round((cleared * 40 + cleared * cleared * 4) * mult), cells: Math.floor(cleared / 2) * mult, marks: [] };
    st.coins += rw.coins; st.cells += rw.cells; R.runs = (R.runs || 0) + 1; R.best = Math.max(R.best || 0, cleared); if (run.daily) R.dailyBest = Math.max(R.dailyBest || 0, cleared);
    R.marks = R.marks || []; for (const [f, g, n] of RING_MARKS) if (cleared >= f && !R.marks.includes(f)) { R.marks.push(f); st.coins += g.coins || 0; st.cells += g.cells || 0; st.berries += g.berries || 0; rw.marks.push(n); }
    run.reward = rw; addLog(st, Date.now(), `🧪 Experimental Ringer${run.daily ? ' (daily)' : ''}: ${byKey(run.k).n} cleared ${cleared} floor${cleared === 1 ? '' : 's'}. +${rw.coins} coins, +${rw.cells} cells.`, 'world');
    if (st.total) st.total.ring = Math.max(st.total.ring || 0, cleared);
  }
  function ringQuit(st) { const run = st.ring && st.ring.run; if (!run) return; if (!run.over) { run.over = true; ringFinish(st); } }

  /* the nearest thing to aim for, for the away report and Today card */
  function nextGoal(st) {
    const W = D().worlds;
    if (st.maxWorld + 1 < W.length && !(st.clear || {})[st.maxWorld] && st.lvl >= worldLvl(st.maxWorld + 1)) { const c = wardenOf(st.maxWorld); return { text: `Beat Warden ${c ? c.n : ''} of ${W[st.maxWorld]} to open the next world`, pct: Math.min(1, ((st.wmeter || {})[st.maxWorld] || 0) / WARDEN_EVERY) }; }
    if (st.maxWorld + 1 < W.length) { const need = worldLvl(st.maxWorld + 1); return { text: `${W[st.maxWorld + 1]} opens at Lv ${need}`, pct: Math.min(1, (st.lvl - 1 + st.xp / xpNeed(st.lvl)) / (need - 1)) }; }
    const b = badges(st).filter(x => !x.done).sort((a, c) => c.have / c.need - a.have / a.need)[0];
    return b ? { text: `${b.goal} (${b.have}/${b.need})`, pct: b.have / b.need } : { text: 'Everything contained!', pct: 1 };
  }

  window.Wilds = { KEY, STEP, SQUAD, RARITY, CELL_PRICE, BERRY_PRICE, UPS, upCost, TYPES, TYPE_ICON, HERO_TYPE, typeMult, beats, weakTo, stars, nextStarAt,
    badges, bonus, breachChance, run, load, save: put, byKey, xpNeed, worldLvl, power, heroPow, memberPow, teamPow, squadSpd,
    winChance, catchChance, addToDex, gainXp, addLog, pickWild, rng, nextGoal, data: D,
    TRAITS, BUILD, traitOf, traitText, squadTraits, seals, sealBonus, canRecontain, recontain, BUDDY_TIERS, buddyTier, setBuddy, addHearts, RUSH_MAX, RUSH_EVERY, RUSH_SIZE, rushCharges, rush,
    BOONS, ringBoss, ringStart, ringEnemy, ringFight, ringPick, ringQuit, RING_MARKS,
    EVO, evoOf, formOf, canEvolve, evolve, ASC, ASC_NAME, ASC_POW, essence, ascCost, ascend, FESTIVALS, festivalOn, festState, DOOR, openDoor, SHARD_SHOP, shardBuy, FROST_ODDS, blizzard, blizzardHour, frozenEgg, ITEM_IDS, SHINY_ODDS, VAR_ODDS, SKIN_ODDS, lureOn, rollLook, lookName, allLooks, giveLook,
    FOCUS, focusOf, ymd, eventFor, WARDEN_EVERY, wardenOf, wardenReady, wardenWin, clearance, CL_PERKS, sweepSlots, SWEEP_HOURS, startSweep, sweepPreview, settleSweeps,
    ensureDaily, rerollsLeft, taskText, taskReward, claimTask, rerollTask, CHECKIN_GOALS, checkIn,
    reset() { localStorage.removeItem(KEY); },
    /* short line for the Today tile */
    summary() { const { st } = run(); const caught = Object.keys(st.dex).length; const resting = st.rest > Date.now();
      const tasks = st.daily ? st.daily.tasks : [], ready = tasks.filter(x => x.have >= x.need && !x.claimed).length, back = 0;
      return { lvl: st.lvl, caught, total: D().roster.length, world: D().worlds[st.world] || '', resting, last: st.log[0], goal: nextGoal(st), team: st.team.slice(),
        event: eventFor(ymd(Date.now())), tasksReady: ready, tasksDone: tasks.filter(x => x.claimed).length, sweeps: (st.sweeps || []).length, clearance: clearance(st) }; },
  };
})();
