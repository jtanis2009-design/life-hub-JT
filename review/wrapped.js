/* 🎁 Week Wrapped: your week as a swipeable story (tap right = next, tap left = back). Opens from Week review or review/#wrapped. */
(function () {
  const DAYN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const esc = K.esc, fmt = n => Math.round(n).toLocaleString();

  function slides(start) {
    const r = K.weekReview(start), p = K.weekReview(K.addDays(start, -7)), days = [...Array(7)].map((_, i) => K.addDays(start, i)).filter(d => d <= K.ymd());
    const s0 = K.fromYmd(start), s6 = K.fromYmd(r.end), mo = d => K.MONTHS[d.getMonth()].slice(0, 3), S = [];
    S.push({ bg: ['#ff3b4e', '#7a1030'], i: '🎁', h: 'Your week, wrapped', big: `${s0.getDate()} ${mo(s0)} – ${s6.getDate()} ${mo(s6)}`, sub: (r.days < 7 ? `The week so far (${K.plural(r.days, 'day')}). ` : '') + 'Tap to see how it went. Tap the left side to go back.' });
    /* steps */
    const steps = days.map(d => [d, K.stepsOn(d) || 0]), tot = steps.reduce((a, x) => a + x[1], 0);
    if (tot) { const best = steps.slice().sort((a, b) => b[1] - a[1])[0], km = tot * 0.00075, g = K.stepGoal(), hit = steps.filter(x => x[1] >= g).length;
      S.push({ bg: ['#ff2d6f', '#3a0d2a'], i: '👟', h: 'You walked', big: fmt(tot), unit: 'steps', sub: `That's about ${km.toFixed(1)} km. Your best day was ${DAYN[K.fromYmd(best[0]).getDay()]} with ${fmt(best[1])} steps. ${hit ? `Step goal reached on ${K.plural(hit, 'day')}.` : ''}`,
        bars: [...Array(7)].map((_, k) => { const d = K.addDays(start, k); return [DAYN[K.fromYmd(d).getDay()][0], d <= K.ymd() ? K.stepsOn(d) || 0 : 0]; }) }); }
    /* body */
    if (r.workouts || r.sleepAvg) S.push({ bg: ['#ff6a2b', '#401808'], i: '🏋️', h: r.workouts ? 'You trained' : 'You rested', big: r.workouts ? String(r.workouts) : `${Math.floor(r.sleepAvg / 60)}h ${K.pad(r.sleepAvg % 60)}`, unit: r.workouts ? (r.workouts === 1 ? 'time' : 'times') : 'sleep a night',
      sub: [r.workouts && p.workouts != null ? (r.workouts > p.workouts ? `That's ${r.workouts - p.workouts} more than the week before. 💪` : r.workouts < p.workouts ? `${p.workouts - r.workouts} fewer than the week before.` : 'Same as the week before.') : '',
        r.workouts && r.sleepAvg ? `You slept ${Math.floor(r.sleepAvg / 60)}h ${K.pad(r.sleepAvg % 60)} a night on average.` : ''].filter(Boolean).join(' ') });
    /* getting things done */
    if (r.habitsDue || r.tasks || r.homework) { const pct = r.habitsDue ? Math.round(r.habitsKept / r.habitsDue * 100) : null;
      S.push({ bg: ['#ff4d6d', '#3d0b18'], i: '✅', h: 'You got things done', big: String(r.tasks + r.homework), unit: 'tasks finished',
        sub: [r.homework ? K.plural(r.homework, 'homework task') : '', r.tasks ? K.plural(r.tasks, 'to-do') : ''].filter(Boolean).join(' and ') + '.' + (pct != null ? ` And you kept ${pct}% of your habits${pct === 100 ? ': a perfect week! 🏆' : '.'}` : '') }); }
    /* money */
    if (r.spent || r.earned) S.push({ bg: ['#f06a6a', '#3a1212'], i: '💸', h: 'Money', big: K.eur(r.spent), unit: 'spent',
      sub: (r.earned ? `${K.eur(r.earned)} came in. ` : '') + (p.spent ? (r.spent < p.spent ? `${K.eur(p.spent - r.spent)} less than the week before. Nice!` : r.spent > p.spent ? `${K.eur(r.spent - p.spent)} more than the week before.` : '') : '') });
    /* fun */
    const cans = (K.get('monster', []) || []).filter(m => m.date >= start && m.date <= r.end).length, fun = [];
    if (r.musicMin) fun.push(`🎵 ${r.musicMin >= 120 ? Math.round(r.musicMin / 60) + ' hours' : r.musicMin + ' minutes'} of music`);
    if (r.owGames) fun.push(`🎮 ${K.plural(r.owGames, 'Overwatch game')} (${r.owWins} won)`);
    if (r.anime) fun.push(`🎬 ${K.plural(r.anime, 'anime episode')}`);
    if (cans) fun.push(`🥤 ${K.plural(cans, 'Monster can')}`);
    if (fun.length) S.push({ bg: ['#b48cff', '#22123d'], i: '🎉', h: 'Your fun', list: fun });
    /* Overwatch week (from logged matches) */
    if (r.owGames >= 3 && (r.owTop || r.owPotg || r.owStreak)) S.push({ bg: ['#ff8a3d', '#3a1a08'], i: '🎮', h: 'Your Overwatch week', big: String(r.owGames), unit: `games · ${Math.round(r.owWins / r.owGames * 100)}% won`,
      list: [r.owHours ? `⏱️ ${r.owHours} hours played` : '', r.owTop ? `🦸 Most played: ${r.owTop}` : '', r.owMap ? `🗺️ Best map: ${r.owMap}` : '', r.owStreak >= 2 ? `🔥 Longest win streak: ${r.owStreak}` : '', r.owPotg ? `🏆 ${r.owPotg} Play${r.owPotg > 1 ? 's' : ''} of the Game` : ''].filter(Boolean) });
    /* Wilds + Hatchery */
    try { const ws = K.get('wilds', null); if (ws) { const t0 = K.fromYmd(start).getTime(), t1 = t0 + 7 * 864e5, hl = (ws.hatchLog || []).filter(x => x.t >= t0 && x.t < t1), W = window.Wilds;
      const shiny = hl.filter(x => x.look === 'sh').length, nw = hl.filter(x => x.isNew).length, top = hl[0] && W ? W.byKey(hl[0].k) : null;
      S.push({ bg: ['#7fd6ff', '#0d2533'], i: '🌿', h: 'In the Wilds', big: hl.length ? String(hl.length) : `Lv ${ws.lvl}`, unit: hl.length ? (hl.length === 1 ? 'egg hatched' : 'eggs hatched') : 'Uquna',
        sub: hl.length ? `${nw ? K.plural(nw, 'new creature') + ' for your collection. ' : ''}${shiny ? `✨ ${K.plural(shiny, 'Shiny')}! ` : ''}Uquna is level ${ws.lvl} with ${K.plural(Object.keys(ws.dex || {}).length, 'creature')} caught.`
          : `${K.plural(Object.keys(ws.dex || {}).length, 'creature')} caught so far. Walk more to hatch eggs!`, img: top ? '../wilds/sprites/' + top.img : '../wilds/sprites/uquna.webp' }); } } catch (e) {}
    /* best of */
    const bo = K.bestOf ? K.bestOf(start) : [];
    if (bo.length) S.push({ bg: ['#ffcf5c', '#3b2a06'], i: '🏆', h: 'Best of the week', list: bo.slice(0, 5).map(([i, k, v, d]) => `${i} ${k}: ${v}${d ? ' (' + d + ')' : ''}`) });
    S.push({ bg: ['#ff3b4e', '#1a0508'], i: '👋', h: 'That was your week', big: '', sub: (K.reviewLines(r).slice(0, 4).join(' · ') || 'A quiet week.') + '\n\nSee you next Sunday!', end: true });
    return S;
  }

  function open(start) {
    const S = slides(start); let i = 0, timer = 0;
    const bg = document.createElement('div'); bg.className = 'wrapped'; document.body.appendChild(bg); document.body.style.overflow = 'hidden';
    const close = () => { clearTimeout(timer); bg.remove(); document.body.style.overflow = ''; if (location.hash === '#wrapped') history.replaceState(null, '', location.pathname); };
    function show() {
      const s = S[i]; clearTimeout(timer);
      const max = s.bars ? Math.max(1, ...s.bars.map(b => b[1])) : 1;
      bg.style.background = `linear-gradient(160deg, ${s.bg[0]}, ${s.bg[1]} 75%)`;
      bg.innerHTML = `<div class="wp">${S.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'on' : ''}"></i>`).join('')}</div><button class="wx" type="button" aria-label="Close">✕</button>
        <div class="ws">${s.img ? `<img src="${s.img}" alt="">` : `<div class="wi">${s.i}</div>`}<h2>${esc(s.h)}</h2>${s.big ? `<div class="wb">${esc(s.big)}${s.unit ? `<small>${esc(s.unit)}</small>` : ''}</div>` : ''}
        ${s.bars ? `<div class="wbars">${s.bars.map(([l, n]) => `<div><i style="height:${Math.max(4, n / max * 100)}%"></i><span>${l}</span></div>`).join('')}</div>` : ''}
        ${s.list ? `<ul>${s.list.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}${s.sub ? `<p>${esc(s.sub).replace(/\n/g, '<br>')}</p>` : ''}
        ${s.end ? '<button class="wdone" type="button">Done</button>' : ''}</div>`;
      if (!s.end) timer = setTimeout(() => { i++; show(); }, 7000);
    }
    bg.addEventListener('click', e => {
      if (e.target.closest('.wx') || e.target.closest('.wdone')) return close();
      if (e.clientX < innerWidth * 0.3) { if (i > 0) i--; } else if (i < S.length - 1) i++; else return close();
      show();
    });
    document.addEventListener('keydown', function k(e) { if (!document.body.contains(bg)) return document.removeEventListener('keydown', k); if (e.key === 'Escape') close(); if (e.key === 'ArrowRight' && i < S.length - 1) { i++; show(); } if (e.key === 'ArrowLeft' && i > 0) { i--; show(); } });
    show();
  }

  const css = document.createElement('style');
  css.textContent = `.wrapped { position: fixed; inset: 0; z-index: 200; color: #fff; display: flex; flex-direction: column; padding: calc(12px + env(safe-area-inset-top)) 18px calc(24px + env(safe-area-inset-bottom)); transition: background .5s; user-select: none; }
    .wrapped .wp { display: flex; gap: 4px; } .wrapped .wp i { flex: 1; height: 3px; border-radius: 2px; background: #ffffff44; overflow: hidden; position: relative; }
    .wrapped .wp i.done { background: #fff; } .wrapped .wp i.on::after { content: ''; position: absolute; inset: 0; background: #fff; transform-origin: left; animation: wfill 7s linear forwards; }
    @keyframes wfill { from { transform: scaleX(0) } to { transform: scaleX(1) } }
    .wrapped .wx { position: absolute; top: calc(24px + env(safe-area-inset-top)); right: 14px; background: none; border: 0; color: #fff; font-size: 22px; padding: 6px; }
    .wrapped .ws { flex: 1; display: flex; flex-direction: column; justify-content: center; gap: 10px; max-width: 520px; margin: 0 auto; width: 100%; animation: win .45s ease-out; }
    @keyframes win { from { opacity: 0; transform: translateY(18px) } to { opacity: 1; transform: none } }
    .wrapped .wi { font-size: 64px; } .wrapped img { width: 120px; height: 120px; object-fit: contain; }
    .wrapped h2 { margin: 0; font-size: 26px; font-weight: 800; } .wrapped .wb { font-size: 56px; font-weight: 900; line-height: 1; letter-spacing: -.02em; }
    .wrapped .wb small { display: block; font-size: 18px; font-weight: 700; opacity: .85; letter-spacing: 0; margin-top: 6px; }
    .wrapped p { font-size: 17px; line-height: 1.45; opacity: .95; margin: 4px 0 0; } .wrapped ul { margin: 0; padding: 0; list-style: none; font-size: 19px; font-weight: 700; line-height: 1.9; }
    .wrapped .wbars { display: flex; gap: 8px; height: 110px; align-items: flex-end; margin: 6px 0; } .wrapped .wbars div { flex: 1; height: 100%; display: flex; flex-direction: column; justify-content: flex-end; align-items: center; gap: 4px; }
    .wrapped .wbars i { width: 100%; background: #ffffffcc; border-radius: 6px 6px 2px 2px; } .wrapped .wbars span { font-size: 12px; font-weight: 700; opacity: .8; }
    .wrapped .wdone { margin-top: 14px; background: #fff; color: #111; border: 0; border-radius: 14px; padding: 14px; font: inherit; font-weight: 800; font-size: 16px; }`;
  document.head.appendChild(css);
  window.Wrapped = { open, slides };
})();
