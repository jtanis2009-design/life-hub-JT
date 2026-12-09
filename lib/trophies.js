/* 🏆 Trophies across all of Uquna. Each has bronze / silver / gold goals.
   Unlock times are kept in hub.trophies ({ id: { 1: time, 2: time, 3: time } }); the best value ever reached in hub.trophies.best,
   so a streak you once had keeps its trophy. */
(function () {
  const eur = v => '€' + Math.round(v).toLocaleString();
  const sum = a => a.reduce((x, y) => x + (+y || 0), 0);
  const stepHist = () => { const h = Object.assign({}, ((K.get('steps', {}) || {}).hist) || {}), w = (K.get('watch', null) || {}).days || {}; for (const d in w) if (w[d] && +w[d].steps > (+h[d] || 0)) h[d] = +w[d].steps; return h; };
  const wilds = () => K.get('wilds', null) || {};
  const done = c => { try { return c.all().filter(x => x.done).length; } catch (e) { return 0; } };
  function walkStreak() { const h = stepHist(); let n = 0, d = K.ymd(); if ((+h[d] || 0) >= 5000) n++; for (let i = 1; i < 800; i++) { d = K.addDays(K.ymd(), -i); if ((+h[d] || 0) >= 5000) n++; else break; } return n; }

  /* [id, icon, name, category, goals, value(), description(goal), format] */
  const DEFS = [
    ['todo', '✅', 'To-do crusher', 'School & Work', [25, 100, 500], () => done(K.tasks), g => `Finish ${g} to-dos`],
    ['hw', '📚', 'Homework hero', 'School & Work', [10, 50, 200], () => done(K.homework), g => `Finish ${g} homework tasks`],
    ['shifts', '💼', 'Hard worker', 'School & Work', [5, 25, 100], () => { try { return K.shifts.all().filter(s => s.date <= K.ymd()).length; } catch (e) { return 0; } }, g => `Work ${g} shifts`],
    ['gym', '🏋️', 'Gym regular', 'Health', [5, 25, 100], () => (K.raw('wl_ses', []) || []).filter(s => s.finishedAt).length, g => `Finish ${g} workouts`],
    ['steps', '👟', 'Walker', 'Health', [100000, 500000, 2000000], () => sum(Object.values(stepHist())), g => `Walk ${g.toLocaleString()} steps in total`],
    ['bigday', '🚀', 'Big day', 'Health', [10000, 15000, 25000], () => Math.max(0, ...Object.values(stepHist()).map(Number)), g => `Walk ${g.toLocaleString()} steps in one day`],
    ['walkstreak', '🔥', 'On a roll', 'Health', [7, 30, 100], walkStreak, g => `5,000+ steps ${g} days in a row`],
    ['habit', '🌱', 'Habit streak', 'Health', [7, 30, 100], () => { try { return Math.max(0, ...K.habits.all().filter(h => !h.archived).map(h => K.habitStreak(h) || 0)); } catch (e) { return 0; } }, g => `Keep one habit going ${g} days in a row`],
    ['sleep', '😴', 'Sleep tracker', 'Health', [7, 30, 100], () => { try { return K.sleepLog.all().filter(e => e.wake).length; } catch (e) { return 0; } }, g => `Log ${g} nights of sleep`],
    ['saver', '🐷', 'Saver', 'Money', [50, 250, 1000], () => { try { return sum(K.savings.all().map(g => K.num(g.saved))); } catch (e) { return 0; } }, g => `Save ${eur(g)} in your savings goals`, eur],
    ['books', '🧾', 'Bookkeeper', 'Money', [20, 100, 500], () => { try { return K.money.all().length; } catch (e) { return 0; } }, g => `Log ${g} money entries`],
    ['caught', '🌿', 'Collector', 'Games', [25, 75, 130], () => Object.keys(wilds().dex || {}).length, g => `Catch ${g} different creatures in Wilds`],
    ['wlvl', '⭐', 'Wilds veteran', 'Games', [10, 30, 60], () => wilds().lvl || 0, g => `Get Uquna to level ${g} in Wilds`],
    ['hatched', '🥚', 'Hatcher', 'Games', [5, 25, 100], () => (wilds().total || {}).hatched || 0, g => `Hatch ${g} eggs`],
    ['shiny', '✨', 'Shiny hunter', 'Games', [1, 3, 10], () => Object.values(wilds().dex || {}).filter(m => m.shiny || (m.looks || []).includes('sh')).length, g => `Own ${g} Shiny creature${g > 1 ? 's' : ''}`],
    ['dungeon', '🕳️', 'Dungeon diver', 'Games', [1, 10, 30], () => ((wilds().dun || {}).runs || 0), g => `Clear the daily dungeon ${g} time${g > 1 ? 's' : ''}`],
    ['buddy', '👟', 'Walking buddy', 'Games', [10, 100, 500], () => Math.floor((((wilds().bud || {}).walk) || 0) * 0.00075), g => `Walk ${g} km with your Wilds Buddy`],
    ['cans', '🥤', 'Can collector', 'Games', [5, 15, 40], () => new Set((K.get('monster', []) || []).map(m => m.can)).size, g => `Try ${g} different Monster cans`],
    ['chess', '♟️', 'Chess player', 'Games', [1, 10, 50], () => { const c = (K.get('chess', null) || {}).cfg || {}; return sum(Object.values(c.wins || {})); }, g => `Win ${g} chess game${g > 1 ? 's' : ''}`],
    ['anime', '🎬', 'Binge watcher', 'Games', [25, 100, 500], () => { try { return sum(K.anime.all().map(x => sum(Object.values(x.log || {})))); } catch (e) { return 0; } }, g => `Watch ${g} anime episodes`],
    ['level', '💫', 'Uquna level', 'Uquna', [5, 15, 30], () => { try { return K.xp().level || 0; } catch (e) { return 0; } }, g => `Reach level ${g} in Uquna`],
    ['notes', '📝', 'Note taker', 'Uquna', [10, 50, 200], () => { try { return K.notes.all().length; } catch (e) { return 0; } }, g => `Write ${g} notes`],
  ];

  let lastNew = [];
  function check() {
    const got = K.get('trophies', {}) || {}, best = K.get('trophies.best', {}) || {}, now = Date.now(), out = []; lastNew = [];
    let changed = false;
    for (const [id, i, n, cat, goals, val, d, fmt] of DEFS) {
      let v = 0; try { v = +val() || 0; } catch (e) {}
      if (v > (best[id] || 0)) { best[id] = v; changed = true; } v = Math.max(v, best[id] || 0);
      const tier = goals.filter(g => v >= g).length; got[id] = got[id] || {};
      for (let k = 1; k <= tier; k++) if (!got[id][k]) { got[id][k] = now; changed = true; lastNew.push({ id, i, n, tier: k }); }
      out.push({ id, i, n, cat, goals, val: v, d, fmt, tier });
    }
    if (changed) { K.put('trophies', got); K.put('trophies.best', best); }
    return out;
  }
  /* for Today: a toast for trophies unlocked since last time */
  function announce() {
    const list = check(); const fresh = lastNew; if (!fresh.length) return list;
    const T = ['', 'Bronze', 'Silver', 'Gold'], top = fresh.slice().sort((a, b) => b.tier - a.tier)[0];
    if (!K.get('trophies.intro', false)) { K.put('trophies.intro', true); K.toast(`🏆 You already earned ${fresh.length} troph${fresh.length > 1 ? 'ies' : 'y'}! See them in Apps → Trophies`); }
    else K.toast(fresh.length > 1 ? `🏆 ${fresh.length} new trophies, like ${top.i} ${top.n} (${T[top.tier]})` : `🏆 New trophy: ${top.i} ${top.n} (${T[top.tier]})`);
    return list;
  }
  window.Trophies = { DEFS, check, announce, got: () => K.get('trophies', {}) || {} };
})();
