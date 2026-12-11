/* Uquna AI (Google Gemini), using the same key you saved in the Workout app (You tab → AI coach).
   Picks a free-tier model and falls back to the next one if a model is unavailable or out of quota. */
(function () {
  const K = window.K;
  const GEM = 'https://generativelanguage.googleapis.com/v1beta/';
  const PREF = ['gemini-flash-latest', 'gemini-2.5-flash', 'gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-2.0-flash', 'gemini-2.0-flash-lite'];
  const AVOID = /embedding|image|tts|audio|live|vision|omni|computer|robotics|pro|preview|exp|thinking|aqa|learnlm|nano|veo|lyria|imagen/;
  const key = () => { try { return String(localStorage.getItem('wl_aikey') || '').replace(/^"|"$/g, '').trim(); } catch { return ''; } };
  /* second AI: Groq (free, generous limits). hub.groqkey syncs like the Gemini key. */
  const gkey = () => { try { return String(JSON.parse(localStorage.getItem('hub.groqkey') || '""') || '').trim(); } catch { return ''; } };
  K.groqReady = () => !!gkey();
  K.aiReady = () => !!key() || !!gkey();
  try { if (!localStorage.getItem('wl_aipref2')) { localStorage.removeItem('wl_aimodel'); localStorage.setItem('wl_aipref2', '1'); } } catch {}   /* pick again once: faster models first */
  /* the key goes in a header; if Google says no (some newer “AQ.” keys), try it in the address instead and remember that */
  async function gfetch(url, opts = {}) {
    const viaUrl = () => fetch(url + (url.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(key()), Object.assign({}, opts, { headers: Object.assign({}, opts.headers) }));
    let mode = ''; try { mode = localStorage.getItem('wl_aiauth') || ''; } catch {}
    if (mode === 'url') return viaUrl();
    const r = await fetch(url, Object.assign({}, opts, { headers: Object.assign({ 'x-goog-api-key': key() }, opts.headers) }));
    if (r.status !== 401 && r.status !== 403) return r;
    const r2 = await viaUrl().catch(() => null);
    if (r2 && r2.ok) { try { localStorage.setItem('wl_aiauth', 'url'); } catch {} return r2; }
    return r;
  }

  async function candidates() {
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), 15000);
    let r; try { r = await gfetch(GEM + 'models?pageSize=200', { signal: ctl.signal }); } catch (e) { throw Object.assign(new Error(e.name === 'AbortError' ? 'Google’s AI didn’t answer. Try again in a minute.' : 'Couldn’t reach the AI. Are you online?'), { net: true }); } finally { clearTimeout(tm); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error((j.error && j.error.message) || 'HTTP ' + r.status), { status: r.status });
    const all = (j.models || []).filter(m => !m.supportedGenerationMethods || m.supportedGenerationMethods.includes('generateContent')).map(m => String(m.name).replace(/^models\//, ''));
    /* newest Gemini flash models first (Google retires old ones for new users), then the “-latest” names; skip ones that told us they're retired */
    const dead = deadList(), ver = n => { const m = n.match(/gemini-(\d+(?:\.\d+)?)/); return m ? parseFloat(m[1]) : 0; };
    const out = all.filter(n => /^gemini-/.test(n) && !AVOID.test(n) && /flash/.test(n) && !dead.includes(n))
      .sort((x, y) => (ver(y) - ver(x)) || (/lite/.test(y) - /lite/.test(x)));   /* same generation: the faster “lite” one first */
    return out.length ? out : PREF.filter(n => !dead.includes(n)).slice(0, 2);
  }
  /* ask through the service worker: keeps going while you're in another app; the page picks up the answer when you're back */
  const swReady = () => !!(navigator.serviceWorker && navigator.serviceWorker.controller && window.caches);
  function swFetch(url, init, ms) {
    const id = 'ai' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
    K.put('ai.waiting', { id, at: Date.now() });
    return new Promise((res, rej) => {
      let done = false;
      const finish = d => { if (done) return; done = true; navigator.serviceWorker.removeEventListener('message', onMsg); document.removeEventListener('visibilitychange', onVis); clearTimeout(tm);
        caches.open('lh-ai').then(c => c.delete(location.origin + '/__lhai/' + id)).catch(() => {});
        if (d.error && !d.slow) return direct();   /* the background helper couldn't get through: ask once more straight from this page */
        if (d.error) rej(Object.assign(new Error(d.error), { slow: true })); else res(new Response(d.body, { status: d.status, headers: { 'Content-Type': 'application/json' } })); };
      const direct = () => { const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
        fetch(url, Object.assign({}, init, { signal: c.signal })).then(r => r.text().then(b => res(new Response(b, { status: r.status, headers: { 'Content-Type': 'application/json' } }))))
          .catch(e => rej(Object.assign(new Error(e.name === 'AbortError' ? 'The AI took too long to answer.' : 'Couldn’t reach the AI. Are you online?'), e.name === 'AbortError' ? { slow: true } : { net: true })))
          .finally(() => clearTimeout(t)); };
      const look = async () => { try { const r = await (await caches.open('lh-ai')).match(location.origin + '/__lhai/' + id); if (r) finish(await r.json()); } catch {} };
      const onMsg = e => { if (e.data && e.data.type === 'ai-done' && e.data.id === id) finish(e.data); };
      const onVis = () => { if (document.visibilityState === 'visible') look(); };
      navigator.serviceWorker.addEventListener('message', onMsg); document.addEventListener('visibilitychange', onVis);
      const tm = setTimeout(async () => { await look(); finish({ error: 'The AI took too long to answer.', slow: true }); }, ms + 8000);
      navigator.serviceWorker.controller.postMessage({ type: 'ai', id, url, init, ms, notify: swNotify });
    });
  }
  let swNotify = '';
  async function bgFetch(url, opts, ms) {
    const k = key(), plain = { method: opts.method || 'GET', body: opts.body, headers: Object.assign({}, opts.headers) };
    let mode = ''; try { mode = localStorage.getItem('wl_aiauth') || ''; } catch {}
    const viaUrl = () => swFetch(url + (url.includes('?') ? '&' : '?') + 'key=' + encodeURIComponent(k), plain, ms);
    if (mode === 'url') return viaUrl();
    const r = await swFetch(url, Object.assign({}, plain, { headers: Object.assign({ 'x-goog-api-key': k }, plain.headers) }), ms);
    if (r.status !== 401 && r.status !== 403) return r;
    const r2 = await viaUrl().catch(() => null);
    if (r2 && r2.ok) { try { localStorage.setItem('wl_aiauth', 'url'); } catch {} return r2; }
    return r;
  }
  /* models that refuse the “no thinking” setting (remembered on this device) */
  const noThink = { has: m => { try { return JSON.parse(localStorage.getItem('wl_ainothink') || '[]').includes(m); } catch { return false; } },
    add: m => { try { const l = JSON.parse(localStorage.getItem('wl_ainothink') || '[]'); if (!l.includes(m)) localStorage.setItem('wl_ainothink', JSON.stringify(l.concat(m))); } catch {} } };
  const deadList = () => { try { return JSON.parse(localStorage.getItem('wl_aidead') || '[]'); } catch { return []; } };
  const markDead = m => { try { localStorage.setItem('wl_aidead', JSON.stringify([...new Set(deadList().concat(m))])); } catch {} };
  const RETIRED = /no longer available|not found|deprecated|retired|is not supported|not available to new/i;
  async function once(model, contents, opts) {
    const body = { contents };
    if (opts.system) body.systemInstruction = { parts: [{ text: opts.system }] };
    body.generationConfig = Object.assign(opts.json ? { responseMimeType: 'application/json' } : {},
      /* answer straight away instead of “thinking” first: much faster, and plenty for an assistant */
      noThink.has(model) ? {} : { thinkingConfig: { thinkingBudget: 0 } });
    if (opts.search) body.tools = [{ google_search: {} }];
    if (opts.tools && opts.tools.length) { body.tools = [{ functionDeclarations: opts.tools }]; body.toolConfig = { functionCallingConfig: { mode: 'AUTO' } }; }
    const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), opts.timeout || 35000);
    let r;
    try { const u = GEM + 'models/' + encodeURIComponent(model) + ':generateContent', o = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
      if (opts.bg && swReady()) { clearTimeout(tm); swNotify = opts.notify || ''; r = await bgFetch(u, o, opts.timeout || 35000); } else r = await gfetch(u, Object.assign({ signal: ctl.signal }, o)); }
    catch (e) { if (e.name === 'AbortError') throw Object.assign(new Error('The AI took too long to answer.'), { slow: true }); throw Object.assign(new Error('Couldn’t reach the AI. Are you online?'), { net: true }); }
    finally { clearTimeout(tm); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = (j.error && j.error.message) || 'HTTP ' + r.status;
      /* this model doesn't take the “don't think” setting: remember, and ask again without it */
      if (r.status === 400 && !/api key/i.test(msg) && !noThink.has(model)) { noThink.add(model); return once(model, contents, opts); }
      /* still refused: ask with only the last message (an odd old chat message can make Google refuse the whole request) */
      if (r.status === 400 && !/api key/i.test(msg) && contents.length > 1 && !opts._short) { const last = contents.filter(c => c.role === 'user' && c.parts.some(p => p.text)).pop(); if (last) return once(model, [last], Object.assign({}, opts, { _short: true })); }
      throw Object.assign(new Error(r.status === 400 ? `Google refused the question (${model}): ${msg}` : msg), { status: r.status });
    }
    const cand = (j.candidates || [])[0] || {}, parts = (cand.content || {}).parts || [];
    const text = parts.filter(p => !p.thought).map(p => p.text || '').join('').trim();
    const calls = parts.filter(p => p.functionCall).map(p => ({ name: p.functionCall.name, args: p.functionCall.args || {} }));
    if (!text && !calls.length) throw Object.assign(new Error(cand.finishReason === 'SAFETY' ? 'The AI wouldn’t answer that.' : 'The AI sent back an empty answer.'), { empty: true });
    const sources = (((cand.groundingMetadata || {}).groundingChunks) || []).map(c => c.web).filter(Boolean);
    return { text, calls, parts, sources };
  }
  /* ---------- Groq (OpenAI-style API) ---------- */
  const GROQ = 'https://api.groq.com/openai/v1/chat/completions';
  const lowerTypes = o => { if (Array.isArray(o)) return o.map(lowerTypes); if (!o || typeof o !== 'object') return o; const r = {}; for (const k in o) r[k] = k === 'type' && typeof o[k] === 'string' ? o[k].toLowerCase() : lowerTypes(o[k]); return r; };
  function toOpenAI(contents, opts) {
    const out = [], pend = []; let n = 0;
    if (opts.system) out.push({ role: 'system', content: opts.system });
    for (const c of contents) {
      const parts = c.parts || [], text = parts.filter(p => p.text).map(p => p.text).join('\n');
      if (c.role === 'model') {
        const tc = parts.filter(p => p.functionCall).map(p => { const id = p.functionCall.id || 'call_' + (++n); pend.push({ id, name: p.functionCall.name }); return { id, type: 'function', function: { name: p.functionCall.name, arguments: JSON.stringify(p.functionCall.args || {}) } }; });
        out.push(Object.assign({ role: 'assistant', content: text || null }, tc.length ? { tool_calls: tc } : {}));
      } else {
        const fr = parts.filter(p => p.functionResponse);
        for (const p of fr) { const i = pend.findIndex(x => x.name === p.functionResponse.name), m = i >= 0 ? pend.splice(i, 1)[0] : { id: 'call_' + (++n) }; out.push({ role: 'tool', tool_call_id: m.id, content: JSON.stringify(p.functionResponse.response || {}) }); }
        const imgs = parts.filter(p => p.inline_data || p.inlineData).map(p => { const d = p.inline_data || p.inlineData; return { type: 'image_url', image_url: { url: 'data:' + (d.mime_type || d.mimeType || 'image/jpeg') + ';base64,' + d.data } }; });
        if (imgs.length) out.push({ role: 'user', content: [{ type: 'text', text: text || 'What is this?' }].concat(imgs) });
        else if (text || !fr.length) out.push({ role: 'user', content: text });
      }
    }
    return out;
  }
  let visC = null;
  async function visModels(k) {
    if (visC && Date.now() - visC.at < 36e5) return visC.list; let list = [];
    try { const r = await fetch('https://api.groq.com/openai/v1/models', { headers: { Authorization: 'Bearer ' + k } });
      if (r.ok) list = ((await r.json()).data || []).filter(m => m.active !== false && /llama-4|scout|maverick|vision|[-/]vl\b|-vl-|vl-|gemma|qwen|pixtral|kimi|omni/i.test(m.id) && !/guard|whisper|tts|orpheus/i.test(m.id)).map(m => m.id)
        .sort((a, b) => (/scout/i.test(b) - /scout/i.test(a)) || (/llama-4/i.test(b) - /llama-4/i.test(a))); } catch (e) {}
    if (!list.length) throw new Error('Groq can’t read photos anymore, and Gemini (which does) is at its limit. Try the photo later, or describe it in words.');
    visC = { at: Date.now(), list }; return list;
  }
  async function groqCall(contents, opts) {
    const k = gkey(); if (!k) throw new Error('No Groq key');
    const hasImg = contents.some(c => (c.parts || []).some(p => p.inline_data || p.inlineData));
    const models = opts.search ? ['groq/compound'] : hasImg ? await visModels(k) : ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'llama-3.1-8b-instant'];
    let last = null;
    for (const model of models) {
      const body = { model, messages: toOpenAI(contents, opts), temperature: .6 };
      if (opts.json && !opts.search) body.response_format = { type: 'json_object' };
      if (opts.tools && opts.tools.length && !opts.search) { body.tools = opts.tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: lowerTypes(t.parameters) } })); body.tool_choice = 'auto'; }
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), opts.timeout || 45000); let r;
      const init = { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + k }, body: JSON.stringify(body) };
      try { if (opts.bg && swReady()) { clearTimeout(tm); swNotify = opts.notify || ''; r = await swFetch(GROQ, init, opts.timeout || 45000); } else r = await fetch(GROQ, Object.assign({ signal: ctl.signal }, init)); }
      catch (e) { last = Object.assign(new Error(e.name === 'AbortError' ? 'Groq took too long to answer.' : 'Couldn’t reach Groq.'), { net: true }); continue; }
      finally { clearTimeout(tm); }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { last = Object.assign(new Error('Groq: ' + ((j.error && j.error.message) || 'HTTP ' + r.status)), { status: r.status }); if (r.status === 401) break; continue; }
      const m = ((j.choices || [])[0] || {}).message || {}, text = String(m.content || '').trim();
      const calls = (m.tool_calls || []).map(t => { let a = {}; try { a = JSON.parse(t.function.arguments || '{}'); } catch {} return { name: t.function.name, args: a, id: t.id }; });
      if (!text && !calls.length) { last = new Error('Groq sent back an empty answer.'); continue; }
      const parts = (text ? [{ text }] : []).concat(calls.map(c => ({ functionCall: { name: c.name, args: c.args, id: c.id } })));
      K.aiLast = 'Groq'; return { text, calls: calls.map(c => ({ name: c.name, args: c.args })), parts, sources: [] };
    }
    throw last || new Error('Groq isn’t available right now.');
  }
  /* which AI first: chat goes to Groq first (saves Gemini for photos, voice and price search); those go to Gemini first */
  /* a dropped connection (metro, tunnel, switching wifi ↔ 4G) often comes back within seconds: try the whole thing once more */
  async function call(contents, opts) {
    try { return await call1(contents, opts); }
    catch (e) {
      if (!e.net) throw e;
      await new Promise(r => setTimeout(r, 2500));
      try { return await call1(contents, opts); }
      catch (e2) { if (!e2.net) throw e2;
        throw Object.assign(new Error((navigator.onLine === false ? 'You’re offline, so I can’t reach the AI.' : `I couldn’t get through to ${gkey() && key() ? 'Groq or Google' : gkey() ? 'Groq' : 'Google'} (tried twice). Your connection is probably dropping out (tunnel, metro, weak signal).`) + ' Tap “Try again” when you have signal.'), { net: true }); }
    }
  }
  async function call1(contents, opts) {
    const hasImg = contents.some(c => (c.parts || []).some(p => p.inline_data || p.inlineData));
    const groqFirst = gkey() && (!key() || (!hasImg && !opts.search && opts.provider !== 'gemini' && K.get('aiorder', 'groq') === 'groq'));
    if (opts.provider === 'groq') return groqCall(contents, opts);
    if (groqFirst) { try { return await groqCall(contents, opts); } catch (e) { if (!key()) throw e; } return geminiCall(contents, opts); }
    try { const r = await geminiCall(contents, opts); K.aiLast = 'Gemini'; return r; }
    catch (e) { if (!gkey() || opts.provider === 'gemini' || e.status === 400 && !/quota|limit/i.test(e.message)) throw e; return groqCall(contents, opts); }
  }
  /* one request with model fallback; contents in Gemini format */
  async function geminiCall(contents, opts) {
    if (!key()) throw Object.assign(new Error('No AI key yet. Add your free Gemini key in Settings → AI assistant.'), { nokey: true });
    let saved = ''; try { saved = localStorage.getItem('wl_aimodel') || ''; } catch {}
    let queue = saved && !AVOID.test(saved) && !deadList().includes(saved) ? [saved] : (await candidates()).slice(0, 4), loaded = !saved, lastErr = null;
    const tried = [];
    while (tried.length < 5) {
      const m = queue.shift();
      if (!m) { if (loaded) break; loaded = true; queue = (await candidates()).filter(n => !tried.includes(n)); continue; }
      tried.push(m);
      try { const res = await once(m, contents, opts); try { localStorage.setItem('wl_aimodel', m); } catch {} return res; }
      catch (e) {
        lastErr = e;
        if (e.slow && tried.filter(x => x).length >= 3) break;
        if (e.slow) { try { if (localStorage.getItem('wl_aimodel') === m) localStorage.removeItem('wl_aimodel'); } catch {} continue; }
        if (e.net || e.status === 401 || (e.status === 400 && /api key/i.test(e.message)) || (e.status === 403 && !/model/i.test(e.message))) break;
        if (e.status === 404 || RETIRED.test(e.message)) markDead(m);
        try { if (localStorage.getItem('wl_aimodel') === m) localStorage.removeItem('wl_aimodel'); } catch {}
      }
    }
    if (lastErr && lastErr.slow) throw Object.assign(new Error(`Gemini didn’t answer in time (tried ${K.plural(tried.length, 'model')}). Google’s AI is probably busy right now. Try again in a minute.`), { slow: true });
    throw lastErr || new Error('The AI isn’t available right now.');
  }
  const toContents = msgs => msgs.map(m => m.parts ? { role: m.role === 'assistant' || m.role === 'model' ? 'model' : 'user', parts: m.parts } : { role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content) }] });
  /* K.ai(messages or text, { system, json }) → answer text */
  const b64 = blob => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  /* K.ai(messages or text, { system, json, images: [Blob] }) → answer text. Images go with the last message. */
  K.ai = async (msgs, opts = {}) => {
    if (typeof msgs === 'string') msgs = [{ role: 'user', content: msgs }];
    const contents = toContents(msgs);
    for (const img of opts.images || []) contents[contents.length - 1].parts.push({ inline_data: { mime_type: /^image\/(png|jpeg|webp|heic|heif)$/.test(img.type) ? img.type : 'image/jpeg', data: await b64(img) } });
    const res = await call(contents, opts); K.aiSources = res.sources || []; return res.text;
  };
  /* 🩺 AI check: every step with timings and Google's own answers (never the key), for a screenshot */
  K.aiCheck = async log => {
    const k = key(), t = () => performance.now(), sec = a => ((t() - a) / 1000).toFixed(1) + ' s';
    const one = async (label, url, opts, ms) => {
      const ctl = new AbortController(), tm = setTimeout(() => ctl.abort(), ms), a = t();
      try { const r = await fetch(url, Object.assign({ signal: ctl.signal }, opts)); const j = await r.json().catch(() => ({}));
        log(`${r.ok ? '✅' : '❌'} ${label}: ${r.status} in ${sec(a)}${r.ok ? '' : ' · ' + String((j.error && (j.error.status + ' ' + j.error.message)) || '').slice(0, 160)}`); return { r, j };
      } catch (e) { log(`❌ ${label}: ${e.name === 'AbortError' ? 'no answer after ' + ms / 1000 + ' s' : 'connection failed (' + e.message + ')'} after ${sec(a)}`); return null; }
      finally { clearTimeout(tm); }
    };
    log(`Key: starts with ${k.slice(0, 4)}…, ${k.length} characters${/\s/.test(k) ? ', HAS SPACES' : ''} · online: ${navigator.onLine} · saved model: ${localStorage.getItem('wl_aimodel') || 'none'} · skipped: ${deadList().join(', ') || 'none'} · way: ${localStorage.getItem('wl_aiauth') || 'header'}`);
    if (!k) return log('No key saved.');
    const H = { headers: { 'x-goog-api-key': k } }, U = '?key=' + encodeURIComponent(k);
    let res = await one('Model list (key in header)', GEM + 'models?pageSize=200', H, 20000), way = 'header';
    if (!res || !res.r.ok) { const r2 = await one('Model list (key in address)', GEM + 'models?pageSize=200&key=' + encodeURIComponent(k), {}, 20000); if (r2 && r2.r.ok) { res = r2; way = 'url'; } }
    if (!res || !res.r.ok) return log('Stopped: Google refused or couldn’t be reached for the model list.');
    const names = (res.j.models || []).map(m => String(m.name).replace(/^models\//, '')), flash = names.filter(n => /flash/.test(n) && !AVOID.test(n));
    log(`Models for this key: ${names.length}, usable flash: ${flash.slice(0, 8).join(', ') || 'none'}`);
    const order = await candidates().catch(() => flash);
    const body = think => JSON.stringify(Object.assign({ contents: [{ role: 'user', parts: [{ text: 'Reply with exactly: OK' }] }] }, think ? { generationConfig: { thinkingConfig: { thinkingBudget: 0 } } } : {}));
    for (const m of order.slice(0, 3)) {
      const url = GEM + 'models/' + encodeURIComponent(m) + ':generateContent' + (way === 'url' ? U : ''), hd = Object.assign({ 'Content-Type': 'application/json' }, way === 'url' ? {} : { 'x-goog-api-key': k });
      const r = await one(`${m} (no thinking)`, url, { method: 'POST', headers: hd, body: body(true) }, 40000);
      if (r && r.r.ok) { log(`   answer: “${((((r.j.candidates || [])[0] || {}).content || {}).parts || []).map(p => p.text || '').join('').slice(0, 40)}”`); continue; }
      await one(`${m} (normal)`, url, { method: 'POST', headers: hd, body: body(false) }, 40000);
    }
    log('Done.');
  };
  /* K.aiTools(messages, { system, tools }) → { text, calls: [{name,args}], parts } (messages may hold raw "parts") */
  K.aiTools = async (msgs, opts = {}) => call(toContents(msgs), opts);
  /* very small markdown → HTML for AI answers (bold, lists, paragraphs) */
  K.md = t => K.esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|[^*])\*([^*\n]+)\*(?!\*)/g, '$1<i class="muted">$2</i>').replace(/^#{1,3} (.+)$/gm, '<b>$1</b>')
    .replace(/^(?:[-*] )(.+)$/gm, '<li>$1</li>').replace(/(<li>.*<\/li>\n?)+/g, m => `<ul>${m}</ul>`).replace(/\n{2,}/g, '<br><br>').replace(/\n/g, '<br>');
})();
