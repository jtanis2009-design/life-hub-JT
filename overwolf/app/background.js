/* Uquna for Overwatch: listens to Overwolf's live game events while you play and, when a match ends,
   sends it to your Uquna account (Firestore users/{uid}/hub, the same place Uquna's cloud sync uses).
   Uquna then shows it in Overwatch → Games on every device. */
'use strict';
const OW_GAME = 10844;
const FEATURES = ['gep_internal', 'game_info', 'match_info', 'kill', 'assist', 'death', 'roster'];
const FB = { key: 'AIzaSyDYVE8Uk3s277R3fYXH3adm6w_HMnS3EPE', docs: 'projects/workout-log-jasontanis/databases/(default)/documents' };

const J = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } };
const S = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };

/* ---------- a small debug log (shown in the window, so problems can be sent to Claude) ---------- */
function log(kind, data) {
  const l = J('uq.log', []); l.push({ t: Date.now(), kind, data: typeof data === 'string' ? data : JSON.stringify(data).slice(0, 600) });
  S('uq.log', l.slice(-400)); notify();
}
const listeners = new Set();
function notify() { listeners.forEach(f => { try { f(); } catch (e) {} }); }

/* ---------- login (the same email and password as Uquna / Workout) ---------- */
async function login(email, password) {
  const r = await fetch('https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=' + FB.key, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password, returnSecureToken: true }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) { const m = (d.error && d.error.message) || ''; throw new Error(/PASSWORD|CREDENTIAL|EMAIL_NOT_FOUND/.test(m) ? 'Wrong email or password.' : 'Login failed (' + (m || r.status) + ').'); }
  S('uq.auth', { uid: d.localId, email: d.email, rt: d.refreshToken, it: d.idToken, exp: Date.now() + (+d.expiresIn || 3600) * 1000 });
  log('login', d.email); flush(); return d.email;
}
function logout() { localStorage.removeItem('uq.auth'); notify(); }
async function token() {
  const a = J('uq.auth', null); if (!a || !a.rt) return null;
  if (a.it && Date.now() < a.exp - 60000) return a;
  const r = await fetch('https://securetoken.googleapis.com/v1/token?key=' + FB.key, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=refresh_token&refresh_token=' + encodeURIComponent(a.rt) });
  if (!r.ok) { if (r.status === 400) { logout(); throw new Error('Login expired: log in again.'); } throw new Error('No internet?'); }
  const d = await r.json(); a.it = d.id_token; a.rt = d.refresh_token || a.rt; a.exp = Date.now() + (+d.expires_in || 3600) * 1000; S('uq.auth', a); return a;
}

/* ---------- sending: matches wait in a queue until the cloud has them ---------- */
const docId = k => k.replace(/[^A-Za-z0-9_-]/g, c => '~' + c.charCodeAt(0).toString(16));
let flushing = false;
async function flush() {
  const q = J('uq.queue', []); if (!q.length || flushing) return;
  flushing = true;
  try {
    const t = await token(); if (!t) { flushing = false; return; }
    const now = Date.now();
    const writes = q.map(m => { const k = 'hub.owmatches|' + m.id; m.updated = now;
      return { update: { name: `${FB.docs}/users/${t.uid}/hub/${docId(k)}`, fields: { k: { stringValue: k }, j: { stringValue: JSON.stringify(m) }, t: { integerValue: String(now) }, d: { booleanValue: false } } },
        updateTransforms: [{ fieldPath: 's', setToServerValue: 'REQUEST_TIME' }] }; });
    const r = await fetch('https://firestore.googleapis.com/v1/' + FB.docs + ':commit', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + t.it }, body: JSON.stringify({ writes }) });
    if (!r.ok) throw new Error('Cloud error ' + r.status);
    const sent = J('uq.sent', []).concat(q).slice(-50); S('uq.sent', sent);
    const left = J('uq.queue', []).filter(m => !q.some(x => x.id === m.id)); S('uq.queue', left);
    S('uq.state', { at: Date.now(), err: '' }); log('sent', q.map(m => `${m.map} ${m.result}`).join(', '));
  } catch (e) { S('uq.state', { at: Date.now(), err: e.message }); log('error', e.message); }
  flushing = false; notify();
}
setInterval(flush, 60000);

