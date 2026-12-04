/* ⭐ Price watch: starred Deals searches are re-checked (one per day, to save search credits)
   and you get a notification when the best price drops. List: hub.deals.watch (synced). */
(function () {
  const W = window.PriceWatch = {};
  W.list = () => K.get('deals.watch', []) || [];
  W.best = r => (r.offers || []).filter(o => +o.price > 0 && o.match !== 'similar').map(o => +o.price).sort((a, b) => a - b)[0] || 0;
  W.has = item => W.list().some(w => w.item === item);
  W.toggle = r => {
    const l = W.list(), i = l.findIndex(w => w.item === r.item);
    if (i >= 0) { l.splice(i, 1); K.put('deals.watch', l); return false; }
    l.push({ id: 'w' + Date.now().toString(36), item: r.item, q: r.query || r.item, cond: r.cond || 'all', best: W.best(r), at: Date.now(), checked: Date.now() });
    K.put('deals.watch', l); return true;
  };
  const load = () => window.DealJob ? Promise.resolve() : new Promise((res, rej) => { const s = document.createElement('script'); s.src = K.root + 'lib/dealjob.js'; s.onload = res; s.onerror = rej; document.head.appendChild(s); });
  /* runs at most once a day per device, checks the watch that waited longest */
  W.check = async () => {
    if (!navigator.onLine || !K.aiReady() || K.get('deals.watchday', '') === K.ymd()) return;
    const l = W.list(); if (!l.length) return;
    const w = l.slice().sort((a, b) => (a.checked || 0) - (b.checked || 0))[0];
    if (Date.now() - (w.checked || 0) < 20 * 36e5) return;
    K.put('deals.watchday', K.ymd());
    try {
      await load();
      const keys = { gemini: String(localStorage.getItem('wl_aikey') || '').replace(/^"|"$/g, '').trim(), groq: K.get('groqkey', ''), tavily: K.get('tavilykey', '') };
      const r = await DealJob.run({ keys, photo: null, q: w.q, cond: w.cond, max: 0 });
      const now = W.best(r), l2 = W.list(), x = l2.find(y => y.id === w.id); if (!x) return;
      const old = x.best; x.checked = Date.now(); x.last = now || x.last;
      if (now && (!old || now < old)) x.best = now;
      K.put('deals.watch', l2);
      if (now && old && now <= old * 0.97) {
        const sv = K.get('deals.saved', []) || []; const id = 'd' + Date.now().toString(36);
        sv.unshift(Object.assign({ id, at: Date.now(), thumb: '', cond: w.cond }, r)); K.put('deals.saved', sv.slice(0, 40));
        K.showNotification('📉 Price drop: ' + w.item, `Now ${K.eur(now)} (was ${K.eur(old)})`, K.root + 'deals/?job=' + id, 'watch-' + w.id);
      }
    } catch {}
  };
})();
