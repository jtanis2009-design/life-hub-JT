/* Uquna Deals search job. Runs in the page OR in the service worker (sw.js importScripts this),
   so a search keeps going after you leave the app. No dependencies on kit.js.
   job: { keys: { gemini, groq, tavily }, photo: { b64, mime } | null, q, cond: all|new|used|refurb, max }
   progress(text) is called with a short status line. Returns { item, query, details, advice, offers[], sources[] }. */
(function (root) {
  const GEM = 'https://generativelanguage.googleapis.com/v1beta/models/';
  const GEM_MODELS = ['gemini-2.5-flash', 'gemini-flash-latest', 'gemini-2.5-flash-lite'];
  const GROQ = 'https://api.groq.com/openai/v1/chat/completions';
  const USED = ['marktplaats.nl', 'vinted.nl', 'ebay.nl', '2dehands.be', 'vinted.be'];
  const REFURB = ['backmarket.nl', 'coolblue.nl', 'swappie.com', 'refurbished.nl', 'forza-refurbished.nl'];

  const parseJson = t => { const m = String(t || '').replace(/```(json)?/g, '').match(/\{[\s\S]*\}/); if (!m) throw new Error('The AI didn’t give a usable answer. Try again.'); return JSON.parse(m[0]); };
  async function fetchT(url, init, ms) { const c = new AbortController(), t = setTimeout(() => c.abort(), ms || 45000); try { return await fetch(url, Object.assign({ signal: c.signal }, init)); } finally { clearTimeout(t); } }

  async function gemini(key, prompt, img, opts) {
    const parts = [{ text: prompt }]; if (img) parts.push({ inline_data: { mime_type: img.mime || 'image/jpeg', data: img.b64 } });
    const body = { contents: [{ role: 'user', parts }], generationConfig: Object.assign({ thinkingConfig: { thinkingBudget: 0 } }, opts.json && !opts.search ? { responseMimeType: 'application/json' } : {}) };
    if (opts.search) body.tools = [{ google_search: {} }];
    let last = null;
    for (const m of GEM_MODELS) {
      let r = await fetchT(GEM + m + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body) }, 60000).catch(e => ({ ok: false, status: 0, json: async () => ({ error: { message: e.message } }) }));
      if (r.status === 401 || r.status === 403) r = await fetchT(GEM + m + ':generateContent?key=' + encodeURIComponent(key), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }, 60000).catch(() => r);
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { last = Object.assign(new Error('Gemini: ' + ((j.error && j.error.message) || r.status)), { status: r.status }); if (r.status === 400 && /thinking/i.test(last.message)) { delete body.generationConfig.thinkingConfig; } continue; }
      const cand = (j.candidates || [])[0] || {}, text = ((cand.content || {}).parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
      if (!text) { last = new Error('Gemini sent back an empty answer.'); continue; }
      return { text, sources: (((cand.groundingMetadata || {}).groundingChunks) || []).map(c => c.web).filter(Boolean) };
    }
    throw last || new Error('Gemini isn’t available.');
  }
  /* Groq retires vision models now and then: ask which ones this key can use */
  const VIS = /llama-4|scout|maverick|vision|[-/]vl\b|-vl-|vl-|gemma|qwen|pixtral|kimi|omni/i;
  let visCache = null;
  async function visionModels(key) {
    if (visCache && Date.now() - visCache.at < 36e5) return visCache.list;
    let list = [];
    try { const r = await fetchT('https://api.groq.com/openai/v1/models', { headers: { Authorization: 'Bearer ' + key } }, 15000);
      if (r.ok) list = ((await r.json()).data || []).filter(m => m.active !== false && VIS.test(m.id) && !/guard|whisper|tts|orpheus/i.test(m.id)).map(m => m.id)
        .sort((a, b) => (/vl|vision|scout|omni/i.test(b) - /vl|vision|scout|omni/i.test(a))).slice(0, 4); } catch (e) {}
    if (!list.length) throw Object.assign(new Error('Groq has no model that can read photos right now.'), { novision: true });
    visCache = { at: Date.now(), list }; return list;
  }
  async function groq(key, prompt, img, opts) {
    const models = img ? await visionModels(key) : ['llama-3.3-70b-versatile', 'openai/gpt-oss-120b', 'llama-3.1-8b-instant'];
    const content = img ? [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:' + (img.mime || 'image/jpeg') + ';base64,' + img.b64 } }] : prompt;
    let last = null;
    for (const model of models) for (const json of opts.json ? [true, false] : [false]) {
      const body = { model, messages: [{ role: 'user', content }], temperature: .2 }; if (json) body.response_format = { type: 'json_object' };
      const r = await fetchT(GROQ, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(body) }, 60000).catch(e => null);
      if (!r) { last = new Error('Couldn’t reach Groq.'); break; }
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { const e = Object.assign(new Error('Groq: ' + ((j.error && j.error.message) || r.status)), { status: r.status });
        if (!last || !/does not exist|decommission/i.test(e.message)) last = e;   /* keep the most useful error */
        if (img && /image|vision|multimodal|content type|does not exist|decommission/i.test(e.message) && visCache) visCache.list = visCache.list.filter(m => m !== model);
        if (r.status === 401) return Promise.reject(e); if (r.status === 400 && json && !/does not exist|decommission/i.test(e.message)) continue; break; }
      const text = String((((j.choices || [])[0] || {}).message || {}).content || '').trim();
      if (text) return { text, sources: [] };
    }
    throw last || new Error('Groq isn’t available.');
  }
  /* photos: Gemini first (best eyes), else Groq. Text: Groq first (saves Gemini), else Gemini. */
  async function llm(keys, prompt, img, opts) {
    opts = opts || {};
    const order = opts.search ? ['gemini'] : img ? ['gemini', 'groq'] : ['groq', 'gemini'];
    let last = null;
    for (const p of order) { if (!keys[p] || keys['_out_' + p]) continue; try { return await (p === 'gemini' ? gemini : groq)(keys[p], prompt, img, opts); } catch (e) { last = e; if (e.status === 429 || /quota|exhaust/i.test(e.message)) keys['_out_' + p] = true; } }
    throw last || new Error('No AI key. Add one in Settings → AI assistant.');
  }
  async function tavily(key, body) {
    const r = await fetchT('https://api.tavily.com/search', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key }, body: JSON.stringify(Object.assign({ api_key: key, search_depth: 'basic', include_answer: false, max_results: 8 }, body)) }, 30000);
    if (r.status === 401 || r.status === 403) throw Object.assign(new Error('Tavily refused the key. Check it in Settings → AI assistant.'), { auth: true });
    if (!r.ok) throw new Error('Tavily ' + r.status);
    return ((await r.json()).results || []);
  }

  async function run(job, progress) {
    progress = progress || function () {};
    const keys = job.keys || {}, img = job.photo || null, max = +job.max || 0, cond = job.cond || 'all';
    const want = { all: 'brand new, second-hand and refurbished', new: 'brand new only', used: 'second-hand only', refurb: 'refurbished only' }[cond];
    let id = { item: job.q, query: job.q, queries: [job.q], details: '' };
    if (img) {
      progress('Looking closely at your photo');
      let seen;
      try { seen = (await llm(keys, `Identify the exact item in this photo so it can be found in shops and on second-hand sites.${job.q ? ' The user adds: "' + job.q + '".' : ''}
Look carefully at: brand logos, any text or labels, model names, colours, patterns/prints, material, cut/shape, and what kind of item it is.
Answer JSON only: {"item": "the most exact name: brand + model/line if you can see or are sure of it, else a precise description", "brand": "brand or empty", "details": "key visual details that a matching listing must have (colours, print, logo, cut)", "query": "2-5 words people type on Marktplaats/Vinted to find exactly this", "queries": ["2-3 different search phrases, most specific first (brand+model), then descriptive"], "sure": true}`, img, { json: true })).text; }
      catch (e) {
        const lim = /quota|429|exhaust|limit/i.test(String(e.message)) || keys._out_gemini;
        if (job.q) { progress('Couldn’t read the photo, searching your words'); seen = null; }
        else throw new Error((lim ? 'Gemini’s free photo limit is used up for today' : 'No AI could read the photo right now') + ', and Groq has no photo model anymore. Type a few words about the item (e.g. “black hoodie gold print”) and search again, or try the photo tomorrow.');
      }
      if (seen) id = parseJson(seen);
      if (!id.item) throw new Error('I couldn’t tell what this is. Add a few words about it.');
      id.queries = (id.queries || []).filter(Boolean).slice(0, 3); if (!id.queries.length) id.queries = [id.item];
    }
    const out = { item: id.item, query: id.query || id.item, details: id.details || '', advice: '', offers: [], sources: [] };
    let hits = [];
    if (keys.tavily) {
      progress('Searching shops for ' + out.item);
      const qs = [];
      if (cond === 'all' || cond === 'new') qs.push({ query: id.queries[0] + ' prijs kopen' });
      if (cond === 'all' || cond === 'used') { qs.push({ query: (id.query || id.queries[0]) + ' tweedehands', include_domains: USED }); if (id.queries[1]) qs.push({ query: id.queries[1], include_domains: USED }); }
      if (cond === 'refurb') qs.push({ query: id.queries[0] + ' refurbished', include_domains: REFURB });
      const res = await Promise.allSettled(qs.map(b => tavily(keys.tavily, b)));
      const authErr = res.find(r => r.status === 'rejected' && r.reason && r.reason.auth); if (authErr && res.every(r => r.status === 'rejected')) throw authErr.reason;
      const seen = new Set(); hits = res.flatMap(r => r.status === 'fulfilled' ? r.value : []).filter(h => h.url && !seen.has(h.url) && seen.add(h.url)).slice(0, 20);
    }
    const ask = `Reply ONLY with JSON: {"item": "exact product name", "advice": "1-3 short sentences: what is a good price, and new vs second-hand tips", "offers": [{"store": "", "price": 0, "condition": "new | second-hand | refurbished", "url": "", "note": "short: size, state, why it matches", "match": "exact | similar"}]}`;
    const match = `The item: "${out.item}".${out.details ? ' It must match these details: ' + out.details + '.' : ''}${img ? ' The photo of the item is attached: compare every result with it and DROP results that are clearly a different item (other colour, print, brand or type). Mark close but not identical ones as "similar".' : ''}`;
    if (hits.length) {
      progress('Checking ' + hits.length + ' results against your photo');
      const txt = hits.map((h, i) => `[${i + 1}] ${h.title}\nURL: ${h.url}\n${String(h.content || '').slice(0, 600)}`).join('\n\n');
      try {
        const r = parseJson((await llm(keys, `${match}\nUser is in the Netherlands and wants ${want}${max ? ', budget max €' + max : ''}.
Below are web search results. Pick up to 10 real offers that match. Use ONLY prices written in these results, with that result's URL. Never invent prices or links; skip results without a price.
${ask}\n\n${txt}`, img, { json: true })).text);
        out.item = r.item || out.item; out.advice = r.advice || ''; out.offers = Array.isArray(r.offers) ? r.offers : [];
        out.sources = hits.map(h => ({ uri: h.url, title: h.title }));
      } catch (e) { if (!keys.gemini) throw e; }
    }
    if (!out.offers.length && keys.gemini) {
      progress('Searching the web with Gemini');
      try {
        const g = await llm(keys, `${match}\nSearch the web for the best current prices in the Netherlands (or shops that ship to NL). Look for ${want}.${max ? ' Budget: max €' + max + '.' : ''}
Give up to 10 real offers you found, cheapest first. Only use prices you actually found; never make up prices or links.\n${ask}`, null, { search: true });
        const r = parseJson(g.text); out.item = r.item || out.item; out.advice = r.advice || out.advice; out.offers = Array.isArray(r.offers) ? r.offers : []; out.sources = (g.sources || []).map(s => ({ uri: s.uri, title: s.title }));
      } catch (e) { out.noprice = true; out.why = /quota|429|limit|exhaust/i.test(e.message) ? 'limit' : e.message; }
    }
    if (!out.offers.length && !hits.length) out.noprice = true;
    return out;
  }
  root.DealJob = { run, visionModels };
})(typeof self !== 'undefined' ? self : this);