/* ---------- reading the match from Overwolf's game events ---------- */
let info = {}, cur = null, endTimer = null;
const low = v => String(v == null ? '' : v).toLowerCase();
function startMatch(why) { cur = { start: Date.now(), k: 0, d: 0, a: 0, info: {}, segs: [] }; log('match start', why); notify(); }
function parseRoster() {   /* roster_0..roster_N: JSON with each player; take yours */
  const me = low(info.battle_tag || info.player_name || '');
  let mine = null;
  for (const [k, v] of Object.entries(info)) {
    if (!/^roster/.test(k) || !v) continue;
    let p; try { p = typeof v === 'string' ? JSON.parse(v) : v; } catch (e) { continue; }
    if (!p || typeof p !== 'object') continue;
    const name = low(p.battlenet_tag || p.battle_tag || p.player_name || p.name || '');
    if (p.is_local === true || p.is_local === 'true' || p.is_me === true || (me && name && (name === me || me.startsWith(name + '#') || name.startsWith(me)))) mine = p;
  }
  return mine;
}
const pick = (o, re) => { if (!o) return null; for (const [k, v] of Object.entries(o)) if (re.test(k) && v !== '' && v != null && !isNaN(+v)) return +v; return null; };
function modeOf(text) {   /* Stadium first (it has its own ranked), then Competitive / Quick Play; fmt = 6v6, 5v5, 2v2v2, … */
  const t = low(text), fm = t.match(/(\d)\s*v\s*(\d)(?:\s*v\s*(\d))?/), fmt = fm ? fm.slice(1).filter(Boolean).join('v') : '';
  const comp = /compet|\branked/.test(t) && !/unranked/.test(t);
  return { mode: /stadium/.test(t) ? 'stadium' : comp ? 'comp' : /quick|unranked|\bqp\b/.test(t) ? 'qp' : /arcade/.test(t) ? 'arcade' : t ? 'other' : '',
    ranked: comp, fmt, six: fmt === '6v6', queue: /open/.test(t) ? 'open' : /role/.test(t) ? 'role' : '' };
}
function resultOf(v) { const t = low(v); return /victory|win/.test(t) ? 'win' : /defeat|loss|lose|lost/.test(t) ? 'loss' : /draw|tie/.test(t) ? 'draw' : ''; }
function endMatch(why) {
  if (!cur) return; clearTimeout(endTimer);
  endTimer = setTimeout(() => {   /* wait a moment for the final outcome and roster */
    if (!cur) return;
    const segs = heroTimes(Date.now()), m = cur; cur = null;
    const me = parseRoster(), label = [info.game_mode, info.game_type, info.game_queue_type, info.queue_type, info.mode].filter(Boolean).join(' · ');
    const md = modeOf(label), result = resultOf(info.match_outcome || info.outcome || info.result || m.outcome);
    const end = Date.now(), dur = Math.round((end - m.start) / 1000);
    if (/practice|training|tutorial|custom|lobby/.test(low(label)) || (!result && dur < 120)) { log('skipped', `${label || 'no mode'} · ${dur}s · ${why}`); notify(); return; }
    const match = { id: 'pc' + m.start.toString(36), at: end, start: m.start, dur, map: info.map_name || info.map || '', label, mode: md.mode, ranked: md.ranked, fmt: md.fmt, six: md.six, queue: md.queue, result,
      score: info.score || info.match_score || '', hero: (me && (me.hero_name || me.hero)) || info.hero_name || info.hero || '', heroes: segs,
      k: Math.max(m.k, pick(me, /^(kills|eliminations|elims)$/) || 0), d: Math.max(m.d, pick(me, /^deaths$/) || 0), a: Math.max(m.a, pick(me, /^assists$/) || 0),
      dmg: pick(me, /damage|dmg/), heal: pick(me, /heal/), src: 'pc', created: end, why };
    const q = J('uq.queue', []); q.push(match); S('uq.queue', q);
    log('match end', match); flush();
  }, 8000);
}
/* hero swaps: every time your hero changes, start a new piece of time */
function heroCheck() {
  if (!cur) return; const me = parseRoster(), h = me && (me.hero_name || me.hero) || info.hero_name || info.hero; if (!h) return;
  const last = cur.segs[cur.segs.length - 1]; if (last && last.hero === h) return;
  cur.segs.push({ hero: h, from: Date.now() }); log('hero', h);
}
function heroTimes(end) {   /* [{hero, sec}] added up per hero, in the order first played */
  const out = []; (cur && cur.segs || []).forEach((g, i, l) => { const sec = Math.round(((l[i + 1] ? l[i + 1].from : end) - g.from) / 1000), o = out.find(x => x.hero === g.hero); if (o) o.sec += sec; else out.push({ hero: g.hero, sec }); });
  return out;
}
function onInfo(e) {
  const f = e && e.info; if (!f) return;
  for (const cat of Object.keys(f)) for (const [k, v] of Object.entries(f[cat] || {})) {
    const old = info[k]; info[k] = v;
    if (!/^roster/.test(k)) log('info', `${cat}.${k} = ${String(v).slice(0, 200)}`);
    if (k === 'match_outcome' && v) { if (cur) { cur.outcome = v; endMatch('outcome'); } }
    else if ((k === 'map' || k === 'map_name' || k === 'game_mode') && v && !cur) startMatch(`${k}=${v}`);
    else if ((k === 'map' || k === 'map_name') && cur && old && v !== old) { endMatch('map changed'); }
    else if (/state/.test(k) && cur && /end|finish|over|post/.test(low(v))) endMatch(`${k}=${v}`);
    else if (/state/.test(k) && !cur && /start|progress|in_?game|playing/.test(low(v))) startMatch(`${k}=${v}`);
  }
  heroCheck(); notify();
}
function onEvents(e) {
  for (const ev of (e && e.events) || []) {
    const n = low(ev.name); log('event', `${ev.name} ${ev.data || ''}`.slice(0, 300));
    if (/match_start|round_start|game_start/.test(n) && !cur) startMatch(n);
    else if (/match_end|game_end|match_over/.test(n)) endMatch(n);
    else if (cur && /^kill|elimination/.test(n)) cur.k++;
    else if (cur && /^death/.test(n)) cur.d++;
    else if (cur && /^assist/.test(n)) cur.a++;
  }
}

