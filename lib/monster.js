/* Monster Energy: the list of cans, plus the link between the Monster tracker and Workout's caffeine.
   Loaded by monster/ (with kit.js) and by workout/ (on its own), so it only uses localStorage directly.
   Monster log: "hub.monster" = [{ id, can, date, created, updated, caf }]   (caf = time of the matching caffeine entry)
   Workout caffeine: "wl_water" = [{ id: 'wa-<date>', date, ml, log, caf: [[time, mg, label], ...] }] */
(function () {
  /* ---------- every Monster can: [id, name, line, can colour, status]
     status: nl = in Dutch shops now, out = sold in other countries, gone = discontinued.
     Tap a can → "Where can I get it?" to change it when the shops change. */
    const CANS = [
    /* Monster Energy (the original line) */
    ['original', 'Monster Energy', 'Original', '#95d600', 'nl'],
    ['zero-sugar', 'Monster Energy Zero Sugar', 'Original', '#2f8fd8', 'nl'],
    ['absolutely-zero', 'Absolutely Zero', 'Original', '#9aa3ad', 'out'],
    ['lo-carb', 'Lo-Carb Monster', 'Original', '#3aa6e0', 'out'],
    ['assault', 'Monster Assault', 'Original', '#b23a3a', 'gone'],
    ['khaos', 'Monster Khaos', 'Original', '#f28c28', 'gone'],
    ['import', 'Monster Import', 'Original', '#1f8a3b', 'gone'],
    ['m3', 'Monster M3', 'Original', '#2b2b2b', 'gone'],
    ['nitro-super-dry', 'Monster Nitro Super Dry', 'Original', '#c0c6cc', 'out'],
    ['nitro-cosmic-peach', 'Monster Nitro Cosmic Peach', 'Original', '#f29e7d', 'out'],
    ['the-doctor', 'The Doctor (VR46)', 'Original', '#ffd200', 'nl'],
    ['lewis-hamilton', 'Lewis Hamilton Zero Sugar', 'Original', '#7a4ccf', 'nl'],
    ['lando-norris', 'Lando Norris Zero Sugar', 'Original', '#d8f000', 'nl'],
    ['fabio-quartararo', 'Fabio Quartararo Zero Sugar', 'Original', '#1b5fbf', 'gone'],
    ['valentino-rossi', 'Valentino Rossi', 'Original', '#ffd200', 'gone'],
    ['salty-lime', 'Monster Salty Lime', 'Original', '#c8e86b', 'out'],
    ['unleaded', 'Unleaded', 'Original', '#9aa3a8', 'gone'],
    ['import-light', 'Import Light', 'Original', '#c9b37a', 'gone'],
    ['monster-mule', 'Monster Mule', 'Original', '#c8a24a', 'gone'],
    ['super-cola', 'Super Cola', 'Original', '#7a1e1e', 'gone'],
    ['lewis-hamilton-zero', 'Lewis Hamilton Zero Sugar', 'Original', '#e8e8e8', 'out'],
    ['nitro-maxx', 'MAXX Super Dry', 'Original', '#3b3b3b', 'gone'],
    ['anti-gravity', 'Extra Strength Anti-Gravity', 'Original', '#8a2be2', 'gone'],
    ['black-ice', 'Extra Strength Black Ice', 'Original', '#2a6fd6', 'gone'],
    ['killer-b', 'Killer B', 'Original', '#f2c200', 'gone'],
    ['cuba-lima', 'Cuba-Lima', 'Original', '#7bc043', 'gone'],
    /* Ultra (zero sugar) */
    ['ultra-white', 'Ultra White (Zero Ultra)', 'Ultra', '#e8ecef', 'nl'],
    ['ultra-paradise', 'Ultra Paradise', 'Ultra', '#7bd24a', 'nl'],
    ['ultra-fiesta', 'Ultra Fiesta Mango', 'Ultra', '#36c2e8', 'nl'],
    ['ultra-rosa', 'Ultra Rosá', 'Ultra', '#f6a6c1', 'nl'],
    ['ultra-watermelon', 'Ultra Watermelon', 'Ultra', '#ff6f7d', 'nl'],
    ['ultra-gold', 'Ultra Gold', 'Ultra', '#e7c15a', 'nl'],
    ['ultra-violet', 'Ultra Violet', 'Ultra', '#8f5bd6', 'nl'],
    ['ultra-peachy-keen', 'Ultra Peachy Keen', 'Ultra', '#ffb48a', 'nl'],
    ['ultra-strawberry-dreams', 'Ultra Strawberry Dreams', 'Ultra', '#c995e8', 'nl'],
    ['ultra-fantasy-ruby-red', 'Ultra Fantasy Ruby Red', 'Ultra', '#d6234a', 'nl'],
    ['ultra-blue-hawaiian', 'Ultra Blue Hawaiian', 'Ultra', '#2fb6d8', 'nl'],
    ['ultra-vice-guava', 'Ultra Vice Guava', 'Ultra', '#ff5fa2', 'out'],
    ['ultra-wild-passion', 'Ultra Wild Passion', 'Ultra', '#ff4fa0', 'out'],
    ['ultra-sunrise', 'Ultra Sunrise', 'Ultra', '#ff9a3c', 'out'],
    ['ultra-red', 'Ultra Red', 'Ultra', '#e0403f', 'gone'],
    ['ultra-blue', 'Ultra Blue', 'Ultra', '#3f7fe0', 'gone'],
    ['ultra-black', 'Ultra Black', 'Ultra', '#4a1d2a', 'gone'],
    ['ultra-citron', 'Ultra Citron', 'Ultra', '#f2e66b', 'gone'],
    ['ultra-sunset', 'Ultra Sunset', 'Ultra', '#ff7a3c', 'gone'],
    /* Juiced */
    ['mango-loco', 'Mango Loco', 'Juiced', '#2ab3e6', 'nl'],
    ['pipeline-punch', 'Pipeline Punch', 'Juiced', '#ff8ab8', 'nl'],
    ['pacific-punch', 'Pacific Punch', 'Juiced', '#f05a3c', 'nl'],
    ['khaotic', 'Khaotic', 'Juiced', '#ff9c1a', 'nl'],
    ['monarch', 'Monarch', 'Juiced', '#ff8c3a', 'nl'],
    ['bad-apple', 'Bad Apple', 'Juiced', '#8bcf3a', 'nl'],
    ['aussie-lemonade', 'Aussie Style Lemonade', 'Juiced', '#f6e04a', 'nl'],
    ['papillon', 'Papillon', 'Juiced', '#ff6fb0', 'out'],
    ['rio-punch', 'Rio Punch', 'Juiced', '#f2b51e', 'out'],
    ['ripper', 'Ripper', 'Juiced', '#ff6a3c', 'out'],
    ['mixxd', 'MIXXD Punch', 'Juiced', '#8c3fd1', 'gone'],
    ['legend', 'Legend Black Cherry', 'Juiced', '#6b1f3a', 'gone'],
    ['viking-berry', 'Viking Berry', 'Juiced', '#7b3fa0', 'out'],
    ['mango-loco-zero', 'Mango Loco Zero Sugar', 'Juiced', '#3fb6c7', 'nl'],
    ['pipeline-punch-zero', 'Pipeline Punch Zero Sugar', 'Juiced', '#ff8fb1', 'out'],
    ['m-80', 'M-80', 'Juiced', '#f7931e', 'gone'],
    /* Reserve */
    ['reserve-watermelon', 'Reserve Watermelon', 'Reserve', '#e8404f', 'nl'],
    ['reserve-white-pineapple', 'Reserve White Pineapple', 'Reserve', '#f4e8b8', 'out'],
    ['reserve-kiwi-strawberry', 'Reserve Kiwi Strawberry', 'Reserve', '#e84a6f', 'out'],
    ['reserve-orange-dreamsicle', 'Reserve Orange Dreamsicle', 'Reserve', '#ff9640', 'out'],
    ['reserve-peaches-creme', "Reserve Peaches N' Crème", 'Reserve', '#ffb38a', 'out'],
    /* Rehab */
    ['rehab-peach', 'Rehab Peach Tea', 'Rehab', '#ffb36b', 'out'],
    ['rehab-lemonade', 'Rehab Tea + Lemonade', 'Rehab', '#f2e04a', 'out'],
    ['rehab-raspberry', 'Rehab Raspberry Tea', 'Rehab', '#e0508a', 'out'],
    ['rehab-strawberry', 'Rehab Strawberry Lemonade', 'Rehab', '#ff6f8a', 'out'],
    ['rehab-watermelon', 'Rehab Watermelon', 'Rehab', '#ff6f7d', 'out'],
    ['rehab-green-tea', 'Rehab Green Tea', 'Rehab', '#7bc36b', 'out'],
    ['rehab-orangeade', 'Rehab Tea + Orangeade', 'Rehab', '#ff9c33', 'out'],
    ['rehab-pink-lemonade', 'Rehab Tea + Pink Lemonade', 'Rehab', '#ff8fb1', 'out'],
    ['rehab-wild-berry', 'Rehab Wild Berry Tea', 'Rehab', '#8e44ad', 'gone'],
    ['rehab-rojo', 'Rehab Rojo Tea', 'Rehab', '#c0392b', 'gone'],
    /* Coffee */
    ['java-mean-bean', 'Java Mean Bean', 'Java / Espresso', '#a77040', 'out'],
    ['java-loca-moca', 'Java Loca Moca', 'Java / Espresso', '#7a4a2a', 'out'],
    ['espresso-milk', 'Espresso Monster Milk', 'Java / Espresso', '#c69a6a', 'nl'],
    ['espresso-vanilla', 'Espresso Monster Vanilla', 'Java / Espresso', '#e6cfa0', 'nl'],
    ['espresso-salted-caramel', 'Espresso Monster Salted Caramel', 'Java / Espresso', '#c88a4a', 'nl'],
    ['java-irish-blend', 'Java Irish Blend', 'Java / Espresso', '#2f6b3a', 'gone'],
    ['java-salted-caramel', 'Java Salted Caramel', 'Java / Espresso', '#c58a4a', 'out'],
    ['java-kona', 'Java Kona Blend', 'Java / Espresso', '#8b5a2b', 'gone'],
    ['java-vanilla-light', 'Java Vanilla Light', 'Java / Espresso', '#e8d8b0', 'gone'],
    ['java-swiss-chocolate', 'Java Swiss Chocolate', 'Java / Espresso', '#5a3a22', 'out'],
    ['java-chai-hai', 'Java Chai Hai', 'Java / Espresso', '#b8865b', 'gone'],
    ['java-toffee', 'Java Toffee', 'Java / Espresso', '#a0612a', 'gone'],
    ['java-russian', 'Java Russian', 'Java / Espresso', '#b22222', 'gone'],
    ['java-triple-shot-vanilla', 'Java Triple Shot French Vanilla', 'Java / Espresso', '#d9c39a', 'out'],
    ['java-triple-shot-mocha', 'Java Triple Shot Mocha', 'Java / Espresso', '#6b4226', 'out'],
    ['java-300-mocha', 'Java 300 Mocha', 'Java / Espresso', '#4a2c1a', 'out'],
    ['java-lo-ball', 'Java Lo-Ball', 'Java / Espresso', '#9c7a5b', 'gone'],
    /* Other */
    ['hydro-mean-green', 'Hydro Mean Green', 'Other', '#5bd66b', 'out'],
    ['muscle-chocolate', 'Muscle Monster Chocolate', 'Other', '#6b3f2a', 'gone'],
    ['dub-edition', 'DUB Edition', 'Other', '#d8d8d8', 'gone'],
    ['hydro-tropical-thunder', 'Hydro Tropical Thunder', 'Other', '#ffb000', 'out'],
    ['hydro-blue-ice', 'Hydro Blue Ice', 'Other', '#5fb4ff', 'out'],
    ['hydro-purple-passion', 'Hydro Purple Passion', 'Other', '#9b59b6', 'out'],
    ['dragon-tea-green', 'Dragon Tea Green Tea', 'Other', '#4caf50', 'out'],
    ['dragon-tea-white', 'Dragon Tea White Tea', 'Other', '#e0e0e0', 'out'],
    ['muscle-vanilla', 'Muscle Monster Vanilla', 'Other', '#e8dcc0', 'gone'],
    ['muscle-strawberry', 'Muscle Monster Strawberry', 'Other', '#e57399', 'gone'],
    ['muscle-peanut-butter', 'Muscle Monster Peanut Butter Cup', 'Other', '#b5651d', 'gone'],
    ['hitman-sniper', 'Hitman Sniper', 'Other', '#555555', 'gone'],
    ].map(([id, name, line, color, status]) => ({ id, name, line, color, status }));

  const MG = 160;   /* Monster in the EU: 32 mg per 100 ml, so 160 mg in a 500 ml can */
  const get = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } };
  const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const ymd = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const all = () => CANS.concat((get('hub.monstercans', []) || []).map(c => ({ ...c, line: 'My own', mine: true })));
  const byId = id => all().find(c => c.id === id);
  const counts = () => { const m = {}; for (const e of get('hub.monster', []) || []) m[e.can] = (m[e.can] || 0) + 1; return m; };
  /* most drunk first, then cans in Dutch shops */
  const favourites = n => { const c = counts(); return all().filter(x => c[x.id]).sort((a, b) => c[b.id] - c[a.id]).slice(0, n || 5); };
  const label = c => /^monster/i.test(c.name) ? c.name : 'Monster · ' + c.name;
  const cafOn = () => get('hub.monster.caf', true) !== false;

  /* --- Workout's caffeine log --- */
  function waterList() { return get('wl_water', []) || []; }
  function addCaf(mg, label, d, at) {
    const L = waterList(); let w = L.find(x => x.date === d);
    if (!w) { w = { id: 'wa-' + d, date: d, ml: 0, log: [] }; L.push(w); }
    w.caf = (w.caf || []).concat([[at, mg, String(label).slice(0, 40)]]).slice(-30);
    set('wl_water', L);
  }
  function removeCaf(d, at) {
    const L = waterList(), w = L.find(x => x.date === d); if (!w || !w.caf) return;
    const i = w.caf.findIndex(x => x[0] === at); if (i < 0) return;
    w.caf.splice(i, 1); set('wl_water', L);
  }
  function relabelCaf(d, at, label) {
    const L = waterList(), w = L.find(x => x.date === d); if (!w || !w.caf) return false;
    const x = w.caf.find(y => y[0] === at); if (!x) return false;
    x[2] = String(label).slice(0, 40); set('wl_water', L); return true;
  }
  /* caffeine entries from Workout that say only "Monster": which one was it? */
  const isPlainMonster = label => /^(\d+× )?monster$/i.test(String(label || '').trim());
  function unassigned(d) {
    const w = waterList().find(x => x.date === (d || ymd()));
    return ((w && w.caf) || []).filter(x => isPlainMonster(x[2]));
  }

  /* --- 🔥 calories: every +1 also goes into Workout → Food (a 500 ml can; Java/Espresso are smaller cans) --- */
  const kcalOn = () => get('hub.monster.kcal', true) !== false;
  function kcalOf(c) {
    const n = String((c && (c.name + ' ' + c.line)) || '').toLowerCase();
    if (/ultra|zero|super dry|absolutely/.test(n)) return { kcal: 10, carbs: 2, protein: 0, note: 'sugar free, 500 ml' };
    if (/lo-carb|light|lo-ball/.test(n)) return { kcal: 50, carbs: 12, protein: 0, note: 'light, 500 ml' };
    if (/rehab/.test(n)) return { kcal: 50, carbs: 12, protein: 0, note: 'Rehab, 500 ml' };
    if (/dragon tea|hydro/.test(n)) return { kcal: 90, carbs: 22, protein: 0, note: '500 ml' };
    if (/muscle/.test(n)) return { kcal: 230, carbs: 10, protein: 25, note: 'protein shake can' };
    if (/java|espresso/.test(n)) return { kcal: 180, carbs: 28, protein: 6, note: 'coffee can' };
    return { kcal: 235, carbs: 56, protein: 0, note: '500 ml, with sugar' };
  }
  function mealsList() { return get('wl_meals', []) || []; }
  function putMeal(m) { const L = mealsList().filter(x => x.id !== m.id); L.push(m); set('wl_meals', L); }
  function dropMeal(id) { if (!id) return; set('wl_meals', mealsList().filter(x => x.id !== id)); }
  function mealFor(c, d, at, n, id) {
    const k = kcalOf(c); n = n || 1;
    return { id, date: d, at, name: (n > 1 ? n + '× ' : '') + c.name, kcal: k.kcal * n, protein: k.protein * n, carbs: k.carbs * n, fat: 0,
      note: 'Added with your Monster +1 (' + k.note + ')', thumb: '', source: 'monster', items: [] };
  }
  /* the caffeine entry keeps the id of its meal as a 4th value, so a time change or delete moves/removes both */
  function linkCaf(d, at, mealId) { const L = waterList(), w = L.find(x => x.date === d), x = w && (w.caf || []).find(y => y[0] === at); if (x) { x[3] = mealId; set('wl_water', L); } }

  /* --- the Monster log --- */
  function stamp() { try { localStorage.setItem('hub.changedAt', String(Date.now())); } catch {} }
  /* +1 a can. withCaf: also log the caffeine in Workout (unless switched off). Returns the new entry. */
  function drink(canId, opts) {
    opts = opts || {};
    const now = opts.at || Date.now(), d = opts.date || ymd(new Date(now)), c = byId(canId);   /* at: when (a tap on the home-screen button while Uquna was closed) */
    const e = { id: uid(), can: canId, date: d, created: now, updated: now };
    if (opts.caf) e.caf = opts.caf;
    else if (opts.withCaf !== false && cafOn() && c) { e.caf = now; addCaf(MG, label(c), d, now); }
    if (opts.withKcal !== false && kcalOn() && c) { e.meal = 'mon-' + e.id; putMeal(mealFor(c, d, now, 1, e.meal)); if (e.caf && !opts.caf) linkCaf(d, e.caf, e.meal); }
    const L = get('hub.monster', []) || []; L.push(e); set('hub.monster', L); stamp(); toWidget();
    return e;
  }
  /* 🕒 "I drank it at 11:00": moves the can, its caffeine and its calories to that time */
  function retime(entryId, at) {
    const L = get('hub.monster', []) || [], e = L.find(x => x.id === entryId); if (!e || !at) return;
    const d = ymd(new Date(at)), old = e.caf;
    if (old) { const W = waterList(), w = W.find(x => x.date === e.date), x = w && (w.caf || []).find(y => y[0] === old);
      if (x) { w.caf.splice(w.caf.indexOf(x), 1); let w2 = W.find(y => y.date === d); if (!w2) { w2 = { id: 'wa-' + d, date: d, ml: 0, log: [] }; W.push(w2); } x[0] = at; w2.caf = (w2.caf || []).concat([x]); set('wl_water', W); }
      e.caf = at; }
    if (e.meal) { const M = mealsList(), m = M.find(x => x.id === e.meal); if (m) { m.at = at; m.date = d; set('wl_meals', M); } }
    e.date = d; e.created = at; e.updated = Date.now(); set('hub.monster', L); stamp(); toWidget();
  }
  /* undo a +1: removes its caffeine too */
  function undrink(entryId) {
    const L = get('hub.monster', []) || [], e = L.find(x => x.id === entryId); if (!e) return;
    if (e.caf) removeCaf(e.date, e.caf);
    if (e.meal) dropMeal(e.meal);
    set('hub.monster', L.filter(x => x.id !== entryId)); stamp(); toWidget();
  }
  /* a caffeine entry that said "Monster" (or "2× Monster") becomes this can */
  function assign(d, at, canId) {
    const c = byId(canId); if (!c) return false;
    const w = waterList().find(x => x.date === d), x = w && (w.caf || []).find(y => y[0] === at);
    const n = x ? (parseInt(String(x[2]), 10) || 1) : 1;
    relabelCaf(d, at, (n > 1 ? n + '× ' : '') + label(c));
    for (let i = 0; i < n; i++) drink(canId, { date: d, caf: at, withCaf: false, withKcal: false });
    /* Workout logged “Monster” with regular calories: now it knows which can */
    const mid = x && x[3] ? x[3] : (kcalOn() ? 'caf-' + at : '');
    if (mid) { putMeal(mealFor(c, d, at, n, mid)); if (x && !x[3]) linkCaf(d, at, mid); }
    return true;
  }

  /* --- 📱 Android home-screen button (MonsterWidget): it logs taps while Uquna is closed; they come in here --- */
  const N = window.LifeHubNative;
  function toWidget() {
    if (!N || !N.setMonster) return;
    try { const f = favourites(1)[0] || byId('ultra-white'), today = (get('hub.monster', []) || []).filter(e => e.date === ymd()).length;
      N.setMonster(JSON.stringify({ id: f.id, name: f.name.replace(/ \(.*\)/, ''), color: f.color, today, day: ymd() })); } catch (e) {}
  }
  function fromWidget() {
    if (!N || !N.monsterQueue) return 0;
    let q = []; try { q = JSON.parse(N.monsterQueue() || '[]'); } catch (e) {}
    for (const x of q) if (x && x.t && byId(x.can)) drink(x.can, { at: x.t });
    if (q.length && N.monsterClear) N.monsterClear();
    toWidget(); return q.length;
  }
  try { fromWidget(); document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') fromWidget(); }); } catch (e) {}

  window.Monster = { CANS, MG, label, all, byId, counts, favourites, cafOn, kcalOn, kcalOf, mealFor, retime, drink, undrink, assign, unassigned, isPlainMonster, removeCaf, fromWidget };
})();
