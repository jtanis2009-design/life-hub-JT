/* Wilds v6 · Field Trainer: turn-based battles with real moves, plus everything around them.
   - Moves: every creature's 3 skills from its containment file (lore.js), read into power, hits and effects,
     plus a basic Strike. Choose a move, switch creatures, use the bag, try a cell.
   - Status effects: Marked (+15% damage taken), Bleeding (8% HP a turn), Stunned (skips a turn), Weakened (−25% ATK),
     Guarded (−30% damage taken), Enraged (+ATK).
   - Temperaments: every creature has one (+10% to one stat, −10% to another).
   - Held items: give one item to a creature.
   - Eggs: found in battles, hatch with your real steps (phone or Garmin).
   - Rival: Agent Vex challenges you once a day with a team that grows with you.
   - The Directorate: 5 trainers in a row once you have Clearance 6; beat them all to become Director.
   - Trade codes: send a copy of a creature to a friend as a link/code.
   - Time of day and real weather change which creatures come out of the grass.
   Needs lib/wilds.js (window.Wilds) and kit.js (K). Saved inside hub.wilds. */
(function () {
  if (window.WB) return;
  const W = window.Wilds, D = W.data, now = () => Date.now();
  const pick = (a, r) => a[Math.floor((r || Math.random)() * a.length)];
  const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
  const hash = s => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

  /* ---------- temperaments ---------- */
  const TEMPS = {
    fierce: { n: 'Fierce', up: 'atk', down: 'def' }, sturdy: { n: 'Sturdy', up: 'def', down: 'spd' }, swift: { n: 'Swift', up: 'spd', down: 'def' },
    calm: { n: 'Calm', up: 'hp', down: 'atk' }, reckless: { n: 'Reckless', up: 'atk', down: 'hp' }, wary: { n: 'Wary', up: 'def', down: 'atk' },
    restless: { n: 'Restless', up: 'spd', down: 'hp' }, steady: { n: 'Steady', up: 'hp', down: 'spd' }, bold: { n: 'Bold', up: 'atk', down: 'spd' }, even: { n: 'Even', up: '', down: '' } };
  const STAT_N = { hp: 'HP', atk: 'ATK', def: 'DEF', spd: 'SPD' };
  const TEMP_KEYS = Object.keys(TEMPS);
  /* every creature you own has one; the ones from before v6 get theirs from your save's seed, so it never changes */
  function tempOf(st, k) { const m = st.dex[k]; if (!m) return 'even'; if (!m.tm) m.tm = TEMP_KEYS[hash(st.seed + ':tm:' + k) % TEMP_KEYS.length]; return m.tm; }
  const tempText = t => { const x = TEMPS[t] || TEMPS.even; return x.up ? `${x.n}: +10% ${STAT_N[x.up]}, −10% ${STAT_N[x.down]}` : `${x.n}: no stat changes`; };

  /* ---------- held items ---------- */
  const ITEMS = {
    charm: { n: 'Power Charm', i: '🔶', d: '+15% damage', price: 450 },
    band: { n: 'Quick Band', i: '🟦', d: '+25% speed, so it usually goes first', price: 350 },
    patch: { n: 'Med Patch', i: '🩹', d: 'Heals 6% HP every turn', price: 400 },
    shell: { n: 'Hard Shell', i: '🐚', d: '−15% damage taken', price: 450 },
    fang: { n: 'Sharp Fang', i: '🦷', d: '12% chance to stun with a hit', price: 500 },
    strap: { n: 'Focus Strap', i: '🎗️', d: 'Survives one knockout hit with 1 HP (once a battle)', price: 550 },
    tag: { n: 'Lucky Tag', i: '🏷️', d: '+30% coins from battles it fights in', price: 300 },
    badge: { n: 'Study Badge', i: '📘', d: '+40% XP from battles it fights in', price: 300 },
    leech: { n: 'Leech Fang', i: '🩸', d: 'Heals 12% of the damage it deals', price: 500 },
    spikes: { n: 'Spike Coat', i: '🌵', d: 'Attackers take 12% of their hit back', price: 500 },
    lens: { n: 'Crit Lens', i: '🔍', d: '15% chance for a critical hit (×1.5 damage)', price: 550 },
    cape: { n: 'Guard Cape', i: '🧣', d: 'Starts every battle Guarded (−30% damage for 3 turns)', price: 450 },
    ember: { n: 'Rage Ember', i: '🔥', d: 'Gets +20% ATK when it drops below half HP', price: 500 },
  };
  const bag = st => (st.items = st.items || {});
  function giveItem(st, k, id) {
    const m = st.dex[k], b = bag(st); if (!m) return false;
    if (m.item) b[m.item] = (b[m.item] || 0) + 1;                       /* the old item goes back in the bag */
    if (id) { if (!b[id]) { m.item = ''; return false; } b[id]--; m.item = id; } else m.item = '';
    return true;
  }
  const addItem = (st, id, n) => { const b = bag(st); b[id] = (b[id] || 0) + (n || 1); };

  /* ---------- moves, read from the containment file ---------- */
  const DOT = /bleed|poison|burn|radiat|corrod|acid|rot|infect|toxic|venom|decay/i;
  const STUN = /stun|freez|paraly|sleep|daze|frozen|petrif|knock.*down/i;
  const WEAK = /weaken|lower(s)? (its |their |the )?atk|−\d+% atk|-\d+% atk|reduc\w* (its |their )?atk/i;
  function parseMove(name, text, type) {
    const t = String(text || ''), xs = [...t.matchAll(/(\d+(?:\.\d+)?)x/g)].map(m => +m[1]).filter(v => v > 0 && v < 6);
    const hitsM = t.match(/(\d+)\s*hits?/i), hits = hitsM ? clamp(+hitsM[1], 1, 5) : 1;
    let pow = xs.length ? xs[0] : 0;
    const healM = t.match(/heals?\s+(?:\w+\s+){0,3}?(?:for\s+)?(\d+)%/i), drain = /of the damage dealt/i.test(t);
    const buffDef = /(\+\d+% DEF|halves? damage|shield|barrier|block|DEF for)/i.test(t), buffAtk = t.match(/\+(\d+)% ATK/i);
    const fx = {};
    if (/\bMark/i.test(t)) fx.mark = 1;
    if (DOT.test(t)) fx.dot = 1;
    if (STUN.test(t)) fx.stun = 1;
    if (WEAK.test(t)) fx.weak = 1;
    if (/ignor\w* (?:\w+ )?DEF/i.test(t)) fx.pierce = 1;
    if (/destroyed outright|executes?|finish(es)? off/i.test(t)) fx.exec = 1;
    if (healM) { if (drain) fx.drain = +healM[1] / 100; else fx.heal = +healM[1] / 100; }
    if (buffDef && !pow) fx.guard = 1;
    if (buffAtk) fx.rage = clamp(+buffAtk[1], 10, 50) / 100;
    if (!pow && !fx.heal && !fx.guard && !fx.rage && !fx.weak && !fx.stun) pow = 1;   /* an attack without a number */
    if (!pow && (fx.mark || fx.dot)) pow = 0.5;
    const status = !pow;
    return { n: name, d: t, pow, hits, type, fx, status, acc: status ? 100 : pow >= 1.5 ? 88 : 95, pp: status ? 5 : pow >= 1.5 ? 4 : 8 };
  }
  let moveCache = {};
  function movesOf(c) {
    if (moveCache[c.k]) return moveCache[c.k];
    const L = window.WILDS_LORE, ch = L && L.chars && L.chars[c.k];
    const list = ((ch && ch.skills) || []).slice(0, 3).map(s => parseMove(s[0], s[1], c.t));
    list.push({ n: 'Strike', d: 'A plain hit. 0.9x. Never runs out.', pow: 0.9, hits: 1, type: c.t, fx: {}, status: false, acc: 100, pp: 99, basic: true });
    return (moveCache[c.k] = list);
  }
  const moveLabel = mv => mv.status ? [mv.fx.heal && `heal ${Math.round(mv.fx.heal * 100)}%`, mv.fx.guard && 'guard', mv.fx.rage && `+${Math.round(mv.fx.rage * 100)}% ATK`, mv.fx.weak && 'weaken', mv.fx.stun && 'stun'].filter(Boolean).join(' · ') || 'support'
    : `${mv.hits > 1 ? mv.hits + '×' : ''}${mv.pow}x` + [mv.fx.heal && ` · heal ${Math.round(mv.fx.heal * 100)}%`, mv.fx.mark && ' · mark', mv.fx.dot && ' · bleed', mv.fx.stun && ' · stun', mv.fx.weak && ' · weaken', mv.fx.pierce && ' · pierce', mv.fx.drain && ' · drain', mv.fx.exec && ' · finisher'].filter(Boolean).join('');

  /* a second form keeps its skills (in its new type) and adds its signature move */
  function formMoves(c, evo) {
    const base = movesOf(c.form ? W.byKey(c.k) : c); if (!evo) return base;
    const list = base.slice(0, 3).map(mv => Object.assign({}, mv, { type: evo.t }));
    return list.concat([Object.assign(parseMove(evo.mv[0], evo.mv[1], evo.t), { sig: true }), Object.assign({}, base[3], { type: evo.t })]);
  }
  /* ---------- fighters ---------- */
  const hero = () => Object.assign({ k: 'uquna', t: W.HERO_TYPE, r: 3, w: 0, img: 'uquna.webp' }, D().hero);
  function fighter(st, k, lvlOverride, side, extra) {
    const isHero = k === 'uquna', evo = side === 'me' && !isHero ? W.evoOf(st, k) : null, c = isHero ? hero() : evo ? W.formOf(st, k) : W.byKey(k); if (!c) return null;
    const m = isHero ? null : st.dex[k], lvl = lvlOverride || (isHero ? st.lvl : m ? m.lvl : 1);
    const tm = side === 'me' && m ? TEMPS[tempOf(st, k)] : extra && extra.tm ? TEMPS[extra.tm] : TEMPS.even;
    const mult = s => 1 + (tm.up === s ? 0.1 : 0) - (tm.down === s ? 0.1 : 0);
    const boost = m ? (1 + 0.06 * W.stars(m.n)) * (m.breach ? 1.1 : 1) * (m.shiny ? 1.05 : 1) * (1 + W.ASC_POW * (m.asc || 0)) : (extra && extra.breach ? 1.2 : 1) * (extra && extra.boss ? 1.15 : 1);
    const heroB = isHero ? 1.3 : 1, item = side === 'me' && m ? m.item || '' : (extra && extra.item) || '';
    const hpMax = Math.round((c.s[0] * (0.5 + 0.03 * lvl) + 10) * mult('hp') * (isHero ? 1.15 : 1) * (extra && extra.boss ? 1.3 : 1));
    return { k, c, n: c.n, t: c.t, lvl, side, hp: hpMax, hpMax, atk: c.s[1] * mult('atk') * boost * heroB, def: c.s[2] * mult('def') * boost, spd: c.s[3] * mult('spd') * (item === 'band' ? 1.25 : 1),
      moves: formMoves(c, evo).map(mv => Object.assign({}, mv, { left: mv.pp })), fx: { mark: 0, dot: 0, stun: 0, weak: 0, guard: item === 'cape' ? 3 : 0, rage: 0, rageV: 0 }, item, strap: item === 'strap', ko: false,
      look: extra && extra.look || null, frost: !!(extra && extra.frost), breach: !!(m ? m.breach && m.showBr !== false : extra && extra.breach), tm: m ? tempOf(st, k) : (extra && extra.tm) || 'even' };
  }

  /* ---------- the battle ---------- */
  /* kind: 'wild' | 'warden' | 'rival' | 'dir'. foes: [{k, lvl, breach, boss, item, tm}] */
  function start(st, kind, foes, opts) {
    const keys = ['uquna'].concat(st.team || []).slice(0, 5);
    const me = keys.map(k => fighter(st, k, null, 'me')).filter(Boolean);
    const them = foes.map(f => fighter(st, f.k, f.lvl, 'them', f)).filter(Boolean);
    /* the Directorate: HP carries over, with a 35% patch-up between battles (knocked out ones come back at 25%) */
    if (opts && opts.carry) opts.carry.forEach((h, i) => { const f = me[i]; if (f && h != null) f.hp = Math.min(f.hpMax, h > 0 ? h + Math.round(f.hpMax * 0.35) : Math.round(f.hpMax * 0.25)); });
    const b = { kind, me, them, a: me.findIndex(f => !f.ko), e: 0, log: [], over: false, won: false, turn: 0, need: '', opts: opts || {}, used: new Set([0]), coins: 0, xp: 0, drops: [] };
    if (b.a < 0) b.a = 0;
    return b;
  }
  const A = b => b.me[b.a], E = b => b.them[b.e];
  const say = (b, m) => { b.log.push(m); if (b.log.length > 600) b.log.splice(0, 100), b.mark = Math.max(0, (b.mark || 0) - 100); };
  function damage(att, def, mv, b) {
    const tm = W.typeMult(att.t, def.t), atkS = att.atk * (att.fx.weak ? 0.75 : 1) * (att.fx.rage ? 1 + att.fx.rageV : 1) * (att.item === 'charm' ? 1.15 : 1) * (att.item === 'ember' && att.hp < att.hpMax / 2 ? 1.2 : 1);
    const defS = (mv.fx.pierce ? 4 : def.def) + 6;
    let d = atkS / defS * mv.pow * (10 + 1.2 * att.lvl) * tm * (0.88 + Math.random() * 0.24);
    if (def.fx.mark) d *= 1.15; if (def.fx.guard) d *= 0.7; if (def.item === 'shell') d *= 0.85;
    if (mv.fx.exec && def.hp / def.hpMax <= 0.35) d *= 2;
    const crit = att.item === 'lens' && Math.random() < 0.15; if (crit) d *= 1.5;
    return { d: Math.max(1, Math.round(d)), tm, crit };
  }
  function hurt(b, f, d) {
    if (f.strap && d >= f.hp && f.hp > 1) { f.hp = 1; f.strap = false; say(b, `${f.n} held on with its Focus Strap!`); return; }
    f.hp = Math.max(0, f.hp - d); if (f.hp <= 0) f.ko = true;
  }
  /* one move from att to def */
  function use(b, att, def, mv) {
    if (att.fx.stun) { att.fx.stun = 0; say(b, `${att.n} is stunned and can't move!`); return; }
    if (!mv.basic) mv.left = Math.max(0, mv.left - 1);
    say(b, `${att.side === 'them' ? (b.kind === 'wild' ? 'Wild ' : 'Foe ') : ''}${att.n} used ${mv.n}!`);
    if (!mv.status && Math.random() * 100 >= mv.acc) { say(b, 'It missed.'); return; }
    if (!mv.status) {
      let total = 0, tmShown = 1, crit = false;
      for (let i = 0; i < mv.hits && !def.ko; i++) { const r = damage(att, def, mv, b); hurt(b, def, r.d); total += r.d; tmShown = r.tm; crit = crit || r.crit; }
      say(b, `${mv.hits > 1 ? mv.hits + ' hits, ' : ''}${total} damage.${crit ? ' Critical hit!' : ''}${tmShown > 1 ? ' Super effective!' : tmShown < 1 ? ' Not very effective.' : ''}`);
      if (att.item === 'leech' && !att.ko && total > 0 && att.hp < att.hpMax) { const h = Math.max(1, Math.round(total * 0.12)); att.hp = Math.min(att.hpMax, att.hp + h); say(b, `${att.n} leeched ${h} HP.`); }
      if (def.item === 'spikes' && total > 0 && !att.ko) { const back = Math.max(1, Math.round(total * 0.12)); hurt(b, att, back); say(b, `${att.n} is hurt by the Spike Coat (${back}).`); if (att.ko) say(b, `${att.n} is knocked out!`); }
      b.lastHit = { side: def.side, d: total, tm: tmShown }; (b.hits = b.hits || []).push({ att, def, d: total, tm: tmShown });
      if (mv.fx.heal && !att.ko) { const h = Math.round(att.hpMax * mv.fx.heal); att.hp = Math.min(att.hpMax, att.hp + h); say(b, `${att.n} healed ${h} HP.`); }
      if (mv.fx.drain) { const h = Math.round(total * mv.fx.drain); att.hp = Math.min(att.hpMax, att.hp + h); say(b, `${att.n} drained ${h} HP.`); }
      if (!def.ko) {
        if (mv.fx.mark && !def.fx.mark) { def.fx.mark = 3; say(b, `${def.n} is Marked.`); }
        if (mv.fx.dot && !def.fx.dot && Math.random() < 0.6) { def.fx.dot = 3; say(b, `${def.n} is Bleeding.`); }
        if ((mv.fx.stun && Math.random() < 0.35) || (att.item === 'fang' && Math.random() < 0.12)) { def.fx.stun = 1; say(b, `${def.n} is Stunned!`); }
        if (mv.fx.weak && !def.fx.weak) { def.fx.weak = 3; say(b, `${def.n} is Weakened.`); }
      }
    } else {
      if (mv.fx.heal) { const h = Math.round(att.hpMax * mv.fx.heal); att.hp = Math.min(att.hpMax, att.hp + h); say(b, `${att.n} healed ${h} HP.`); }
      if (mv.fx.guard) { att.fx.guard = 3; say(b, `${att.n} is Guarded.`); }
      if (mv.fx.stun && Math.random() < 0.6) { def.fx.stun = 1; say(b, `${def.n} is Stunned!`); }
      if (mv.fx.weak) { def.fx.weak = 3; say(b, `${def.n} is Weakened.`); }
    }
    if (mv.fx.rage) { att.fx.rage = 3; att.fx.rageV = Math.max(att.fx.rageV || 0, mv.fx.rage); say(b, `${att.n} is Enraged (+${Math.round(mv.fx.rage * 100)}% ATK).`); }
    if (def.ko) say(b, `${def.n} is knocked out!`);
  }
  /* the foe picks: heal when low, otherwise the move that hurts most (with some chance) */
  function aiMove(b, f, target) {
    const ok = f.moves.filter(m => m.basic || m.left > 0);
    if (f.hp / f.hpMax < 0.4) { const h = ok.find(m => m.fx.heal || m.fx.drain); if (h && Math.random() < 0.7) return h; }
    if (!f.fx.rage && Math.random() < 0.15) { const r = ok.find(m => m.status && (m.fx.rage || m.fx.guard)); if (r) return r; }
    const score = m => m.status ? 0.3 : m.pow * m.hits * W.typeMult(f.t, target.t) * (m.fx.exec && target.hp / target.hpMax <= 0.35 ? 2 : 1) * m.acc / 100;
    const sorted = ok.slice().sort((x, y) => score(y) - score(x));
    return Math.random() < 0.75 ? sorted[0] : pick(ok);
  }
  function endOfTurn(b) {
    for (const f of [A(b), E(b)]) {
      if (!f || f.ko) continue;
      if (f.fx.dot) { const d = Math.max(1, Math.round(f.hpMax * 0.08)); hurt(b, f, d); say(b, `${f.n} is hurt by Bleeding (${d}).`); if (f.ko) say(b, `${f.n} is knocked out!`); }
      if (!f.ko && f.item === 'patch' && f.hp < f.hpMax) { f.hp = Math.min(f.hpMax, f.hp + Math.round(f.hpMax * 0.06)); }
      for (const s of ['mark', 'dot', 'weak', 'guard', 'rage']) if (f.fx[s]) f.fx[s]--;
    }
  }
  /* after any knockout: who comes next */
  function afterKo(st, b) {
    if (E(b).ko) {
      const f = E(b); reward(st, b, f);
      const next = b.them.findIndex(x => !x.ko);
      if (next < 0) return finish(st, b, true);
      b.e = next; say(b, `${b.opts.trainer || 'The foe'} sends out ${E(b).n} (Lv ${E(b).lvl})!`); b.swapIn = 'them';
    }
    if (A(b).ko) {
      if (b.me.every(x => x.ko)) return finish(st, b, false);
      b.need = 'switch';
    }
  }
  function reward(st, b, f) {
    const badge = b.me.some((x, i) => b.used.has(i) && x.item === 'badge');
    const xp = Math.round((6 + f.lvl * 3) * (b.kind === 'wild' ? 1 : 1.25) * (badge ? 1.4 : 1)); b.xp += xp; W.gainXp(st, xp, now());
    const tag = b.me.some((x, i) => b.used.has(i) && x.item === 'tag');
    const c = Math.round((2 + f.lvl * 0.6) * (b.kind === 'wild' ? 1 : 1.6) * (tag ? 1.3 : 1)); st.coins += c; b.coins += c;
  }
  function finish(st, b, won) {
    b.over = true; b.won = won; const t = now();
    if (won) {
      st.total.fights++; st.total.wins++;
      if (b.kind === 'wild') {
        if (Math.random() < 0.04) b.drops.push(dropEgg(st, E(b).c.w));
        if (Math.random() < 0.05) { const id = pick(Object.keys(ITEMS)); addItem(st, id); b.drops.push(`${ITEMS[id].i} ${ITEMS[id].n}`); }
      }
      say(b, `You won! +${b.xp} XP, +${b.coins} coins.${b.drops.length ? ' Found: ' + b.drops.join(', ') + '.' : ''}`);
    } else {
      st.total.fights++;
      if (b.kind === 'wild' || b.kind === 'warden') { st.rest = t + 10 * 60000; say(b, 'Your whole squad is knocked out. Uquna rests for 10 minutes.'); }
      else say(b, 'Your whole squad is knocked out.');
    }
    return b;
  }
  /* the player's turn: {move: i} | {switchTo: i} | {item: 'berry'} | {cell: true} | {run: true} */
  function turn(st, b, act) {
    if (b.over) return b;
    b.swapIn = ''; b.lastHit = null; b.caught = false; b.hits = [];
    const me = A(b), foe = E(b);
    if (b.need === 'switch') {   /* a forced switch after a knockout costs no turn */
      if (act.switchTo == null || b.me[act.switchTo].ko) return b;
      b.a = act.switchTo; b.used.add(b.a); b.need = ''; say(b, `Go, ${A(b).n}!`); b.swapIn = 'me'; return b;
    }
    if (act.run) { if (b.kind !== 'wild') { say(b, 'You can\'t run from this battle!'); return b; } b.over = true; b.ran = true; say(b, 'Got away safely.'); return b; }
    let mine = null;
    if (act.switchTo != null) { if (act.switchTo === b.a || b.me[act.switchTo].ko) return b; b.a = act.switchTo; b.used.add(b.a); say(b, `Come back, ${me.n}! Go, ${A(b).n}!`); b.swapIn = 'me'; }
    else if (act.item === 'berry') { if (st.berries <= 0) return b; st.berries--; const h = Math.round(me.hpMax * 0.5); me.hp = Math.min(me.hpMax, me.hp + h); for (const s of ['dot', 'weak', 'stun']) me.fx[s] = 0; say(b, `${me.n} ate a berry: +${h} HP and cured.`); }
    else if (act.cell) {
      if (b.kind !== 'wild') { say(b, 'You can only catch wild creatures.'); return b; }
      if (st.cells <= 0) return b; st.cells--;
      const w = { c: foe.c, lvl: foe.lvl, breach: foe.breach }, bonus = (1 - foe.hp / foe.hpMax) * 1.5 + (foe.fx.stun ? 0.3 : 0) + (foe.fx.mark || foe.fx.dot || foe.fx.weak ? 0.15 : 0);
      const ch = W.catchChance(st, w, bonus); b.lastChance = ch;
      if (Math.random() < ch) { b.over = true; b.won = true; b.caught = true; const res = W.addToDex(st, foe.c, foe.lvl, now(), foe.breach, foe.look || null); st.total.caught++; if (foe.breach) st.total.breach = (st.total.breach || 0) + 1;
        if (res === 'new') st.dex[foe.c.k].tm = st.dex[foe.c.k].tm || pick(TEMP_KEYS);
        b.catchRes = res; say(b, res === 'new' ? `Caught ${foe.breach ? 'a Breach ' : ''}${foe.n}! It joins your Registry (${TEMPS[tempOf(st, foe.c.k)].n}).` : `Caught another ${foe.n}. Bond grows (${st.dex[foe.c.k].n} caught).`);
        W.addLog(st, now(), `You caught ${foe.breach ? 'a ⚠ Breach ' : ''}${foe.n} (Lv ${foe.lvl}) in battle!`, foe.breach ? 'breach' : 'catch'); return b; }
      say(b, `${foe.n} broke out of the cell! (${Math.round(ch * 100)}% chance)`);
    }
    else if (act.move != null) { mine = me.moves[act.move]; if (!mine || (!mine.basic && mine.left <= 0)) return b; }
    else return b;
    b.turn++;
    const foeMv = aiMove(b, foe, A(b));
    const meFirst = mine && (A(b).spd >= foe.spd || (A(b).spd === foe.spd && Math.random() < 0.5));
    if (mine && meFirst) { use(b, A(b), foe, mine); if (foe.ko) { afterKo(st, b); if (!b.over) endOfTurn(b); return b; } if (!A(b).ko) use(b, foe, A(b), foeMv); }
    else { use(b, foe, A(b), foeMv); if (!A(b).ko && mine) use(b, A(b), foe, mine); }
    endOfTurn(b);
    if (foe.ko || A(b).ko) afterKo(st, b);
    if (b.kind === 'raid' && !b.over && b.turn >= RAID_TURNS) { b.over = true; b.won = true; b.timeUp = true; say(b, '❄️ The Titan shakes everyone off. Time is up!'); }
    return b;
  }

  /* ---------- ❄️ Frostbreach raid: the Frost Titan ----------
     One huge Titan for the whole festival. 3 tries a day, 6 turns each; the damage you do stays. Rewards at 25/50/75/100%. */
  const RAID_TURNS = 6, RAID_TRIES = 3, TITAN = 'glacier';
  const RAID_MARKS = [[0.25, '✨ Shiny lure (24h) + 30 shards'], [0.5, '🥚 Frozen egg'], [0.75, '🎗️ Focus Strap + 🔶 Power Charm + 50 shards'], [1, '✨❄️ A Shiny, Frostbitten Glacier + 1,500 coins']];
  function raidTries(st) { const fs = st.fest, d = W.ymd(now()); if (!fs) return 0; return !fs.raid || fs.raid.day !== d ? RAID_TRIES : Math.max(0, RAID_TRIES - fs.raid.n); }
  function raidStart(st) {
    const f = W.festivalOn(now()); if (!f || f.id !== 'frost') return null; const fs = W.festState(st, f);
    if (raidTries(st) <= 0 || (fs.titan && fs.titan.hp <= 0) || !W.byKey(TITAN)) return null;
    const b = start(st, 'raid', [{ k: TITAN, lvl: Math.max(10, st.lvl + 8), boss: true, tm: 'sturdy', frost: 1, item: 'shell' }], { trainer: 'The Frost Titan' }), e = b.them[0];
    if (!fs.titan) { let est = 0; for (const f2 of b.me) est += damage(f2, Object.assign({}, e, { fx: {}, item: '' }), { pow: 1.1, hits: 1, fx: {} }, b).d;
      const max = Math.max(2000, Math.round(est / b.me.length * RAID_TURNS * 19 / 100) * 100); fs.titan = { max, hp: max, marks: [] }; }
    e.hpMax = fs.titan.max; e.hp = fs.titan.hp; e.n = 'Frost Titan'; b.raidFrom = e.hp;
    e.moves = e.moves.filter(mv => !mv.fx.heal && !mv.fx.drain && !mv.fx.guard); e.item = 'band';   /* no healing on a festival-sized HP bar */
    const d = W.ymd(now()); fs.raid = fs.raid && fs.raid.day === d ? { day: d, n: fs.raid.n + 1 } : { day: d, n: 1 };
    return b;
  }
  function raidDone(st, b) {
    const fs = st.fest; if (!fs || !fs.titan) return { dmg: 0, out: [] };
    const e = b.them[0], dmg = Math.max(0, b.raidFrom - e.hp), T = fs.titan, out = []; T.hp = Math.max(0, e.hp);
    const sh = 5 + Math.round(dmg / T.max * 400); fs.shards += sh; fs.total += sh; out.push(`❄ ${sh} shards`);
    const done = 1 - T.hp / T.max; T.marks = T.marks || [];
    RAID_MARKS.forEach(([at], i) => { if (done >= at - 1e-9 && !T.marks.includes(i)) { T.marks.push(i);
      if (i === 0) { fs.lure = Math.max(fs.lure || 0, now()) + 24 * 3600000; fs.shards += 30; out.push('✨ Shiny lure', '❄ 30'); }
      if (i === 1) out.push(W.frozenEgg(st) ? '🥚 Frozen egg' : (fs.shards += 40, '❄ 40 (egg slots full)'));
      if (i === 2) { addItem(st, 'strap'); addItem(st, 'charm'); fs.shards += 50; out.push('🎗️ Focus Strap', '🔶 Power Charm', '❄ 50'); }
      if (i === 3) { const c = W.byKey(TITAN); W.addToDex(st, c, Math.max(10, st.lvl), now(), false, 'sh'); st.dex[TITAN].frost = 1; st.coins += 1500; fs.titanDown = true;
        out.push('✨❄️ Shiny Frostbitten Glacier', '🪙 1500'); W.addLog(st, now(), '❄️ The Frost Titan is down! A Shiny, Frostbitten Glacier joined you.', 'breach'); } } });
    W.addLog(st, now(), `❄️ Raid: ${dmg.toLocaleString()} damage to the Frost Titan (${Math.round(done * 100)}% down).`, 'world');
    return { dmg, out };
  }
  /* how good is my move against this foe right now (for the buttons) */
  const effOf = (b, mv) => mv.status ? 0 : W.typeMult(A(b).t, E(b).t);

  /* ---------- time of day and weather in the grass ---------- */
  const V6_FROM = Date.UTC(2026, 11, 8, 12);
  function env(t) {
    t = t || now(); const h = new Date(t).getHours(), part = h >= 21 || h < 5 ? 'night' : h < 7 || h >= 18 ? 'dusk' : 'day';
    let rain = false, cold = false;
    if (Math.abs(now() - t) < 20 * 60000) { try { const w = JSON.parse(localStorage.getItem('hub.wx') || 'null'); if (w && w.h && now() - w.at < 6 * 36e5) { let best = null; for (const x of w.h) if (!best || Math.abs(x[0] - t) < Math.abs(best[0] - t)) best = x; if (best && Math.abs(best[0] - t) < 2 * 36e5) { rain = best[2] >= 50 && best[3] >= 0.1; cold = best[1] <= 3; } } } catch (e) {} }
    return { part, rain, cold };
  }
  const ENV_TYPES = { night: { Demon: 2.5, Cosmic: 2.5, Anomaly: 2, Angel: 0.5 }, day: { Angel: 1.6, Human: 1.6 }, dusk: { Hybrid: 1.8, Virtual: 1.8 }, rain: { Animalistic: 2, Hybrid: 1.6 }, cold: { Machine: 2 } };
  function envWeight(c, t) {
    if (!t || t < V6_FROM) return 1;
    const e = env(t); let w = (ENV_TYPES[e.part] || {})[c.t] || 1;
    if (e.rain) w *= ENV_TYPES.rain[c.t] || 1; if (e.cold) w *= ENV_TYPES.cold[c.t] || 1;
    return w;
  }
  function envText(t) { const e = env(t), up = Object.assign({}, ENV_TYPES[e.part], e.rain ? ENV_TYPES.rain : {}, e.cold ? ENV_TYPES.cold : {});
    const more = Object.keys(up).filter(k => up[k] > 1);
    return { icon: (e.part === 'night' ? '🌙' : e.part === 'dusk' ? '🌆' : '☀️') + (e.rain ? '🌧' : '') + (e.cold ? '🥶' : ''), name: (e.part === 'night' ? 'Night' : e.part === 'dusk' ? 'Dusk' : 'Day') + (e.rain ? ' · rain' : '') + (e.cold ? ' · freezing' : ''),
      more: more.map(k => W.TYPE_ICON[k] + ' ' + k).join(', ') }; }

  /* ---------- 🥚 eggs: the Hatchery ----------
     Up to 9 eggs in storage. Only eggs in an incubator count your real steps (phone or Garmin).
     You don't know what's inside until it hatches: the egg's colour only tells you how rare it can be.
     Incubators: one Forever incubator, plus Super incubators (3 eggs each, 1.5× faster). */
  const EGG_STEPS = [2000, 4000, 7000, 10000], EGG_MAX = 9;
  const EGG_KIND = [{ n: 'Moss egg', c1: '#7bd389', c2: '#2f7a46' }, { n: 'Tide egg', c1: '#7ac8ff', c2: '#2c5fa8' }, { n: 'Dusk egg', c1: '#c79bff', c2: '#5a2c9a' }, { n: 'Sun egg', c1: '#ffd65a', c2: '#c27a00' }];
  const FROZEN_KIND = { n: 'Frozen egg', c1: '#e8fbff', c2: '#6fc4e6' };
  const eggTier = e => e.need >= 10000 ? 3 : e.need >= 7000 ? 2 : e.need >= 4000 ? 1 : 0;
  const eggKind = e => e.frost ? FROZEN_KIND : EGG_KIND[eggTier(e)];
  const eggRar = e => e.frost ? [0, 1, 2, 3] : [eggTier(e)];   /* what can be inside */
  function stepsOn(day) { try { const wa = K.get('watch', null), wd = wa && wa.days && wa.days[day]; if (wd && wd.steps) return +wd.steps; return +(((K.get('steps', {}) || {}).hist || {})[day]) || 0; } catch (e) { return 0; } }
  /* incubators; older saves get theirs here and their eggs go straight in */
  function incs(st) {
    if (!st.incs) { st.incs = [{ id: 'inf', n: 'Forever incubator' }, { id: 's1', n: 'Super incubator', uses: 3, boost: 1.5 }, { id: 's2', n: 'Super incubator', uses: 3, boost: 1.5 }];
      (st.eggs || []).forEach(e => { if (e.inc === undefined) { const free = st.incs.find(i => !(st.eggs || []).some(x => x.inc === i.id)); e.inc = free ? free.id : ''; } }); }
    return st.incs;
  }
  const freeInc = st => incs(st).find(i => !(st.eggs || []).some(e => e.inc === i.id));
  function addEgg(st, egg) {
    st.eggs = st.eggs || []; incs(st); if (st.eggs.length >= EGG_MAX) return false;
    const e = Object.assign({ id: Math.random().toString(36).slice(2, 8), have: 0, t: now(), inc: '' }, egg); st.eggs.push(e);
    if (st.autoInc !== false) { const f = freeInc(st); if (f) e.inc = f.id; }
    return e;
  }
  /* 🗓 egg week: one creature type hatches more often, changes every Monday */
  function eggWeek(t) { const d = new Date(t), dn = Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5), wk = Math.floor((dn + 3) / 7), type = W.TYPES[hash('eggweek:' + wk) % W.TYPES.length];
    return { type, icon: W.TYPE_ICON[type], daysLeft: 7 - ((dn + 3) % 7) }; }
  /* 🔥 step streak: days in a row with 5,000+ steps (today counts once you get there) */
  const STREAK_STEPS = 5000;
  function stepStreak() { const t = now(); let n = 0, d = W.ymd(t); if (stepsOn(d) >= STREAK_STEPS) n++;
    for (let i = 1; i < 400; i++) { d = W.ymd(t - i * 864e5); if (stepsOn(d) >= STREAK_STEPS) n++; else break; } return n; }
  const daysSince = d => Math.round((new Date(W.ymd(now()) + 'T12:00').getTime() - new Date(d + 'T12:00').getTime()) / 864e5);
  const streakEggReady = st => stepStreak() >= 7 && (!(st.eggGift || {}).streak || daysSince(st.eggGift.streak) >= 7);
  function eggFor(st, world, rar) {
    const pool = D().roster.filter(c => c.w <= Math.max(world || 0, st.maxWorld || 0)), r = Math.random();
    if (rar == null) rar = r < 0.5 ? 0 : r < 0.8 ? 1 : r < 0.95 ? 2 : 3;
    const opts = pool.filter(c => c.r === rar), from = opts.length ? opts : pool, wk = eggWeek(now()).type;
    /* this week's egg type hatches 3× as often */
    const tot = from.reduce((a, c) => a + (c.t === wk ? 3 : 1), 0); let x = Math.random() * tot, c = from[from.length - 1];
    for (const o of from) { x -= o.t === wk ? 3 : 1; if (x < 0) { c = o; break; } }
    return { k: c.k, need: EGG_STEPS[c.r] };
  }
  function dropEgg(st, world) {
    const e = addEgg(st, eggFor(st, world)); if (!e) { st.coins += 50; return '🪙 50 (egg storage full)'; }
    return `🥚 a ${eggKind(e).n}`;
  }
  function setInc(st, eggId, incId) {
    const e = (st.eggs || []).find(x => x.id === eggId); if (!e || e.ready) return false;
    if (!incId) { e.inc = ''; return true; }
    if (!incs(st).some(i => i.id === incId)) return false; const busy = st.eggs.find(x => x.inc === incId); if (busy) busy.inc = '';
    e.inc = incId; return true;
  }
  /* new steps since we last looked go to the eggs in incubators; returns the eggs that just became ready */
  function walkEggs(st) {
    incs(st);
    const day = W.ymd(now()), cur = stepsOn(day), s = st.eggStep || { day, n: cur }; let add = 0;
    if (s.day === day) add = Math.max(0, cur - s.n); else add = Math.max(0, stepsOn(s.day) - s.n) + cur;
    st.eggStep = { day, n: cur };
    budWalk(st, add);
    const out = []; if (!st.eggs || !st.eggs.length || !add) return out;
    for (const e of st.eggs) { if (e.ready || !e.inc) continue; const inc = st.incs.find(i => i.id === e.inc); if (!inc) { e.inc = ''; continue; }
      e.have = Math.min(e.need, e.have + Math.round(add * (inc.boost || 1))); if (e.have >= e.need) { e.ready = true; out.push(e); } }
    return out;
  }
  /* crack it open */
  function hatch(st, id) {
    const e = (st.eggs || []).find(x => x.id === id && x.ready); if (!e) return null;
    const c = W.byKey(e.k); if (!c) { st.eggs = st.eggs.filter(x => x !== e); return null; }
    const breach = Math.random() < 1 / 60, look = e.shiny ? 'sh' : W.rollLook(st, c, Math.random, now()) || null, lvl = Math.max(5, Math.round(W.worldLvl(st.maxWorld || 0) * 0.8));
    const res = W.addToDex(st, c, lvl, now(), breach, look);
    if (res === 'new') st.dex[c.k].tm = pick(TEMP_KEYS);
    if (e.frost && !st.dex[c.k].frost) { st.dex[c.k].frost = 1; if (st.fest) st.fest.frostCaught = (st.fest.frostCaught || 0) + 1; }
    st.dex[c.k].hatched = (st.dex[c.k].hatched || 0) + 1; st.total.caught++; st.total.hatched = (st.total.hatched || 0) + 1; if (breach) st.total.breach = (st.total.breach || 0) + 1;
    const inc = st.incs.find(i => i.id === e.inc); if (inc && inc.uses) { inc.uses--; if (!inc.uses) st.incs = st.incs.filter(i => i !== inc); }
    st.eggs = st.eggs.filter(x => x !== e);
    /* the freed incubator takes the next waiting egg */
    if (st.autoInc !== false) { const f = freeInc(st), next = st.eggs.find(x => !x.inc && !x.ready); if (f && next) next.inc = f.id; }
    st.hatchLog = st.hatchLog || []; st.hatchLog.unshift({ k: c.k, t: now(), egg: eggKind(e).n, look: look || '', breach: breach ? 1 : 0, frost: e.frost ? 1 : 0, isNew: res === 'new' ? 1 : 0 }); if (st.hatchLog.length > 150) st.hatchLog.length = 150;
    W.addLog(st, now(), `🐣 An egg hatched: ${look === 'sh' ? '✨ Shiny ' : ''}${breach ? '⚠ Breach ' : ''}${c.n}!`, breach || look === 'sh' ? 'breach' : 'catch');
    return { c, res, breach, look, frost: !!e.frost, lvl: st.dex[c.k].lvl, tm: st.dex[c.k].tm, kind: eggKind(e) };
  }
  /* one free egg a day, and one more on a 10,000-step day */
  const dailyEggReady = st => (st.eggGift || {}).day !== W.ymd(now());
  const walkEggReady = st => stepsOn(W.ymd(now())) >= 10000 && (st.eggGift || {}).walk !== W.ymd(now());
  function claimEgg(st, which) {
    const d = W.ymd(now()); st.eggGift = st.eggGift || {};
    if (which === 'walk' ? !walkEggReady(st) : which === 'streak' ? !streakEggReady(st) : !dailyEggReady(st)) return null;
    const r = Math.random(), rar = which === 'walk' ? (r < 0.5 ? 1 : r < 0.85 ? 2 : 3) : which === 'streak' ? (r < 0.6 ? 2 : 3) : null;
    const e = addEgg(st, eggFor(st, st.maxWorld, rar)); if (!e) return null;
    st.eggGift[which] = d; return e;
  }
  const INC_PRICE = 600;
  function buyInc(st) { if (st.coins < INC_PRICE) return false; st.coins -= INC_PRICE; incs(st).push({ id: 's' + Math.random().toString(36).slice(2, 6), n: 'Super incubator', uses: 3, boost: 1.5 }); return true; }

  /* ---------- rival: Agent Vex, once a day ---------- */
  const RIVAL = 'Agent Vex';
  const VEX = { hi: ['Found you again. Today you go back in the cell.', 'I trained all night for this. Let\'s go.', 'My squad is new. Your luck is not.', 'The Foundation pays me per recapture. Hold still.', 'One more win and they promote me.'],
    lose: ['…That doesn\'t count. Same time tomorrow.', 'You got lucky. Tomorrow I bring my real team.', 'Ugh. Fine. Take it. I\'ll be back.'],
    win: ['Told you. Tomorrow I\'ll bring the cell.', 'Better luck tomorrow, Uquna.', 'Report filed: subject defeated. Ha.'] };
  const rivalLine = (st, kind) => { const l = VEX[kind], r = W.rng(hash(kind + ':' + st.seed + ':' + W.ymd(now()))); return `${RIVAL}: “${l[Math.floor(r() * l.length)]}”`; };
  function rivalTeam(st, day) {
    const r = W.rng(hash('rival:' + st.seed + ':' + day)), pool = D().roster.filter(c => c.w <= (st.maxWorld || 0));
    const top = Object.values(st.dex).map(m => m.lvl).sort((a, b) => b - a).slice(0, 4), avg = top.length ? top.reduce((a, b) => a + b, 0) / top.length : st.lvl;
    const wins = (st.rival && st.rival.wins) || 0, n = clamp(2 + Math.floor(wins / 3) + Math.min(2, W.clearance(st)), 2, 6), lvl = Math.max(3, Math.round(Math.max(avg, st.lvl * 0.8) + 2 + wins % 3));
    const team = []; for (let i = 0; i < n && pool.length; i++) { const c = pool[Math.floor(r() * pool.length)]; if (!team.some(x => x.k === c.k)) team.push({ k: c.k, lvl: lvl + (i === n - 1 ? 2 : 0), tm: TEMP_KEYS[Math.floor(r() * TEMP_KEYS.length)], item: i === n - 1 ? pick(Object.keys(ITEMS), r) : '' }); }
    return team;
  }
  const rivalReady = st => !st.rival || st.rival.day !== W.ymd(now());
  function rivalDone(st, won) {
    st.rival = st.rival || { wins: 0, losses: 0 }; st.rival.day = W.ymd(now());
    const out = [];
    if (won) { st.rival.wins++; const c = 80 + 20 * st.rival.wins; st.coins += c; out.push(`🪙 ${c}`);
      if (Math.random() < 0.35) out.push(dropEgg(st, st.maxWorld)); if (Math.random() < 0.3) { const id = pick(Object.keys(ITEMS)); addItem(st, id); out.push(`${ITEMS[id].i} ${ITEMS[id].n}`); }
      W.addLog(st, now(), `⚔️ Beat ${RIVAL} (${st.rival.wins} wins).`, 'win'); }
    else { st.rival.losses = (st.rival.losses || 0) + 1; W.addLog(st, now(), `⚔️ Lost to ${RIVAL}. Rematch tomorrow.`, 'lose'); }
    return out;
  }

  /* ---------- The Directorate: 5 trainers in a row ---------- */
  const DIR_CL = 6;
  const DIRECTORS = [
    { n: 'Director Hale', i: '🕊️', types: ['Angel', 'Human'], d: 'Runs the wards. Patient, tanky, heals a lot.', hi: 'Every ward I run is quiet. Let us keep it that way.', bye: 'Go on, then. The next one is not so gentle.', win: 'Back to your cell. Gently.' },
    { n: 'Director Okoro', i: '😈', types: ['Demon', 'Anomaly'], d: 'Keeps the things nobody else will keep.', hi: 'I keep the things nobody else will touch. You are just one more.', bye: 'Huh. Even my worst ones did not do that.', win: 'Into the deep cells with the rest of them.' },
    { n: 'Director Sung', i: '⚙️', types: ['Machine', 'Virtual'], d: 'Builds the cells. Fast and precise.', hi: 'I built the cell you broke out of. I measured you for the next one.', bye: 'Noted. The next cell will be stronger.', win: 'Exactly as calculated.' },
    { n: 'Director Marsh', i: '🧬', types: ['Hybrid', 'Animalistic'], d: 'Head of field recovery. Hits hard.', hi: 'I have dragged back worse than you. Usually in pieces.', bye: 'Fine. Quill is waiting. Good luck. You will need it.', win: 'Recovered. Bag it.' },
    { n: 'Director-General Quill', i: '🌌', types: ['Cosmic'], d: 'The one who signed Uquna\'s containment order.', boss: true, hi: 'I signed your containment order myself, Uquna. I will sign it again.', bye: '…Then the Foundation answers to you now. Director.', win: 'Order signed. Again.' },
  ];
  const dirOpen = st => W.clearance(st) >= DIR_CL;
  function dirTeam(st, i) {
    const d = DIRECTORS[i], r = W.rng(hash('dir:' + st.seed + ':' + i + ':' + ((st.dir && st.dir.champ) || 0)));
    let pool = D().roster.filter(c => d.types.includes(c.t)).sort((a, b) => b.r - a.r || W.power(b.s, 1) - W.power(a.s, 1));
    if (d.boss) pool = D().roster.filter(c => c.r >= 2).sort((a, b) => W.power(b.s, 1) - W.power(a.s, 1));
    const lvl = W.worldLvl(Math.min(st.maxWorld || 0, D().worlds.length - 1)) + i - (d.boss ? 3 : 0) + 4 * ((st.dir && st.dir.champ) || 0), n = 4, team = [];
    const top = pool.slice(0, Math.max(n + 3, 8));
    while (team.length < n && top.length) { const c = top.splice(Math.floor(r() * top.length), 1)[0]; team.push({ k: c.k, lvl: lvl + (d.boss && !team.length ? 2 : 0), tm: TEMP_KEYS[Math.floor(r() * TEMP_KEYS.length)], item: pick(Object.keys(ITEMS), r), boss: d.boss && team.length === 0 }); }
    return team;
  }
  function dirDone(st, i, won, carry) {
    st.dir = st.dir || { champ: 0, best: 0, run: null };
    if (!won) { st.dir.run = null; W.addLog(st, now(), `🏛️ The Directorate stopped you at ${DIRECTORS[i].n}.`, 'lose'); return []; }
    const out = [], c = 200 + 100 * i; st.coins += c; out.push(`🪙 ${c}`); st.dir.best = Math.max(st.dir.best, i + 1);
    if (i < DIRECTORS.length - 1) { st.dir.run = { stage: i + 1, carry }; return out; }
    st.dir.run = null; st.dir.champ++; st.coins += 1000; out.push('🪙 1000', '🏆 Director title'); out.push(dropEgg(st, D().worlds.length - 1));
    for (const id of ['strap', 'charm']) addItem(st, id); out.push('🎗️ Focus Strap', '🔶 Power Charm');
    W.addLog(st, now(), `🏆 You beat the whole Directorate! Uquna is Director (${st.dir.champ}×). +${Math.min(3, st.dir.champ) * 5}% squad power for good.`, 'catch');
    return out;
  }

  /* ---------- 👟 Buddy walk: your Buddy walks with your real steps ---------- */
  const BUD_HEART = 1500, BUD_FIND = 5000, BUD_LVL = 10000;
  function budWalk(st, add) {
    if (!st.bud || !st.dex[st.bud.k] || !(add > 0)) return;
    const b = st.bud, d = st.dex[b.k], c = W.byKey(b.k), before = b.walk || 0, day = W.ymd(now()); b.walk = before + add;
    if (!b.today || b.today.day !== day) b.today = { day, steps: 0 }; b.today.steps += add;
    const cross = n => Math.floor(b.walk / n) - Math.floor(before / n);
    const h = cross(BUD_HEART); if (h > 0) W.addHearts(st, h, now(), 'walking together');
    const l = cross(BUD_LVL); if (l > 0 && c) { d.lvl = Math.min(100, (d.lvl || 1) + l); W.addLog(st, now(), `👟 ${c.n} grew to Lv ${d.lvl} from walking with you.`, 'catch'); }
    const finds = []; for (let i = 0; i < Math.min(5, cross(BUD_FIND)); i++) { const r = Math.random();
      if (r < 0.15) finds.push(dropEgg(st, st.maxWorld)); else if (r < 0.5) { st.coins += 60; finds.push('🪙 60'); } else if (r < 0.8) { st.cells += 2; finds.push('🧪 2 cells'); } else { st.berries += 1; finds.push('🫐 a berry'); } }
    if (finds.length && c) { b.news = (b.news || []).concat(finds.map(f => ({ t: now(), f }))).slice(-8); W.addLog(st, now(), `🎒 On your walk, ${c.n} found ${finds.join(', ')}.`, 'catch'); }
  }
  const budNext = st => { const w = (st.bud && st.bud.walk) || 0; return { heart: BUD_HEART - w % BUD_HEART, find: BUD_FIND - w % BUD_FIND, lvl: BUD_LVL - w % BUD_LVL, km: w * 0.00075 }; };

  /* ---------- 🕳️ Daily dungeon: 5 floors, one run a day, a chest at the bottom ---------- */
  const DUN_FLOORS = 5, DUN_SIZE = [1, 2, 2, 3, 2];
  function dunToday(st) { const day = W.ymd(now()); if (!st.dun || st.dun.day !== day) st.dun = { day, floor: 0, carry: null, state: 'open', best: (st.dun && st.dun.best) || 0, runs: (st.dun && st.dun.runs) || 0 }; return st.dun; }
  const dunType = () => W.TYPES[hash('dun:' + W.ymd(now())) % W.TYPES.length];
  function dunTeam(st, i) {
    const day = W.ymd(now()), r = W.rng(hash('dun:' + st.seed + ':' + day + ':' + i)), type = dunType(), pool = D().roster.filter(c => c.w <= Math.max(1, st.maxWorld || 0));
    const top = Object.values(st.dex).map(m => m.lvl).sort((a, b) => b - a).slice(0, 4), avg = top.length ? top.reduce((a, b) => a + b, 0) / top.length : st.lvl;
    const lvl = Math.max(3, Math.round(Math.max(avg, st.lvl * 0.8)) - 4 + Math.round(i * 1.5)), typed = pool.filter(c => c.t === type), from = typed.length >= 3 ? typed : pool, team = [];
    if (i === DUN_FLOORS - 1) { const big = pool.filter(c => c.r >= 2), c = (big.length ? big : pool)[Math.floor(r() * (big.length || pool.length))]; team.push({ k: c.k, lvl: lvl + 2, boss: true, tm: TEMP_KEYS[Math.floor(r() * TEMP_KEYS.length)], item: pick(Object.keys(ITEMS), r) }); }
    let guard = 0; while (team.length < DUN_SIZE[i] && guard++ < 50) { const c = from[Math.floor(r() * from.length)]; if (!team.some(x => x.k === c.k)) team.push({ k: c.k, lvl, tm: TEMP_KEYS[Math.floor(r() * TEMP_KEYS.length)] }); }
    return team;
  }
  function dunDone(st, i, won, carry) {
    const g = dunToday(st), out = [];
    if (!won) { g.state = 'lost'; g.carry = null; W.addLog(st, now(), `🕳️ Your squad got knocked out on dungeon floor ${i + 1}. A new dungeon opens tomorrow.`, 'lose'); return out; }
    st.total.floors = (st.total.floors || 0) + 1; g.best = Math.max(g.best || 0, i + 1);
    const c = 30 + 20 * i; st.coins += c; out.push(`🪙 ${c}`);
    if (i < DUN_FLOORS - 1) { g.floor = i + 1; g.carry = carry; return out; }
    g.state = 'won'; g.carry = null; g.runs = (g.runs || 0) + 1;
    st.coins += 300; st.cells += 3; st.berries += 2; out.push('🎁 Chest: 🪙 300', '🧪 3 cells', '🫐 2 berries');
    const r = Math.random(), e = addEgg(st, eggFor(st, st.maxWorld, r < 0.6 ? 2 : 3)); out.push(e ? `🥚 a ${eggKind(e).n}` : '🪙 100 (egg storage full)'); if (!e) st.coins += 100;
    if (Math.random() < 0.4) { const id = pick(Object.keys(ITEMS)); addItem(st, id); out.push(`${ITEMS[id].i} ${ITEMS[id].n}`); }
    W.addLog(st, now(), `🕳️ Cleared all ${DUN_FLOORS} dungeon floors and opened the chest!`, 'catch');
    return out;
  }

  /* ---------- 🗓 Weekly challenge: one bigger goal a week ---------- */
  const weekNo = t => { const d = new Date(t), dn = Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 864e5); return Math.floor((dn + 3) / 7); };
  const weekSteps = () => { const t = now(), d = new Date(t), back = (d.getDay() + 6) % 7; let n = 0; for (let i = 0; i <= back; i++) n += stepsOn(W.ymd(t - i * 864e5)); return n; };
  const WEEKLY = [
    { id: 'hatch', i: '🥚', t: n => `Hatch ${n} eggs`, need: [3, 4, 6], val: st => (st.total.hatched || 0) },
    { id: 'new', i: '📖', t: n => `Add ${n} new creatures to your collection`, need: [2, 3, 5], val: st => Object.keys(st.dex).length },
    { id: 'steps', i: '👟', t: n => `Walk ${n.toLocaleString()} steps this week`, need: [35000, 50000, 70000], val: () => weekSteps(), abs: true },
    { id: 'floors', i: '🕳️', t: n => `Clear ${n} dungeon floors`, need: [8, 12, 16], val: st => (st.total.floors || 0) },
    { id: 'rival', i: '⚔️', t: n => `Beat ${RIVAL} ${n} times`, need: [3, 4, 5], val: st => ((st.rival && st.rival.wins) || 0) },
  ];
  function weekly(st) {
    const wk = weekNo(now()), h = hash('wch:' + st.seed + ':' + wk);
    if (!st.weekly || st.weekly.wk !== wk) { const k = WEEKLY[h % WEEKLY.length]; st.weekly = { wk, id: k.id, need: k.need[(h >> 4) % 3], base: k.abs ? 0 : k.val(st), claimed: false }; }
    const w = st.weekly, k = WEEKLY.find(x => x.id === w.id) || WEEKLY[0], d = new Date(now());
    return { k, text: k.t(w.need), icon: k.i, need: w.need, have: Math.min(w.need, Math.max(0, k.val(st) - w.base)), claimed: w.claimed, daysLeft: 7 - ((d.getDay() + 6) % 7) };
  }
  function weeklyClaim(st) {
    const w = weekly(st); if (w.claimed || w.have < w.need) return null; st.weekly.claimed = true;
    const out = []; st.coins += 500; st.cells += 3; out.push('🪙 500', '🧪 3 cells');
    const e = addEgg(st, eggFor(st, st.maxWorld, Math.random() < 0.5 ? 2 : 3)); out.push(e ? `🥚 a ${eggKind(e).n}` : '🪙 100'); if (!e) st.coins += 100;
    W.addLog(st, now(), `🗓 Weekly challenge done: ${w.text}!`, 'catch'); return out;
  }

  /* ---------- trade codes ---------- */
  const b64 = s => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const unb64 = s => decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))));
  function tradeCode(st, k, from) { const m = st.dex[k]; if (!m) return ''; return 'UQW1.' + b64(JSON.stringify({ k, l: m.lvl, tm: tempOf(st, k), b: m.breach ? 1 : 0, f: String(from || 'a friend').slice(0, 24), id: Math.random().toString(36).slice(2, 9) })); }
  function readTrade(code) { try { const s = String(code || '').trim().replace(/^.*?(UQW1\.)/, '$1'); if (!s.startsWith('UQW1.')) return null; const o = JSON.parse(unb64(s.slice(5).split(/[\s#&]/)[0])); return W.byKey(o.k) ? o : null; } catch (e) { return null; } }
  function receive(st, code) {
    const o = readTrade(code); if (!o) return { err: 'That isn’t a Wilds trade code.' };
    st.trades = st.trades || []; if (st.trades.includes(o.id)) return { err: 'You already received this one.' };
    const c = W.byKey(o.k), res = W.addToDex(st, c, Math.max(1, Math.min(o.l, 100)), now(), !!o.b);
    if (res === 'new') st.dex[c.k].tm = TEMPS[o.tm] ? o.tm : pick(TEMP_KEYS);
    st.dex[c.k].traded = (st.dex[c.k].traded || 0) + 1; st.trades.push(o.id); if (st.trades.length > 200) st.trades.shift();
    W.addLog(st, now(), `🔁 ${o.f} sent you ${o.b ? 'a ⚠ Breach ' : ''}${c.n} (Lv ${o.l}).`, 'catch');
    return { c, res, from: o.f };
  }

  /* sprites with attack and knocked-out poses (wilds/sprites/pose/NAME_atk.webp and NAME_ko.webp) */
  const POSES = ["anhero", "beakon", "skullfrog", "anigari", "ano", "blackbird", "caspic", "chaser", "conquer", "copyright", "dethtech", "devic", "doghunter", "dollion", "doommaster", "envival", "eyianix", "felodese", "flick", "furnace", "glacier", "glitch", "gloom", "goodbye", "hemo", "hole", "hole_devil", "hush", "ixis", "izumi", "kuikya", "limit", "lycion", "marrowline", "mothermushroom", "painter", "parda", "radiant", "rainbowripper", "redwalker", "reflux", "renku", "ronin", "seam", "serpentine", "sna", "snavo", "soundemon", "stitchheart", "tangler", "tomb", "toon", "tulu", "unbreakable", "uquna", "veinripper", "vor", "walker", "weepingangel", "whorl", "xainbow"];
  window.WB = { POSES, TEMPS, TEMP_KEYS, tempOf, tempText, ITEMS, giveItem, addItem, bag, parseMove, movesOf, moveLabel, fighter, start, turn, A, E, effOf,
    env, envWeight, envText, V6_FROM, EGG_STEPS, EGG_MAX, EGG_KIND, eggKind, eggTier, eggRar, incs, freeInc, addEgg, eggFor, setInc, hatch, dailyEggReady, walkEggReady, claimEgg, budNext, BUD_HEART, BUD_FIND, DUN_FLOORS, dunToday, dunType, dunTeam, dunDone, weekly, weeklyClaim, eggWeek, stepStreak, STREAK_STEPS, streakEggReady, INC_PRICE, buyInc, stepsOn, dropEgg, walkEggs, RIVAL, rivalLine, rivalTeam, rivalReady, rivalDone,
    DIRECTORS, DIR_CL, dirOpen, dirTeam, dirDone, tradeCode, readTrade, receive, RAID_TURNS, RAID_TRIES, RAID_MARKS, TITAN, raidTries, raidStart, raidDone, formMoves };
})();