/* register for Overwatch's events once the game runs (Overwolf asks for a few tries) */
let registered = false;
function register(tries) {
  overwolf.games.events.setRequiredFeatures(FEATURES, r => {
    if (r && (r.success || r.status === 'success') && (r.supportedFeatures || []).length) { registered = true; log('ready', 'listening: ' + r.supportedFeatures.join(', ')); return; }
    if (tries > 0) setTimeout(() => register(tries - 1), 3000); else log('error', 'Overwolf didn’t give Overwatch events: ' + JSON.stringify(r));
  });
}
function gameRunning(g) { return g && g.isRunning && Math.floor(g.id / 10) === OW_GAME; }
overwolf.games.events.onInfoUpdates2.addListener(onInfo);
overwolf.games.events.onNewEvents.addListener(onEvents);
overwolf.games.onGameInfoUpdated.addListener(e => {
  const g = e && e.gameInfo; if (!g || Math.floor(g.id / 10) !== OW_GAME) return;
  if (g.isRunning && e.runningChanged) { log('game', 'Overwatch started'); registered = false; register(10); }
  if (!g.isRunning && e.runningChanged) { log('game', 'Overwatch closed'); if (cur) endMatch('game closed'); }
});
overwolf.games.getRunningGameInfo(g => { if (gameRunning(g)) register(10); });

/* the window: open it from the dock, or right away when you still need to log in */
function openMain() { overwolf.windows.obtainDeclaredWindow('main', r => { if (r && r.window) overwolf.windows.restore(r.window.id); }); }
overwolf.extensions.onAppLaunchTriggered.addListener(openMain);
if (!J('uq.auth', null)) openMain();
flush();

window.UQ = { login, logout, flush, listeners, openMain, state: () => ({ auth: J('uq.auth', null), queue: J('uq.queue', []), sent: J('uq.sent', []), log: J('uq.log', []), st: J('uq.state', {}), live: cur, registered, info }) };
