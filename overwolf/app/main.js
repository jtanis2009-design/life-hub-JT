'use strict';
const bg = overwolf.windows.getMainWindow().UQ;
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ago = t => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago'; };
const MODE = m => (m.mode === 'stadium' ? 'Stadium' + (m.ranked ? ' Ranked' : '') : m.mode === 'comp' ? 'Competitive' : m.mode === 'qp' ? 'Quick Play' : m.mode === 'arcade' ? 'Arcade' : m.label || 'Match') + (m.fmt && m.fmt !== '5v5' ? ' ' + m.fmt : m.six ? ' 6v6' : '') + (m.queue ? ` · ${m.queue === 'open' ? 'Open' : 'Role'} Queue` : '');
let err = '';
function render() {
  const s = bg.state(), a = s.auth;
  let h = '';
  if (!a) h += `<div class="card"><div class="k">Connect to Uquna</div><p class="small muted" style="margin:0 0 8px">Log in with the same email and password you use in Uquna (Workout → You). Your password isn’t saved, only a login key.</p>
    <form id="login"><input name="email" type="email" placeholder="Email" required autocomplete="username"><input name="pw" type="password" placeholder="Password" required autocomplete="current-password">
    ${err ? `<p class="small l" style="margin:0 0 8px">${esc(err)}</p>` : ''}<button class="btn p" type="submit">Log in</button></form></div>`;
  else h += `<div class="card"><div class="k">Connected</div>✓ Sending matches to <b>${esc(a.email)}</b>
    <div class="small muted" style="margin-top:4px">${s.st.err ? `<span class="l">${esc(s.st.err)}</span>` : s.st.at ? 'Last sent ' + ago(s.st.at) : 'Nothing sent yet'}${s.queue.length ? ` · ${s.queue.length} waiting` : ''}</div>
    <div style="margin-top:10px;display:flex;gap:8px"><button class="btn" id="send">Send now</button><button class="btn" id="out">Log out</button></div></div>`;
  h += `<div class="card"><div class="k">Overwatch</div><span class="dot ${s.registered ? 'on' : ''}"></span>${s.registered ? 'Listening to your games' : 'Waiting for Overwatch to start'}
    ${s.live ? `<div class="small" style="margin-top:6px">🎮 Match in progress${s.info.map || s.info.map_name ? ' on <b>' + esc(s.info.map_name || s.info.map) + '</b>' : ''} · started ${ago(s.live.start)}</div>` : ''}
    <p class="small muted" style="margin:8px 0 0">Keep this app on (it starts by itself with Overwatch). After each match, it shows up in Uquna → Overwatch → Games within a minute.</p></div>`;
  const list = s.sent.concat(s.queue).sort((x, y) => y.at - x.at).slice(0, 12);
  h += `<div class="card"><div class="k">Recent matches</div>${list.length ? list.map(m => `<div class="m"><span><b>${esc(m.map || 'Unknown map')}</b><br><span class="small muted">${esc(MODE(m))}${m.hero ? ' · ' + esc(m.hero) : ''} · ${ago(m.at)}${s.queue.some(q => q.id === m.id) ? ' · waiting to send' : ''}</span></span><span class="${m.result === 'win' ? 'w' : m.result === 'loss' ? 'l' : 'muted'}">${m.result === 'win' ? 'Victory' : m.result === 'loss' ? 'Defeat' : m.result === 'draw' ? 'Draw' : '?'}<br><span class="small muted">${m.k}/${m.d}/${m.a}</span></span></div>`).join('') : '<p class="small muted" style="margin:0">No matches yet. Play one!</p>'}</div>`;
  h += `<details><summary>Problem? Debug log</summary><p class="small muted">If games don’t show up, copy this and send it to Claude.</p><button class="btn" id="copy">Copy log</button>
    <pre>${esc(s.log.slice(-80).reverse().map(x => `${new Date(x.t).toLocaleTimeString()} ${x.kind}: ${x.data}`).join('\n'))}</pre></details>`;
  const open = document.querySelector('details') && document.querySelector('details').open;
  document.getElementById('app').innerHTML = h;
  if (open) document.querySelector('details').open = true;
  const f = document.getElementById('login');
  if (f) f.onsubmit = async e => { e.preventDefault(); err = ''; try { await bg.login(f.email.value.trim(), f.pw.value); } catch (x) { err = x.message; } render(); };
  const b = id => document.getElementById(id);
  if (b('send')) b('send').onclick = () => bg.flush();
  if (b('out')) b('out').onclick = () => { if (confirm('Log out? New matches will wait until you log in again.')) bg.logout(); };
  if (b('copy')) b('copy').onclick = () => { const t = JSON.stringify(bg.state().log.slice(-300)); overwolf.utils.placeOnClipboard(t); b('copy').textContent = 'Copied ✓'; };
}
bg.listeners.add(render);
window.addEventListener('beforeunload', () => bg.listeners.delete(render));
overwolf.windows.getCurrentWindow(r => {
  const id = r.window.id;
  document.getElementById('min').onclick = () => overwolf.windows.minimize(id);
  document.getElementById('close').onclick = () => overwolf.windows.close(id);
});
render(); setInterval(render, 30000);
