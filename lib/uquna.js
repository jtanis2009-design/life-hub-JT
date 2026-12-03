/* Uquna "Jarvis" layer: device profiles, speaking out loud, memory, action log + undo.
   Device-only (not synced): hub.uq.device, hub.uq.voice, hub.uq.log.
   Synced to every device: hub.uq.memory (what Uquna remembers), hub.uq.devices (your device list). */
(function () {
  const K = window.K, esc = K.esc, U = window.U = {};

  /* ---------- device profile ---------- */
  const PRESETS = ['Phone', 'PC Mom', 'PC Dad', 'Home PC'];
  U.device = () => K.get('uq.device', null) || { id: '', name: /Android|iPhone/i.test(navigator.userAgent) ? 'Phone' : 'This PC' };
  function touchDevice() {
    const d = K.get('uq.device', null); if (!d) return;
    const list = K.get('uq.devices', []) || [], i = list.findIndex(x => x.id === d.id), row = { id: d.id, name: d.name, seen: Date.now(), pc: !/Android|iPhone/i.test(navigator.userAgent) };
    if (i >= 0) { if (Date.now() - (list[i].seen || 0) < 3600e3 && list[i].name === d.name) return; list[i] = row; } else list.push(row);
    K.put('uq.devices', list);
  }
  U.nameDevice = (first) => K.form({
    title: first ? 'What’s this device?' : 'This device',
    fields: [
      { k: 'preset', label: 'Pick one', type: 'seg', value: PRESETS.includes(U.device().name) ? U.device().name : '', options: PRESETS },
      { k: 'name', label: 'Or type a name', value: PRESETS.includes(U.device().name) ? '' : (K.get('uq.device', null) ? U.device().name : ''), placeholder: 'e.g. Laptop' },
      { type: 'html', k: '_', html: `<p class="small muted">Uquna uses this so each device can have its own voice settings, and so you can see which device did what.</p>` },
    ],
    focus: false,
    save(v) {
      const name = (v.name || v.preset || '').slice(0, 30); if (!name) { K.toast('Pick or type a name'); return false; }
      const d = K.get('uq.device', null) || { id: K.uid() }; d.name = name; K.put('uq.device', d); touchDevice(); K.toast('This device is “' + name + '”');
    },
  });
  U.ensureDevice = () => { if (!K.get('uq.device', null)) setTimeout(() => U.nameDevice(true), 400); else touchDevice(); };

  /* ---------- voice settings (per device) ---------- */
  const VDEF = { speak: 'voice', voice: '', rate: 1, convo: true, lang: 'auto' };
  U.voice = () => Object.assign({}, VDEF, K.get('uq.voice', {}) || {});
  const voices = () => (window.speechSynthesis ? speechSynthesis.getVoices() : []).filter(v => /^(nl|en)/i.test(v.lang));
  if (window.speechSynthesis) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => {}; }
  const plain = t => String(t || '').replace(/\*[^*\n]{1,80}\*/g, ' ').replace(/```[\s\S]*?```/g, ' ').replace(/[#*_`>|~]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/\s+/g, ' ').trim();
  const looksDutch = t => (t.match(/\b(de|het|een|je|jij|ik|is|niet|wat|morgen|vandaag|hebt|heb|om|en|van|voor|maar|ook)\b/gi) || []).length >= 3;
  U.hush = () => { try { window.speechSynthesis && speechSynthesis.cancel(); } catch {} U.speaking = false; U.onState && U.onState(); };
  U.onSpoken = null; U.onState = null; U.speaking = false;
  U.say = (text, byVoice) => {
    const v = U.voice(); if (!text || !window.speechSynthesis || v.speak === 'never' || (v.speak === 'voice' && !byVoice)) return;
    const t = plain(text); if (!t) return;
    U.hush();
    const u = new SpeechSynthesisUtterance(t.slice(0, 1200)), dutch = v.lang === 'nl' || (v.lang === 'auto' && looksDutch(t));
    const all = voices(), pick = all.find(x => x.voiceURI === v.voice && /^nl/i.test(x.lang) === dutch) || all.find(x => /^nl/i.test(x.lang) === dutch);
    if (pick) u.voice = pick; u.lang = pick ? pick.lang : dutch ? 'nl-NL' : 'en-US'; u.rate = +v.rate || 1;
    const st = on => { U.speaking = on; U.onState && U.onState(); };
    u.onstart = () => st(true);
    u.onend = () => { st(false); if (byVoice && U.onSpoken) U.onSpoken(); };
    u.onerror = () => st(false);
    speechSynthesis.speak(u);
  };

  /* ---------- memory (synced) ---------- */
  const SECRET = /pass(word|code)?|wachtwoord|\bpin\b|pincode|api.?key|token|secret|geheim|inlog|login code|\b2fa\b|cvc|cvv|\biban\b|\bNL\d{2}[A-Z]{4}|\b\d{12,19}\b/i;
  U.memory = () => K.get('uq.memory', []) || [];
  U.remember = fact => {
    fact = String(fact || '').trim().slice(0, 300); if (!fact) return { error: 'empty' };
    if (SECRET.test(fact)) return { error: 'Not saved: Uquna never remembers passwords, PINs, keys, codes or bank numbers. Tell the user that.' };
    const list = U.memory(); if (list.some(m => m.fact.toLowerCase() === fact.toLowerCase())) return { result: 'already remembered' };
    list.push({ id: K.uid(), fact, at: Date.now(), device: U.device().name }); K.put('uq.memory', list); return { result: 'remembered' };
  };
  U.forget = q => {
    q = String(q || '').toLowerCase(); const list = U.memory(), keep = list.filter(m => !m.fact.toLowerCase().includes(q));
    if (keep.length === list.length) return { result: 'nothing matched' };
    K.put('uq.memory', keep); return { result: 'forgot ' + (list.length - keep.length) + ' fact(s)' };
  };

  /* ---------- action log + undo (this device) ---------- */
  const NOSNAP = /^hub\.(ai\.|sync\.|uq\.|changedAt|unlockedAt|hiddenAt|music\.(plays|durs))/;
  U.snap = () => { const m = {}; for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (/^hub\./.test(k) && !NOSNAP.test(k)) m[k] = localStorage.getItem(k); } return m; };
  U.logs = () => K.get('uq.log', []) || [];
  U.log = (items, before) => {
    const after = U.snap(), diff = {};
    for (const k in after) if (before[k] !== after[k]) diff[k] = before[k] == null ? null : before[k];
    for (const k in before) if (!(k in after)) diff[k] = before[k];
    const e = { id: K.uid(), at: Date.now(), device: U.device().name, items, before: diff, after: Object.fromEntries(Object.keys(diff).map(k => [k, after[k] == null ? null : after[k]])) };
    let list = U.logs(); list.push(e);
    /* keep 50 entries, but only the undo data of the last 10 (it can be big) */
    list = list.slice(-50); list.forEach((x, i) => { if (i < list.length - 10) { delete x.before; delete x.after; } });
    K.put('uq.log', list); return e.id;
  };
  U.lastUndoable = () => { const l = U.logs().filter(x => !x.undone); const x = l[l.length - 1]; return x && x.before ? x : null; };
  U.undo = () => {
    const e = U.lastUndoable(); if (!e) { K.toast('Nothing to undo'); return false; }
    /* don't overwrite things you changed by hand afterwards */
    const changed = Object.keys(e.before).filter(k => (localStorage.getItem(k) ?? null) !== e.after[k]);
    if (changed.length && !confirm('Some of this was changed again since. Undo anyway? Those later changes would be lost.')) return false;
    for (const k in e.before) { if (e.before[k] == null) localStorage.removeItem(k); else localStorage.setItem(k, e.before[k]); document.dispatchEvent(new CustomEvent('hub:change', { detail: k.slice(4) })); }
    localStorage.setItem('hub.changedAt', String(Date.now()));
    const list = U.logs(); const x = list.find(y => y.id === e.id); x.undone = Date.now(); delete x.before; delete x.after; K.put('uq.log', list);
    return true;
  };

  /* ---------- pages (bottom sheets) ---------- */
  const when = t => { const d = new Date(t); return (K.ymd(d) === K.ymd() ? 'Today' : K.fmtDay ? K.fmtDay(K.ymd(d)) : K.ymd(d)) + ' ' + K.hm(d); };
  function listSheet(title, html, onClick) {
    const f = K.form({ title, fields: [{ type: 'html', k: '_', html: `<div data-list>${html}</div>` }], saveLabel: 'Close', save() {}, focus: false });
    f.querySelector('[data-cancel]').hidden = true;
    f.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) { e.preventDefault(); onClick(b, f); } });
    return f;
  }
  const row = (main, sub, btns) => `<div style="display:flex;gap:8px;align-items:center;padding:9px 0;border-top:1px solid var(--line)"><div style="flex:1;min-width:0">${main}${sub ? `<div class="small muted">${sub}</div>` : ''}</div>${btns || ''}</div>`;
  const sbtn = (x, id, label, aria) => `<button type="button" class="btn" style="padding:6px 10px" data-x="${x}" data-id="${esc(id)}" aria-label="${esc(aria || label)}">${label}</button>`;

  U.memoryPage = () => {
    const draw = () => U.memory().length ? U.memory().slice().reverse().map(m => row(esc(m.fact), `${when(m.at)}${m.device ? ' · ' + esc(m.device) : ''}`, sbtn('edit', m.id, '✏️', 'Edit') + sbtn('del', m.id, '🗑️', 'Delete'))).join('')
      : `<p class="muted small">Nothing yet. Tell Uquna things like “remember my shift is on Saturdays”.</p>`;
    const top = `<p class="small muted">Synced to all your devices. Uquna never saves passwords, PINs or codes.</p>` + sbtn('add', '', '＋ Add something');
    listSheet('What Uquna remembers', top + `<div data-mem>${draw()}</div>`, (b, f) => {
      const list = U.memory(), m = list.find(x => x.id === b.dataset.id), redraw = () => { f.querySelector('[data-mem]').innerHTML = draw(); };
      if (b.dataset.x === 'del' && m && confirm('Forget “' + m.fact + '”?')) { K.put('uq.memory', list.filter(x => x !== m)); redraw(); }
      if (b.dataset.x === 'edit' && m) { const v = prompt('Edit', m.fact); if (v != null && v.trim()) { if (SECRET.test(v)) return K.toast('That looks like a secret: not saved'); m.fact = v.trim(); K.put('uq.memory', list); redraw(); } }
      if (b.dataset.x === 'add') { const v = prompt('What should Uquna remember?'); if (v) { const r = U.remember(v); if (r.error) K.toast('Not saved: looks like a secret'); redraw(); } }
    });
  };
  U.logPage = () => {
    const draw = () => { const l = U.logs().slice().reverse(), last = U.lastUndoable();
      return l.length ? l.map(e => row(e.items.map(i => `<div style="${e.undone ? 'text-decoration:line-through;opacity:.6' : ''}">${i}</div>`).join(''), `${when(e.at)} · ${esc(e.device || '')}${e.undone ? ' · undone' : ''}`, last && last.id === e.id ? sbtn('undo', e.id, '↩️ Undo') : '')).join('')
        : `<p class="muted small">Nothing yet. Every change Uquna makes on this device shows up here.</p>`; };
    listSheet('What Uquna did', `<div data-log>${draw()}</div>`, (b, f) => { if (b.dataset.x === 'undo' && U.undo()) { f.querySelector('[data-log]').innerHTML = draw(); K.toast('Undone'); setTimeout(() => location.reload(), 600); } });
  };
  U.devicesPage = () => {
    const me = U.device().id;
    const draw = () => (K.get('uq.devices', []) || []).map(d => row(`${d.pc ? '🖥️' : '📱'} <b>${esc(d.name)}</b>${d.id === me ? ' <span class="small muted">(this one)</span>' : ''}`, 'Last used ' + when(d.seen), d.id === me ? sbtn('rename', d.id, '✏️', 'Rename') : sbtn('del', d.id, '🗑️', 'Remove'))).join('');
    listSheet('Your devices', `<div data-dev>${draw()}</div>`, (b, f) => {
      if (b.dataset.x === 'rename') { f.closest('.sheet-bg').remove(); U.nameDevice(false); }
      if (b.dataset.x === 'del' && confirm('Remove this device from the list?')) { K.put('uq.devices', (K.get('uq.devices', []) || []).filter(d => d.id !== b.dataset.id)); f.querySelector('[data-dev]').innerHTML = draw(); }
    });
  };

  U.settings = () => {
    const v = U.voice(), vs = voices();
    const f = K.form({
      title: 'Uquna on “' + U.device().name + '”',
      fields: [
        { type: 'html', k: '_n', html: `<div class="row-btns" style="flex-wrap:wrap;gap:6px;margin-bottom:10px">${sbtn('mem', '', '🧠 Memory')}${sbtn('log', '', '📜 What it did')}${sbtn('dev', '', '💻 Devices')}</div>` },
        { k: 'speak', label: 'Speak answers out loud', type: 'seg', value: v.speak, options: [['always', 'Always'], ['voice', 'When I talk'], ['never', 'Never']] },
        { k: 'convo', label: 'Conversation mode: listen again after answering', type: 'checkbox', value: v.convo },
        { k: 'lang', label: 'Language', type: 'seg', value: v.lang, options: [['auto', 'Auto'], ['nl', 'Nederlands'], ['en', 'English']] },
        { k: 'voice', label: 'Voice', type: 'select', value: v.voice, options: [['', 'Default']].concat(vs.map(x => [x.voiceURI, `${x.name} (${x.lang})`])), hint: vs.length ? '' : 'No voices found in this browser yet.' },
        { k: 'rate', label: 'Speed', type: 'seg', value: String(v.rate), options: [['0.8', 'Slow'], ['1', 'Normal'], ['1.2', 'Fast'], ['1.4', 'Faster']] },
        { type: 'html', k: '_t', html: sbtn('test', '', '🔊 Test voice') },
      ],
      focus: false,
      save(o) { K.put('uq.voice', { speak: o.speak, convo: !!o.convo, lang: o.lang, voice: o.voice, rate: +o.rate || 1 }); K.toast('Saved for this device'); },
    });
    f.addEventListener('click', e => {
      const b = e.target.closest('[data-x]'); if (!b) return; e.preventDefault();
      if (b.dataset.x === 'test') { const old = K.get('uq.voice', {}); const sel = f.querySelector('[data-seg="rate"] [aria-pressed="true"]'), lg = f.querySelector('[data-seg="lang"] [aria-pressed="true"]');
        K.put('uq.voice', Object.assign({}, old, { voice: f.elements.voice.value, rate: sel ? +sel.dataset.v : 1, lang: lg ? lg.dataset.v : 'auto', speak: 'always' }));
        U.say(lg && lg.dataset.v === 'nl' ? 'Hoi, ik ben Uquna. Zo klink ik.' : 'Hi, I am Uquna. This is how I sound.', false); K.put('uq.voice', old); return; }
      f.closest('.sheet-bg').remove();
      ({ mem: U.memoryPage, log: U.logPage, dev: U.devicesPage })[b.dataset.x]();
    });
  };
})();
