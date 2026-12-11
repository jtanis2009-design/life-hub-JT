/* Overwatch stats via OverFast (free, unofficial: reads your PUBLIC Overwatch career profile by BattleTag).
   Saves a daily snapshot in hub.owsnaps so Uquna can show what changed per day (your game log). */
(function () {
  if (window.OW) return;
  var ROOTURL = ''; try { ROOTURL = ((document.currentScript && document.currentScript.src) || location.href).replace(/lib\/ow\.js.*$/, '').replace(/[^/]*$/, ''); } catch (e) {}
  var API = 'https://overfast-api.tekrop.fr/';
  var J = function (k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
  var S = function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); localStorage.setItem('hub.changedAt', String(Date.now())); } catch (e) {} };
  var ymd = function (d) { d = d || new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
  var cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; };
  /* "Name#12345" → "Name-12345" */
  function tagId(tag) { return encodeURIComponent(String(tag || '').trim().replace('#', '-')); }
  async function get(path) {
    var r = await fetch(API + path), j = await r.json().catch(function () { return {}; });
    if (r.status === 404) throw Object.assign(new Error('notfound'), { code: 404 });
    if (r.status === 429) throw Object.assign(new Error('Overwatch stats are busy. Try again in a few minutes.'), { code: 429 });
    if (!r.ok) throw new Error((j.error && (j.error.error || j.error)) || j.error || 'Overwatch stats unavailable (' + r.status + ')');
    return j;
  }
  /* add two stats summaries together (games, wins, time, totals), then work out win rate, KDA and per-10-minute averages again */
  function sum(x, y) { var o = {}, keys = Object.keys(x || {}).concat(Object.keys(y || {}));
    keys.forEach(function (k) { if (k in o) return; var u = (x || {})[k], v = (y || {})[k];
      if (typeof u === 'number' || typeof v === 'number') o[k] = (+u || 0) + (+v || 0); else if ((u && typeof u === 'object') || (v && typeof v === 'object')) o[k] = sum(u, v); });
    return o; }
  function fix(g) { if (!g) return g; var t = g.total || {};
    g.winrate = g.games_played ? Math.round(g.games_won / g.games_played * 10000) / 100 : 0;
    g.kda = t.deaths ? Math.round(((t.eliminations || 0) + (t.assists || 0)) / t.deaths * 100) / 100 : 0;
    g.average = {}; if (g.time_played) for (var k in t) g.average[k] = Math.round(t[k] / (g.time_played / 600) * 100) / 100;
    return g; }
  function merge(a, b) {
    if (!(a && a.general)) return b && b.general ? b : a; if (!(b && b.general)) return a;
    var out = { general: fix(sum(a.general, b.general)), roles: {}, heroes: {} };
    ['roles', 'heroes'].forEach(function (part) { var ks = Object.keys(a[part] || {}).concat(Object.keys(b[part] || {}));
      ks.forEach(function (k) { if (!out[part][k]) out[part][k] = fix(sum((a[part] || {})[k], (b[part] || {})[k])); }); });
    return out;
  }
  function rankText(r) { return r && r.division ? (r.division === 'ultimate' ? 'Champion' : cap(r.division)) + ' ' + r.tier : ''; }
  function ranks(summary) {
    var c = (summary && summary.competitive) || {}, out = {};
    ['pc', 'console'].forEach(function (p) { var x = c[p]; if (!x) return; ['tank', 'damage', 'support', 'open'].forEach(function (role) { if (x[role]) out[(p === 'console' ? 'console ' : '') + role] = rankText(x[role]); }); if (x.season) out.season = x.season; });
    return out;
  }
  function gen(stats) { var g = stats && stats.general; var t = (g && g.total) || {}; return g ? { gp: g.games_played || 0, gw: g.games_won || 0, gl: g.games_lost || 0, tp: g.time_played || 0, de: t.deaths || 0, el: t.eliminations || 0 } : null; }
  async function fetchAll(tag) {
    var id = tagId(tag);
    /* everything at once (not one after another): the summary plus PC and console stats, added up below */
    var sumReq = get('players/' + id + '/summary'), reqs = [];
    ['quickplay', 'competitive'].forEach(function (m) { ['pc', 'console'].forEach(function (pl) { reqs.push(get('players/' + id + '/stats/summary?gamemode=' + m + '&platform=' + pl).catch(function () { return null; })); }); });
    var summary = await sumReq, res = await Promise.all(reqs);
    var data = { summary: summary, qp: merge(res[0], res[1]), comp: merge(res[2], res[3]), at: Date.now(), v: 2,
      platforms: { pc: { qp: gen(res[0]), comp: gen(res[2]) }, console: { qp: gen(res[1]), comp: gen(res[3]) } } };
    data.private = !(gen(res[0]) || gen(res[1]));
    try { localStorage.setItem('hub.ow.cache', JSON.stringify(data)); } catch (e) {}
    snapshot(data);
    return data;
  }
  /* one snapshot per day (the latest of that day wins) */
  function snapshot(data) {
    if (data.private) return;
    var snaps = J('hub.owsnaps', []) || [], d = ymd();
    var snap = { v: 2, d: d, at: Date.now(), qp: gen(data.qp), comp: gen(data.comp), ranks: ranks(data.summary), endorse: ((data.summary || {}).endorsement || {}).level || 0 };
    snaps = snaps.filter(function (s) { return s.d !== d; }).concat(snap).sort(function (a, b) { return a.d < b.d ? -1 : 1; }).slice(-400);
    S('hub.owsnaps', snaps);
  }
  async function heroes() {
    var c = J('hub.owheroes', null);
    if (c && c.list && c.v === 2 && Date.now() - c.at < 7 * 864e5) return c.list;
    try { var list = await get('heroes'); S('hub.owheroes', { v: 2, at: Date.now(), list: list.map(function (h) { return { key: h.key, name: h.name, role: h.role, subrole: h.subrole || '', portrait: h.portrait, modes: h.gamemodes || [] }; }) }); return J('hub.owheroes').list; }
    catch (e) { return (c && c.list) || []; }
  }
  /* 🗓 seasons. Overwatch 2 counted Season 1–20 (2022–2025). In February 2026 the "2" was dropped and every year now
     starts again at Season 1, so a season is "OW2 Season 14" (key "14") or "2026 Season 6" (key "2026-6"). */
  var NEW_ERA = '2026-02-10';
  var SEASONS = [
    { id: '2026-1', name: 'Reign of Talon begins', start: '2026-02-10', notes: ['Overwatch 2 becomes just Overwatch and seasons start again at 1', 'Full competitive rank reset for the new year'] },
    { id: '2026-6', name: 'Chasing Shadows', start: '2026-12-08', hero: 'hudson', notes: [
      'New Damage hero: Hudson, an omnic detective (Specialist) with the Interrogator pistol, a High Line grapple and a Weatherproof umbrella that blocks damage',
      '6v6 Role Queue Competitive mini-season for 4 weeks (until early January), with its own balance patch',
      'Balance changes for 39 heroes in 5v5, hero ban phase now 15 seconds',
      'Blizzard World rework and the Winter Wanderland holiday event',
      'Last season of 2026: 2027 Season 1 starts around February with a full rank reset'] },
  ];
  /* season number from Blizzard + the day it was seen → our key */
  function seasonId(n, d) {
    n = +n; if (!n) return ''; d = d || ymd();
    if (d < NEW_ERA && n <= 20) return String(n);
    if (n >= 1000) { var t = String(n); return (2000 + +t.slice(0, 2)) + '-' + (+t.charAt(2)); }   /* Blizzard now sends e.g. 2666 = 2026, Season 6 */
    if (n > 20) n = n - 20;                                      /* in case Blizzard keeps counting on (21 = 2026 Season 1) */
    var y = +d.slice(0, 4), m = +d.slice(5, 7); if (m <= 2 && n >= 5) y--;   /* January: still last year's final season */
    return y + '-' + n;
  }
  function seasonSort(id) { var m = String(id).match(/^(\d{4})-(\d+)$/); return m ? +m[1] * 100 + +m[2] : +id; }
  function seasonInfo(id) { for (var i = 0; i < SEASONS.length; i++) if (SEASONS[i].id === id) return SEASONS[i]; return null; }
  function seasonLabel(id, short) { var m = String(id).match(/^(\d{4})-(\d+)$/), inf = seasonInfo(id);
    return m ? (short ? 'S' + m[2] + ' ' + m[1] : m[1] + ' · Season ' + m[2] + (inf ? ': ' + inf.name : '')) : (short ? 'OW2 S' + id : 'Overwatch 2 · Season ' + id); }
  /* the season going on now (newest one that started) */
  function seasonNow() { var t = ymd(), cur = null; SEASONS.forEach(function (x) { if (x.start <= t) cur = x; }); return cur; }
  /* 📊 everyone's hero stats (pick, win and ban rate) for a mode, region, rank and role. Kept 3 hours on this device only. */
  async function meta(o) {
    var q = 'platform=' + (o.platform || 'pc') + '&gamemode=' + (o.mode || 'competitive') + '&region=' + (o.region || 'europe') + (o.div && o.mode !== 'quickplay' ? '&competitive_division=' + o.div : '') + (o.role && o.role !== 'all' ? '&role=' + o.role : '');
    var all = J('lhow.meta', {}) || {}, c = all[q];
    if (c && Date.now() - c.at < 3 * 36e5) return c.list;
    try { var list = await get('heroes/stats?' + q); for (var k in all) if (Date.now() - all[k].at > 864e5) delete all[k]; all[q] = { at: Date.now(), list: list }; try { localStorage.setItem('lhow.meta', JSON.stringify(all)); } catch (e) {} return list; }
    catch (e) { if (c) return c.list; throw e; }
  }
  /* one hero's details: health, abilities, perks, story. Kept 7 days on this device. */
  async function hero(key) {
    var all = J('lhow.hero', {}) || {}, c = all[key];
    if (c && Date.now() - c.at < 7 * 864e5) return c.d;
    try { var d = await get('heroes/' + encodeURIComponent(key)); var x = { name: d.name, role: d.role, subrole: d.subrole, portrait: d.portrait, hp: d.hitpoints, location: d.location, age: d.age, description: d.description,
        abilities: (d.abilities || []).map(function (a) { return { name: a.name, text: a.description, icon: a.icon }; }), perks: d.perks || null };
      all[key] = { at: Date.now(), d: x }; var ks = Object.keys(all); if (ks.length > 20) delete all[ks[0]]; try { localStorage.setItem('lhow.hero', JSON.stringify(all)); } catch (e) {} return x; }
    catch (e) { if (c) return c.d; throw e; }
  }
  /* quietly update once an hour from any page */
  /* 🔔 tell the phone about a new evening summary or patch notes from the PC helper (once each) */
  function news() {
    var K = window.K; if (!K || !K.showNotification || !(K.notifyOn && K.notifyOn())) return;
    var seen = J('hub.ownews', {}) || {}, ch = false, page = ROOTURL + 'overwatch/';
    var ss = (J('hub.owsessions', []) || []).filter(function (x) { return x && x.end; }).sort(function (a, b) { return b.end - a.end; })[0];
    if (ss && ss.id !== seen.sess && Date.now() - ss.end < 2 * 864e5) { seen.sess = ss.id; ch = true;
      K.showNotification('🎮 ' + (ss.headline || 'Overwatch session: ' + ss.w + 'W ' + ss.l + 'L'), (ss.games + ' games · ' + ss.w + 'W ' + ss.l + 'L') + (ss.tomorrow ? ' · Next time: ' + ss.tomorrow : ''), page, 'owsess-' + ss.id); }
    var pt = J('hub.owpatch', null);
    if (pt && pt.hash && pt.hash !== seen.patch && !pt.first) { seen.patch = pt.hash; ch = true; var mine = pt.mine || [];
      K.showNotification('📰 Overwatch patch' + (pt.title ? ': ' + pt.title : ''), mine.length ? mine.slice(0, 3).map(function (m) { return (m.kind === 'buff' ? '⬆ ' : m.kind === 'nerf' ? '⬇ ' : '↔ ') + m.hero + ': ' + m.change; }).join(' · ') : 'Nothing for your heroes.', page, 'owpatch'); }
    else if (pt && pt.hash && pt.hash !== seen.patch) { seen.patch = pt.hash; ch = true; }
    if (ch) S('hub.ownews', seen);
  }
  /* 🌙 school nights: tell the PC helper when to wrap up (from tomorrow's first lesson and your sleep goal) */
  function bedPlan() {
    var K = window.K; if (!K || !K.bedtimeFor || !K.lessonsOn) return;
    try { var today = ymd(), tmr = K.addDays(today, 1), b = K.bedtimeFor(tmr), old = J('hub.owbed', null) || {};
      var o = b && b.first ? { d: today, bed: K.hm(b.bed), last: K.hm(new Date(b.bed.getTime() - 30 * 60000)), school: b.first.start, on: old.on !== false } : { d: today, none: true, on: old.on !== false };
      if (JSON.stringify(o) !== JSON.stringify(old)) S('hub.owbed', o); } catch (e) {}
  }
  async function auto() {
    bedPlan();
    news();
    var cfg = J('hub.ow', {}) || {}; if (!cfg.tag || !navigator.onLine) return;
    var snaps = J('hub.owsnaps', []) || [], last = snaps.length ? snaps[snaps.length - 1].at : 0;
    if (Date.now() - last < 36e5) return;
    try { await fetchAll(cfg.tag); } catch (e) {}
  }
  /* 💪 Gamer Gains: deaths (and losses) since you last cleared them become forearm reps */
  function gainsCfg() { return Object.assign({ on: true, perDeath: 2, perLoss: 10, perWin: 0, max: 150, ex: 'Hammer curls', set: 15 }, J('hub.owgains', {}) || {}); }
  function totals(d) { var a = 0, b = 0, c = 0, w = 0; if (!d) return null; ['qp', 'comp'].forEach(function (k) { var x = gen(d[k]); if (x) { a += x.de; b += x.gl; c += x.gp; w += x.gw; } }); return { de: a, gl: b, gp: c, gw: w }; }
  /* the PC helper logs every match (all modes, with deaths when it saw the scoreboard): when it's in use, count from those
     instead of Blizzard's profile (which misses 6v6 / Open Queue), so nothing is counted twice */
  function logged() { var l = J('hub.owmatches', []) || []; return Array.isArray(l) ? l : []; }
  function usesPc() { var since = Date.now() - 21 * 864e5; return logged().some(function (m) { return m.src === 'pc' && m.at > since; }); }
  function gainsOwed() {
    var c = gainsCfg(); if (!c.on) return null;
    if (usesPc()) {
      if (!c.baseAt) { c.baseAt = Date.now(); S('hub.owgains', c); return { reps: 0, deaths: 0, losses: 0, games: 0, cfg: c, fresh: true, src: 'pc' }; }
      var ms = logged().filter(function (m) { return m.at > c.baseAt; }), dd = 0, ll = 0, ww = 0, ns = 0;
      ms.forEach(function (m) { if (m.d != null && m.d !== '') dd += +m.d || 0; else ns++; if (m.result === 'loss') ll++; if (m.result === 'win') ww++; });
      var r = Math.min(c.max, Math.round(dd * c.perDeath + ll * c.perLoss - ww * c.perWin));
      return { reps: Math.max(0, r), deaths: dd, losses: ll, wins: ww, games: ms.length, noStats: ns, cfg: c, src: 'pc' };
    }
    var cache = J('hub.ow.cache', null), now = totals(cache); if (!now) return null;
    if (!c.base || now.gp < (c.base.gp || 0)) { c.base = now; c.baseAt = c.baseAt || Date.now(); S('hub.owgains', c); return { reps: 0, deaths: 0, losses: 0, games: 0, cfg: c, fresh: true }; }   /* first time (or reset): start counting from now */
    var deaths = Math.max(0, now.de - c.base.de), losses = Math.max(0, now.gl - c.base.gl), wins = Math.max(0, (now.gw || 0) - (c.base.gw || 0)), games = Math.max(0, now.gp - c.base.gp);
    var reps = Math.min(c.max, Math.round(deaths * c.perDeath + losses * c.perLoss - wins * c.perWin));
    return { reps: Math.max(0, reps), deaths: deaths, losses: losses, wins: wins, games: games, cfg: c };
  }
  function gainsDone() { var o = gainsOwed(), c = gainsCfg(), now = totals(J('hub.ow.cache', null)); if (now) c.base = now; c.baseAt = Date.now(); c.log = (c.log || []).concat({ at: Date.now(), reps: o ? o.reps : 0, ex: c.ex }).slice(-200); S('hub.owgains', c); return o; }
  /* ---------- 📊 stats from logged matches (PC helper / screenshots): hub.owmatches ---------- */
  var DIVS = ['bronze', 'silver', 'gold', 'platinum', 'emerald', 'diamond', 'master', 'grandmaster', 'champion'];
  function rankPts(rank, prog) {   /* "Gold 2" + 64% → one number that goes up as you climb */
    var m = String(rank || '').toLowerCase().match(/([a-z]+)\s*(\d)/); if (!m || DIVS.indexOf(m[1]) < 0) return null;
    return DIVS.indexOf(m[1]) * 500 + (5 - +m[2]) * 100 + (+prog || 0);
  }
  function heroNames(m) { var l = (m.heroes && m.heroes.length ? m.heroes : m.hero ? [m.hero] : []).filter(Boolean); return l.map(function (h) { h = typeof h === 'string' ? h : h.hero; return nameCase(h); }).filter(Boolean); }
  /* "D.VA" / "soldier: 76" → "D.Va" / "Soldier: 76" */
  function nameCase(n) { return String(n || '').toLowerCase().replace(/(^|[\s.\-:])(\S)/g, function (m, a, b) { return a + b.toUpperCase(); }); }
  function modeKey(m) { var f = m.fmt && m.fmt !== '5v5' ? ' ' + m.fmt : m.six ? ' 6v6' : '';
    return m.mode === 'comp' ? 'Competitive' + f + (m.queue ? ' ' + cap(m.queue) + ' Queue' : '') : m.mode === 'qp' ? 'Quick Play' + f : m.mode === 'stadium' ? 'Stadium' + (m.ranked ? ' Ranked' : '') : m.mode === 'arcade' ? 'Arcade' : (m.label || 'Other'); }
  function matchStats(from, to) {
    to = to || Date.now() + 1; var l = (J('hub.owmatches', []) || []).filter(function (m) { return m.at >= from && m.at < to; }).sort(function (a, b) { return a.at - b.at; });
    var o = { games: l.length, wins: 0, losses: 0, draws: 0, sec: 0, potg: 0, longest: 0, streak: 0, modes: {}, maps: {}, heroes: {}, mates: {} }, run = 0;
    var add = function (box, k, m) { var x = box[k] = box[k] || { games: 0, wins: 0, losses: 0, sec: 0 }; x.games++; if (m.result === 'win') x.wins++; if (m.result === 'loss') x.losses++; x.sec += m.dur || 0; };
    l.forEach(function (m) {
      if (m.result === 'win') { o.wins++; run = run > 0 ? run + 1 : 1; } else if (m.result === 'loss') { o.losses++; run = run < 0 ? run - 1 : -1; } else if (m.result === 'draw') o.draws++;
      o.longest = Math.max(o.longest, run); o.sec += m.dur || 0; if (m.potg) o.potg++;
      add(o.modes, modeKey(m), m); if (m.map) add(o.maps, m.map, m);
      heroNames(m).forEach(function (h) { add(o.heroes, h, m); });
      (m.team || []).forEach(function (n) { if (n) add(o.mates, String(n), m); });
    });
    o.streak = run;   /* now: +3 = three wins in a row, -2 = two losses in a row */
    var list = function (box, min) { return Object.keys(box).map(function (k) { var x = box[k]; return { name: k, games: x.games, wins: x.wins, losses: x.losses, sec: x.sec, wr: x.wins + x.losses ? Math.round(x.wins / (x.wins + x.losses) * 100) : null }; })
      .filter(function (x) { return x.games >= (min || 1); }).sort(function (a, b) { return b.games - a.games; }); };
    o.modeList = list(o.modes); o.mapList = list(o.maps); o.heroList = list(o.heroes); o.mateList = list(o.mates, 3);
    o.wr = o.wins + o.losses ? Math.round(o.wins / (o.wins + o.losses) * 100) : null;
    o.rank = l.filter(function (m) { return m.rank; }).map(function (m) { return { at: m.at, rank: m.rank, prog: m.prog, change: m.change, role: m.rrole || 'open', pts: rankPts(m.rank, m.prog) }; });
    return o;
  }
  /* a short summary for Uquna's assistant and the weekly review */
  function summary() {
    var d = new Date(), t0 = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(), y0 = new Date(d.getFullYear(), 0, 1).getTime();
    var short = function (o) { return { games: o.games, wins: o.wins, losses: o.losses, draws: o.draws, win_rate: o.wr, hours: Math.round(o.sec / 360) / 10, plays_of_the_game: o.potg, longest_win_streak: o.longest, streak_now: o.streak,
      modes: o.modeList.slice(0, 8), best_maps: o.mapList.filter(function (x) { return x.games >= 2; }).sort(function (a, b) { return b.wr - a.wr; }).slice(0, 5), worst_maps: o.mapList.filter(function (x) { return x.games >= 2; }).sort(function (a, b) { return a.wr - b.wr; }).slice(0, 3),
      heroes: o.heroList.slice(0, 8), played_with: o.mateList.slice(0, 5), rank_progress: o.rank.slice(-6) }; };
    var cp = J('hub.owcp', null);
    return { today: short(matchStats(t0)), last_7_days: short(matchStats(Date.now() - 7 * 864e5)), this_year: short(matchStats(y0)), competitive_points: cp, gamer_gains: gainsOwed() };
  }
  document.addEventListener('hub:synced', function () { try { news(); } catch (e) {} });   /* a summary that arrives while Uquna is open */
  window.OW = { gainsCfg: gainsCfg, gainsOwed: gainsOwed, gainsDone: gainsDone, get: get, fetchAll: fetchAll, heroes: heroes, meta: meta, SEASONS: SEASONS, seasonId: seasonId, seasonSort: seasonSort, seasonInfo: seasonInfo, seasonLabel: seasonLabel, seasonNow: seasonNow, ymd: ymd, hero: hero, rankText: rankText, matchStats: matchStats, summary: summary, rankPts: rankPts, heroNames: heroNames, nameCase: nameCase, modeKey: modeKey, ranks: ranks, gen: gen, tagId: tagId, auto: auto, cap: cap };
})();
