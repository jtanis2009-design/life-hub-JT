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
  const VDEF = { speak: 'voice', voice: '', rate: 1, convo: true, lang: 'en', fx: 'glitch', engine: 'ai', gvoice: 'Kore', attitude: 'cool, calm and a little sarcastic, like an AI from a cyberpunk city' };
  U.voice = () => { const v = Object.assign({}, VDEF, K.get('uq.voice', {}) || {}); if (v.lang !== 'nl') v.lang = 'en'; return v; };
  const voices = () => (window.speechSynthesis ? speechSynthesis.getVoices() : []).filter(v => /^(nl|en)/i.test(v.lang));
  if (window.speechSynthesis) { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => {}; }
  const plain = t => String(t || '').replace(/\*[^*\n]{1,120}\*/g, ' ').replace(/_[^_\n]{1,120}_/g, ' ').replace(/```[\s\S]*?```/g, ' ').replace(/[#*_`>|~]/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[\u{1F000}-\u{1FFFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').replace(/\s+/g, ' ').trim();
  const looksDutch = t => (t.match(/\b(de|het|een|je|jij|ik|is|niet|wat|morgen|vandaag|hebt|heb|om|en|van|voor|maar|ook)\b/gi) || []).length >= 3;
  /* ---------- cyber voice styles ----------
     The browser voice can't be put through effects, so the style comes from pitch/speed per chunk,
     stutters, and synth sounds (blips, static, radio clicks) made with Web Audio around it. */
  U.FX = {
    clean:     { label: 'Clean',     pitch: 1,    rate: 1,    jitter: 0,   stutter: 0,   bed: 0,     intro: '',      chunk: 0 },
    cyber:     { label: 'Cyber',     pitch: .75,  rate: 1.05, jitter: .05, stutter: 0,   bed: .010,  intro: 'boot',  chunk: 9 },
    glitch:    { label: 'Glitch',    pitch: .9,   rate: 1.08, jitter: .35, stutter: .22, bed: .016,  intro: 'glitch', chunk: 4 },
    netrunner: { label: 'Netrunner', pitch: 1.35, rate: 1.2,  jitter: .15, stutter: .08, bed: .008,  intro: 'chirp', chunk: 6 },
    radio:     { label: 'Radio',     pitch: .85,  rate: .98,  jitter: .04, stutter: 0,   bed: .03,   intro: 'click', chunk: 0 },
    corrupted: { label: 'Corrupted', pitch: .6,   rate: .95,  jitter: .5,  stutter: .35, bed: .022,  intro: 'glitch', chunk: 3 },
  };
  let ac = null, bed = null;
  const ctx = () => { try { ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); return ac; } catch { return null; } };
  function noise(c, secs) { const b = c.createBuffer(1, Math.max(1, c.sampleRate * secs), c.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; return b; }
  function tone(c, f1, f2, t0, dur, vol, type) { const o = c.createOscillator(), g = c.createGain(); o.type = type || 'square'; o.frequency.setValueAtTime(f1, t0); o.frequency.exponentialRampToValueAtTime(Math.max(20, f2), t0 + dur);
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur); o.connect(g).connect(c.destination); o.start(t0); o.stop(t0 + dur + .02); }
  function burst(c, t0, dur, vol, freq) { const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = noise(c, dur); f.type = 'bandpass'; f.frequency.value = freq || 3000; f.Q.value = 1.2;
    g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(.0001, t0 + dur); n.connect(f).connect(g).connect(c.destination); n.start(t0); }
  U.sfx = kind => { const c = ctx(); if (!c) return; const t = c.currentTime + .01;
    if (kind === 'boot') { tone(c, 220, 880, t, .12, .05, 'sawtooth'); tone(c, 1320, 1320, t + .13, .05, .04); }
    else if (kind === 'glitch') { for (let i = 0; i < 5; i++) { const at = t + i * .045 + Math.random() * .02; Math.random() < .5 ? burst(c, at, .03, .12, 1500 + Math.random() * 5000) : tone(c, 200 + Math.random() * 2000, 80 + Math.random() * 400, at, .035, .05); } }
    else if (kind === 'chirp') { [1800, 2400, 3100].forEach((f, i) => tone(c, f, f * 1.3, t + i * .05, .04, .035, 'sine')); }
    else if (kind === 'click') { burst(c, t, .06, .25, 2500); tone(c, 1000, 1000, t + .06, .03, .03, 'sine'); }
    else if (kind === 'tick') { Math.random() < .6 ? burst(c, t, .025 + Math.random() * .03, .1, 2000 + Math.random() * 6000) : tone(c, 400 + Math.random() * 3000, 100, t, .025, .04); }
    else if (kind === 'end') { tone(c, 900, 300, t, .08, .03, 'sine'); }
  };
  function bedOn(vol) { const c = ctx(); if (!c || !vol || bed) return; const n = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); n.buffer = noise(c, 2); n.loop = true; f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = .6; g.gain.value = vol; n.connect(f).connect(g).connect(c.destination); n.start(); bed = { n, g }; }
  function bedOff() { if (!bed) return; try { bed.g.gain.setTargetAtTime(0, ac.currentTime, .05); const b = bed; setTimeout(() => { try { b.n.stop(); } catch {} }, 300); } catch {} bed = null; }

  let cur = null, sayId = 0;
  U.hush = () => { sayId++; ctx(); try { cur && cur.stop(); } catch {} cur = null; try { window.speechSynthesis && speechSynthesis.cancel(); } catch {} try { window.LifeHubNative && LifeHubNative.stopSpeaking && LifeHubNative.stopSpeaking(); } catch {} bedOff(); U.speaking = false; U.onState && U.onState(); };
  U.onSpoken = null; U.onState = null; U.speaking = false;
  /* ---------- real AI voices (Gemini text-to-speech, uses your Gemini key) ---------- */
  U.GVOICES = [['Kore', 'Firm'], ['Charon', 'Deep, calm'], ['Fenrir', 'Excitable'], ['Puck', 'Upbeat'], ['Zephyr', 'Bright'], ['Leda', 'Youthful'], ['Aoede', 'Breezy'],
    ['Orus', 'Firm'], ['Algenib', 'Gravelly'], ['Algieba', 'Smooth'], ['Despina', 'Smooth'], ['Enceladus', 'Breathy'], ['Gacrux', 'Mature'], ['Alnilam', 'Firm'],
    ['Achernar', 'Soft'], ['Sulafat', 'Warm'], ['Pulcherrima', 'Forward'], ['Iapetus', 'Clear'], ['Erinome', 'Clear'], ['Umbriel', 'Easy-going'], ['Callirrhoe', 'Easy-going'],
    ['Autonoe', 'Bright'], ['Rasalgethi', 'Informative'], ['Laomedeia', 'Upbeat'], ['Schedar', 'Even'], ['Achird', 'Friendly'], ['Zubenelgenubi', 'Casual'],
    ['Vindemiatrix', 'Gentle'], ['Sadachbia', 'Lively'], ['Sadaltager', 'Knowledgeable']];
  const TTS_MODELS = ['gemini-2.5-flash-preview-tts', 'gemini-2.5-flash-tts', 'gemini-2.5-pro-preview-tts'];
  const gkey = () => { try { return String(localStorage.getItem('wl_aikey') || '').replace(/^"|"$/g, '').trim(); } catch { return ''; } };
  /* finished voice clips are kept (Cache Storage), so tests and repeated answers cost nothing */
  const ckey = (text, v) => location.origin + '/__uqtts/' + encodeURIComponent((v.gvoice || '') + '|' + (v.attitude || '') + '|' + text).slice(0, 1500);
  async function gtts(text, v) {
    const cache = window.caches ? await caches.open('uq-tts').catch(() => null) : null;
    if (cache) { const hit = await cache.match(ckey(text, v)).catch(() => null); if (hit) { const d = await hit.json(); return { pcm: new Float32Array(d.b ? decode(d.b) : []), rate: d.rate }; } }
    const res = await gttsFetch(text, v);
    if (cache && text.length < 400) cache.put(ckey(text, v), new Response(JSON.stringify({ b: res.b64, rate: res.rate }))).catch(() => {});
    return res;
  }
  function decode(b64) { const bin = atob(b64), n = bin.length >> 1, out = new Float32Array(n);
    for (let i = 0; i < n; i++) { let x = bin.charCodeAt(2 * i) | (bin.charCodeAt(2 * i + 1) << 8); if (x >= 32768) x -= 65536; out[i] = x / 32768; } return out; }
  async function gttsFetch(text, v) {
    const k = gkey(); if (!k) throw new Error('no key');
    const body = JSON.stringify({ contents: [{ parts: [{ text: (v.attitude ? 'Say this ' + v.attitude + ': ' : '') + text }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: v.gvoice || 'Kore' } } } } });
    let saved = ''; try { saved = localStorage.getItem('hub.uq.ttsmodel') || ''; } catch {}
    let last = 'AI voice unavailable';
    for (const m of [saved, ...TTS_MODELS].filter((x, i, a) => x && a.indexOf(x) === i)) {
      const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + m + ':generateContent';
      let r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': k }, body });
      if (r.status === 401 || r.status === 403) r = await fetch(url + '?key=' + encodeURIComponent(k), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      if (!r.ok) { last = r.status === 429 ? 'AI voice limit reached for now' : 'AI voice error ' + r.status; if (r.status === 429) { try { localStorage.removeItem('hub.uq.ttsmodel'); } catch {} } continue; }   /* each voice model has its own limit: try the next */
      const d = await r.json(), part = (((d.candidates || [])[0] || {}).content || {}).parts || [], a = part.find(p => p.inlineData || p.inline_data);
      if (!a) { last = 'no audio'; continue; }
      try { localStorage.setItem('hub.uq.ttsmodel', m); } catch {}
      const inl = a.inlineData || a.inline_data, rate = +((/rate=(\d+)/.exec(inl.mimeType || inl.mime_type || '') || [])[1]) || 24000;
      return { pcm: decode(inl.data), rate, b64: inl.data };
    }
    throw new Error(last);
  }
  /* real effects on the voice itself */
  function treat(pcm, rate, fx) {
    let x = pcm;
    if (fx.stutter) { const o = [], seg = Math.round(rate * .07); for (let i = 0; i < x.length; i += seg) { const s = x.subarray(i, i + seg); o.push(s); if (Math.random() < fx.stutter * .25) { o.push(s); if (Math.random() < .4) o.push(s); } if (Math.random() < fx.jitter * .04) o.push(new Float32Array(Math.round(seg * .6))); } const n = o.reduce((a, s) => a + s.length, 0); x = new Float32Array(n); let p = 0; for (const s of o) { x.set(s, p); p += s.length; } }
    const crush = fx.crush || 0, ring = fx.ring || 0;
    if (crush || ring) { const lv = crush ? Math.pow(2, crush) : 0, hold = crush ? Math.max(1, Math.round(6 - crush / 2)) : 1; let h = 0;
      for (let i = 0; i < x.length; i++) { if (i % hold === 0) h = lv ? Math.round(x[i] * lv) / lv : x[i]; let y = h; if (ring) y *= (1 - ring) + ring * Math.sin(2 * Math.PI * fx.ringHz * i / rate); x[i] = y; } }
    return x;
  }
  function playPcm(pcm, rate, fx, onstart, onend) {
    const c = ctx(); if (!c) throw new Error('no audio');
    const x = treat(pcm, rate, fx), b = c.createBuffer(1, x.length, rate); b.copyToChannel ? b.copyToChannel(x, 0) : b.getChannelData(0).set(x);
    const src = c.createBufferSource(); src.buffer = b; src.playbackRate.value = fx.speed || 1;
    let node = src;
    if (fx.band) { const hp = c.createBiquadFilter(), lp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = fx.band[0]; lp.type = 'lowpass'; lp.frequency.value = fx.band[1]; node.connect(hp); hp.connect(lp); node = lp; }
    const out = c.createGain(); out.gain.value = 1; node.connect(out); out.connect(c.destination);
    if (fx.echo) { const d = c.createDelay(1), g = c.createGain(); d.delayTime.value = fx.echo; g.gain.value = .28; node.connect(d); d.connect(g); g.connect(c.destination); }
    src.onended = () => { if (cur === src) cur = null; onend(); };
    cur = src; onstart(); src.start();
  }
  /* AI-voice versions of the styles: real filters on the voice */
  const AIFX = { clean: {}, cyber: { crush: 7, band: [120, 7000], echo: .06 }, glitch: { stutter: .5, jitter: .5, crush: 6 }, netrunner: { speed: 1.08, band: [300, 9000], echo: .04 },
    radio: { band: [350, 3200], crush: 6 }, corrupted: { stutter: .9, jitter: 1, crush: 4, ring: .5, ringHz: 45, speed: .93 } };

  U.say = (text, byVoice) => {
    const v = U.voice(); if (!text || v.speak === 'never' || (v.speak === 'voice' && !byVoice)) return;
    const t = plain(text).slice(0, 1200); if (!t) return;
    U.hush();
    const id = sayId, st = on => { U.speaking = on; U.onState && U.onState(); }, fx = U.FX[v.fx] || U.FX.clean;
    if (v.engine === 'ai' && gkey()) {
      st(true);
      gtts(t, v).then(a => { if (id !== sayId) return;
        if (fx.intro) U.sfx(fx.intro);
        playPcm(a.pcm, a.rate, AIFX[v.fx] || {}, () => { st(true); bedOn(fx.bed); }, () => { bedOff(); if (fx.intro) U.sfx('end'); st(false); if (byVoice && U.onSpoken) U.onSpoken(); });
      }).catch(e => { if (id !== sayId) return; st(false); if (!U._ttsWarned) { U._ttsWarned = 1; K.toast(e.message + ': using the phone voice.'); } sayDevice(t, v, byVoice); });
      return;
    }
    sayDevice(t, v, byVoice);
  };
  function sayDevice(t, v, byVoice) {
    const N = window.LifeHubNative;
    /* in the Android app the WebView has no voices: use the phone's own text-to-speech */
    if (N && N.speak && (!window.speechSynthesis || !voices().length)) {
      const fx = U.FX[v.fx] || U.FX.clean, dutch = v.lang === 'nl' || (v.lang === 'auto' && looksDutch(t)), id = sayId;
      U.speaking = true; U.onState && U.onState(); if (fx.intro) U.sfx(fx.intro);
      N.speak(t, dutch ? 'nl' : 'en', (+v.rate || 1) * (fx.rate || 1), fx.pitch || 1);
      let started = false; const t0 = Date.now();
      const poll = setInterval(() => { const on = N.isSpeaking(); if (on) started = true;
        if (id !== sayId || (!on && (started || Date.now() - t0 > 6000))) { clearInterval(poll); U.speaking = false; U.onState && U.onState(); if (id === sayId && byVoice && U.onSpoken) U.onSpoken(); } }, 300);
      return;
    }
    if (!window.speechSynthesis) return;
    const fx = U.FX[v.fx] || U.FX.clean, dutch = v.lang === 'nl' || (v.lang === 'auto' && looksDutch(t));
    const all = voices(), pick = all.find(x => x.voiceURI === v.voice && /^nl/i.test(x.lang) === dutch) || all.find(x => /^nl/i.test(x.lang) === dutch);
    /* split into chunks: per sentence, and in glitchy styles into small word groups */
    let parts = t.match(/[^.!?]+[.!?]*/g) || [t];
    if (fx.chunk) parts = parts.flatMap(p => { const w = p.trim().split(/\s+/), out = []; for (let i = 0; i < w.length;) { const n = Math.max(1, fx.chunk + Math.round((Math.random() - .5) * fx.chunk)); out.push(w.slice(i, i + n).join(' ')); i += n; } return out; });
    parts = parts.map(p => p.trim()).filter(Boolean);
    const st = on => { U.speaking = on; U.onState && U.onState(); };
    if (fx.intro) U.sfx(fx.intro);
    parts.forEach((p, i) => {
      if (fx.stutter && Math.random() < fx.stutter) { const w = p.split(' '), j = Math.floor(Math.random() * w.length), x = w[j].replace(/[^\p{L}]/gu, ''); if (x.length > 2) w[j] = x.slice(0, 2) + '-' + x.slice(0, 2) + '-' + w[j]; p = w.join(' '); }
      const u = new SpeechSynthesisUtterance(p);
      if (pick) u.voice = pick; u.lang = pick ? pick.lang : dutch ? 'nl-NL' : 'en-US';
      const j = () => (Math.random() * 2 - 1) * fx.jitter;
      u.pitch = Math.min(2, Math.max(0, fx.pitch + j())); u.rate = Math.min(3, Math.max(.5, (+v.rate || 1) * (fx.rate + j() * .4)));
      if (i === 0) u.onstart = () => { st(true); bedOn(fx.bed); };
      else if (fx.jitter >= .15) u.onstart = () => { if (Math.random() < .6) U.sfx('tick'); };
      if (i === parts.length - 1) u.onend = () => { bedOff(); if (fx.intro) U.sfx('end'); st(false); if (byVoice && U.onSpoken) U.onSpoken(); };
      u.onerror = () => { bedOff(); st(false); };
      speechSynthesis.speak(u);
    });
  }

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

  /* ---------- PCs: your own Jarvis server (Documents\jarvis) ----------
     hub.uq.pcs (synced): [{ id, name, url }]   hub.uq.pckeys (this device only): { id: key } */
  U.pcs = () => K.get('uq.pcs', []) || [];
  U.pcFor = name => { const l = U.pcs(); if (!l.length) return null; const n = String(name || '').toLowerCase();
    return (n && (l.find(p => p.name.toLowerCase() === n) || l.find(p => p.name.toLowerCase().includes(n) || n.includes(p.name.toLowerCase()))))
      || l.find(p => p.name.toLowerCase() === U.device().name.toLowerCase()) || l[0]; };
  U.pcRisky = c => /\b(shut ?down|restart|reboot|sleep|lock|unlock|log ?off|sign out|close|force|kill|type|delete|uninstall|bedtime|afsluiten|herstart|slaap|vergrendel)\b/i.test(String(c || ''));
  U.pcSend = async (command, name) => {
    const p = U.pcFor(name); if (!p) throw new Error('No PC linked yet (⚙️ → PCs)');
    const key = (K.get('uq.pckeys', {}) || {})[p.id]; if (!key) throw new Error(`No Jarvis key for ${p.name} on this device (⚙️ → PCs)`);
    let r; const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 15000);
    try { r = await fetch(p.url.replace(/\/+$/, '') + '/api/command', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Jarvis-Key': key }, body: JSON.stringify({ command: command, text: command }), signal: ctl.signal }); }
    catch (e) { throw new Error(`Can’t reach ${p.name}. Is it on, is Jarvis running, and is Tailscale on? (If this is the first time: open ${p.url} once in this browser and allow Uquna in Jarvis, see ⚙️ → PCs.)`); }
    finally { clearTimeout(t); }
    if (r.status === 401 || r.status === 403) throw new Error(`${p.name} refused the Jarvis key`);
    const txt = await r.text(); let d; try { d = JSON.parse(txt); } catch { d = txt; }
    if (!r.ok) throw new Error(`${p.name}: ${typeof d === 'string' ? d.slice(0, 120) : (d.error || d.message || 'error ' + r.status)}`);
    return typeof d === 'string' ? d.slice(0, 500) : (d.reply || d.say || d.message || d.text || d.result || JSON.stringify(d).slice(0, 500));
  };
  U.pcsPage = () => {
    const keys = () => K.get('uq.pckeys', {}) || {};
    const draw = () => (U.pcs().length ? U.pcs().map(p => row(`🖥️ <b>${esc(p.name)}</b>`, esc(p.url) + (keys()[p.id] ? ' · key saved here' : ' · <b>no key on this device</b>'), sbtn('test', p.id, 'Test') + sbtn('edit', p.id, '✏️', 'Edit') + sbtn('del', p.id, '🗑️', 'Remove'))).join('')
      : `<p class="muted small">No PCs yet. Add the address of your Jarvis server, e.g. its Tailscale address <code>https://100.x.x.x:PORT</code>.</p>`) + sbtn('add', '', '＋ Add PC');
    const f = listSheet('PCs (Jarvis)', `<p class="small muted">Uquna sends PC commands to your own Jarvis server. The address syncs to your devices; the key stays on each device.</p><div data-pcs>${draw()}</div>`, async (b, f) => {
      const redraw = () => { f.querySelector('[data-pcs]').innerHTML = draw(); };
      const list = U.pcs(), p = list.find(x => x.id === b.dataset.id);
      if (b.dataset.x === 'add' || b.dataset.x === 'edit') { f.closest('.sheet-bg').remove(); editPc(p); }
      if (b.dataset.x === 'del' && p && confirm('Remove ' + p.name + '?')) { K.put('uq.pcs', list.filter(x => x !== p)); const k = keys(); delete k[p.id]; K.put('uq.pckeys', k); redraw(); }
      if (b.dataset.x === 'test' && p) { K.toast('Asking ' + p.name + '…'); try { K.toast('✓ ' + String(await U.pcSend('pc stats', p.name)).slice(0, 120)); } catch (e) { K.toast(e.message); } }
    });
  };
  function editPc(p) {
    K.form({ title: p ? 'Edit ' + p.name : 'Add PC', focus: !p,
      fields: [
        { k: 'name', label: 'Name', value: p ? p.name : U.device().name, required: true, hint: 'Use the same name as the device profile on that PC, then Uquna on that PC controls it by default.' },
        { k: 'url', label: 'Jarvis address', value: p ? p.url : 'https://', required: true, placeholder: 'https://100.x.x.x:8443' },
        { k: 'key', label: 'Jarvis key (stays on this device)', type: 'password', value: p ? ((K.get('uq.pckeys', {}) || {})[p.id] || '') : '' },
      ],
      save(v) {
        if (!/^https?:\/\//i.test(v.url)) { K.toast('Address must start with https://'); return false; }
        const list = U.pcs(), x = p ? list.find(y => y.id === p.id) : { id: K.uid() }; x.name = v.name; x.url = v.url.replace(/\/+$/, ''); if (!p) list.push(x); K.put('uq.pcs', list);
        const k = K.get('uq.pckeys', {}) || {}; if (v.key) k[x.id] = v.key; else delete k[x.id]; K.put('uq.pckeys', k); setTimeout(U.pcsPage, 50);
      } });
  }

  /* ---------- pages (bottom sheets) ---------- */
  const when = t => { const d = new Date(t); return (K.ymd(d) === K.ymd() ? 'Today' : K.fmtDay ? K.fmtDay(K.ymd(d)) : K.ymd(d)) + ' ' + K.hm(d); };
  function listSheet(title, html, onClick) {
    const f = K.form({ title, fields: [{ type: 'html', k: '_', html: `<div data-list>${html}</div>` }], saveLabel: 'Close', save() {}, focus: false });
    f.querySelector('[data-cancel]').hidden = true;
    f.addEventListener('click', e => { const b = e.target.closest('[data-x]'); if (b) { e.preventDefault(); onClick(b, f); } });
    return f;
  }
  const row = (main, sub, btns) => `<div style="display:flex;gap:8px;align-items:center;padding:9px 0;border-top:1px solid var(--line)"><div style="flex:1;min-width:0">${main}${sub ? `<div class="small muted">${sub}</div>` : ''}</div>${btns || ''}</div>`;
  const sbtn = (x, id, label, aria) => `<button type="button" class="btn" style="padding:6px 10px" data-x="${x}" data-id="${esc(id)}" aria-label="${esc(aria || String(label).replace(/<[^>]*>/g, ""))}">${label}</button>`;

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

  /* routines: a name + plain-language steps that Uquna carries out with its tools */
  const RDEF = [
    { id: 'r-night', name: 'Goodnight', steps: 'Tell me tomorrow’s first lesson, when to leave and my bedtime; set an alarm at the wake time if there is no alarm yet; if my PC is set up: lock it.' },
    { id: 'r-gym', name: 'Gym mode', steps: 'Show today’s workout, tell me how much water I still need, then open the Workout app.' },
    { id: 'r-morning', name: 'Morning', steps: 'Give my morning briefing: lessons, bus, tests, to-dos due today, workout and water.' },
  ];
  U.routines = () => K.get('uq.routines', null) || RDEF;
  U.routinesPage = () => {
    const draw = () => U.routines().map(r => row(`<b>${esc(r.name)}</b><div class="small muted">${esc(r.steps)}</div>`, 'Say “' + esc(r.name.toLowerCase()) + '”', sbtn('edit', r.id, 'Edit') + sbtn('del', r.id, 'Delete'))).join('') || '<p class="muted small">No routines.</p>';
    const edit = r => K.form({ title: r ? 'Edit routine' : 'New routine', fields: [{ k: 'name', label: 'Name (what you say)', value: r ? r.name : '', placeholder: 'e.g. Study mode' }, { k: 'steps', label: 'What Uquna should do', type: 'textarea', value: r ? r.steps : '', placeholder: 'e.g. Start a 25 min focus timer, tell me my homework for tomorrow' }],
      save(o) { if (!o.name.trim() || !o.steps.trim()) return false; const l = U.routines().slice(), x = { id: r ? r.id : 'r-' + Date.now(), name: o.name.trim(), steps: o.steps.trim() }, i = l.findIndex(y => r && y.id === r.id); if (i >= 0) l[i] = x; else l.push(x); K.put('uq.routines', l); setTimeout(U.routinesPage, 50); } });
    listSheet('Routines', `<p class="small muted">Say or type the name and Uquna does all the steps (changes still get one confirm).</p>` + sbtn('add', '', '＋ New routine') + `<div data-r>${draw()}</div>`, (b, f) => {
      const l = U.routines(), r = l.find(x => x.id === b.dataset.id);
      if (b.dataset.x === 'add') { f.closest('.sheet-bg').remove(); edit(null); }
      if (b.dataset.x === 'edit' && r) { f.closest('.sheet-bg').remove(); edit(r); }
      if (b.dataset.x === 'del' && r && confirm('Delete “' + r.name + '”?')) { K.put('uq.routines', l.filter(x => x !== r)); f.querySelector('[data-r]').innerHTML = draw(); }
    });
  };
  U.settings = () => {
    const v = U.voice(), vs = voices();
    const f = K.form({
      title: 'Uquna on “' + U.device().name + '”',
      fields: [
        { type: 'html', k: '_n', html: `<div class="row-btns" style="flex-wrap:wrap;gap:6px;margin-bottom:10px">${sbtn('mem', '', K.li('ai') + 'Memory')}${sbtn('log', '', K.li('notes') + 'What it did')}${sbtn('dev', '', K.li('pc') + 'Devices')}${sbtn('pcs', '', K.li('pc') + 'PCs')}${sbtn('rt', '', K.li('bolt') + 'Routines')}</div>` },
        { k: 'ask', label: 'When Uquna changes something', type: 'seg', value: K.get('uq.ask', 'never'), options: [['never', 'Just do it (Undo button)'], ['always', 'Ask me first']] },
        { k: 'speak', label: 'Speak answers out loud', type: 'seg', value: v.speak, options: [['always', 'Always'], ['voice', 'When I talk'], ['never', 'Never']] },
        { k: 'convo', label: 'Conversation mode: listen again after answering', type: 'checkbox', value: v.convo },
        { k: 'lang', label: 'Language', type: 'seg', value: v.lang, options: [['en', 'English'], ['nl', 'Nederlands']] },
        { k: 'voice', label: 'Phone/PC voice', type: 'select', value: v.voice, options: [['', 'Default']].concat(vs.map(x => [x.voiceURI, `${x.name} (${x.lang})`])), hint: vs.length ? '' : (window.LifeHubNative && LifeHubNative.speak ? 'Uses your phone’s own voice (Android text-to-speech).' : 'No voices found in this browser yet.') },
        { k: 'engine', label: 'Voice', type: 'seg', value: v.engine, options: [['ai', 'AI voice (real)'], ['device', 'Phone/PC voice']] },
        { k: 'gvoice', label: 'AI voice', type: 'select', value: v.gvoice, options: U.GVOICES.map(([n, d]) => [n, n + ' · ' + d]), hint: 'Uses your Gemini key. Free, but Google limits how much per day; after that the phone voice takes over.' },
        { k: 'attitude', label: 'How it talks (AI voice)', value: v.attitude, placeholder: 'e.g. cool, low and a bit sarcastic' },
        { k: 'fx', label: 'Voice style', type: 'seg', value: v.fx, options: Object.entries(U.FX).map(([k, x]) => [k, x.label]) },
        { k: 'rate', label: 'Speed', type: 'seg', value: String(v.rate), options: [['0.8', 'Slow'], ['1', 'Normal'], ['1.2', 'Fast'], ['1.4', 'Faster']] },
        { type: 'html', k: '_t', html: sbtn('test', '', K.li('speaker') + 'Test voice') },
      ],
      focus: false,
      save(o) { K.put('uq.ask', o.ask === 'always' ? 'always' : 'never'); K.put('uq.voice', { speak: o.speak, convo: !!o.convo, lang: o.lang, voice: o.voice, rate: +o.rate || 1, fx: o.fx || 'clean', engine: o.engine || 'ai', gvoice: o.gvoice, attitude: o.attitude }); K.toast('Saved for this device'); },
    });
    f.addEventListener('click', e => {
      const b = e.target.closest('[data-x]'); if (!b) return; e.preventDefault();
      if (b.dataset.x === 'test') { const old = K.get('uq.voice', {}); const sel = f.querySelector('[data-seg="rate"] [aria-pressed="true"]'), lg = f.querySelector('[data-seg="lang"] [aria-pressed="true"]');
        K.put('uq.voice', Object.assign({}, old, { voice: f.elements.voice.value, rate: sel ? +sel.dataset.v : 1, lang: lg ? lg.dataset.v : 'en', speak: 'always', engine: (f.querySelector('[data-seg="engine"] [aria-pressed="true"]') || {}).dataset?.v || 'ai', gvoice: f.elements.gvoice.value, attitude: f.elements.attitude.value, fx: (f.querySelector('[data-seg="fx"] [aria-pressed="true"]') || {}).dataset?.v || 'clean' }));
        U.say(lg && lg.dataset.v === 'nl' ? 'Hoi, ik ben Uquna. Systemen online. Zo klink ik.' : 'Hi, I am Uquna. All systems online. This is how I sound.', false); K.put('uq.voice', old); return; }
      f.closest('.sheet-bg').remove();
      ({ mem: U.memoryPage, log: U.logPage, dev: U.devicesPage, pcs: U.pcsPage, rt: U.routinesPage })[b.dataset.x]();
    });
  };
})();
