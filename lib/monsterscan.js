/* 📷 Scan a Monster: point the camera at the barcode → +1 for that flavour (and its caffeine).
   Barcode reading: the phone's own BarcodeDetector, else ZXing (lib/vendor/zxing.min.js, loaded only then).
   Live camera when the page may use it; otherwise a photo of the barcode.
   Which barcode is which can: learned per phone in hub.monstereans { ean: canId }. A new barcode is looked up on
   Open Food Facts (free, no key) to suggest the flavour; you confirm once, then it's known.
   Needs kit.js (K) and monster.js (Monster). */
(function () {
  const K = window.K, ROOT = (K && K.root) || '../';
  const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];
  const eans = () => K.get('monstereans', {}) || {};
  const saveEan = (code, can) => { const m = eans(); m[code] = can; K.put('monstereans', m); };

  /* ---------- reading barcodes ---------- */
  let detector = null, zx = null;
  async function native() {
    if (detector !== null) return detector;
    try { if ('BarcodeDetector' in window) { const ok = await BarcodeDetector.getSupportedFormats(); if (FORMATS.some(f => ok.includes(f))) return (detector = new BarcodeDetector({ formats: FORMATS.filter(f => ok.includes(f)) })); } } catch (e) {}
    return (detector = false);
  }
  function loadZx() {
    if (window.ZXing) return Promise.resolve(window.ZXing);
    return new Promise((res, rej) => { const s = document.createElement('script'); s.src = ROOT + 'lib/vendor/zxing.min.js'; s.onload = () => res(window.ZXing); s.onerror = () => rej(new Error('reader')); document.head.appendChild(s); });
  }
  async function zxReader() {
    if (zx) return zx; const Z = await loadZx(), hints = new Map();
    hints.set(Z.DecodeHintType.POSSIBLE_FORMATS, [Z.BarcodeFormat.EAN_13, Z.BarcodeFormat.EAN_8, Z.BarcodeFormat.UPC_A, Z.BarcodeFormat.UPC_E]); hints.set(Z.DecodeHintType.TRY_HARDER, true);
    zx = new Z.MultiFormatReader(); zx.setHints(hints); return zx;
  }
  /* read one frame (video, image or canvas) → barcode text or '' */
  async function read(src, w, h) {
    const d = await native();
    if (d) { try { const r = await d.detect(src); if (r && r[0]) return r[0].rawValue; } catch (e) {} if (!(src instanceof HTMLImageElement)) return ''; }
    try {
      const Z = window.ZXing || await loadZx(), rd = await zxReader(), c = document.createElement('canvas'), s = Math.min(1, 1280 / Math.max(w, h));
      c.width = Math.round(w * s); c.height = Math.round(h * s); c.getContext('2d').drawImage(src, 0, 0, c.width, c.height);
      const lum = new Z.HTMLCanvasElementLuminanceSource(c), bmp = new Z.BinaryBitmap(new Z.HybridBinarizer(lum));
      try { return rd.decode(bmp).getText(); } catch (e) { return ''; }
    } catch (e) { return ''; }
  }

  /* ---------- which can is this barcode? ---------- */
  const norm = s => String(s || '').toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9á]+/g, ' ').trim();
  const STOP = new Set(['monster', 'energy', 'drink', 'can', 'ml', '500', '355', '473', 'the', 'blik']);
  /* best can for a product name from Open Food Facts */
  function guess(name) {
    const words = new Set(norm(name).split(' ').filter(w => w && !STOP.has(w))); if (!words.size) return null;
    let best = null;
    for (const c of Monster.all()) {
      const cw = norm(c.name).split(' ').filter(w => w && !STOP.has(w)); if (!cw.length) continue;
      const hit = cw.filter(w => words.has(w)).length, score = hit / cw.length - (words.size - hit) * 0.04;
      if (hit && (!best || score > best.score)) best = { c, score };
    }
    return best && best.score >= 0.5 ? best.c : null;
  }
  async function lookup(code) {
    try {
      const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(code)}.json?fields=product_name,product_name_nl,product_name_en,brands`);
      if (!r.ok) return null; const j = await r.json(); if (j.status !== 1 || !j.product) return null;
      const p = j.product, name = p.product_name_en || p.product_name || p.product_name_nl || '';
      return { name, brands: p.brands || '', monster: /monster/i.test(name + ' ' + (p.brands || '')) };
    } catch (e) { return null; }
  }

  /* ---------- screen ---------- */
  let ov = null, stream = null, loop = 0, done = null;
  function close() { cancelAnimationFrame(loop); clearTimeout(loop); if (stream) stream.getTracks().forEach(t => t.stop()); stream = null; if (ov) ov.remove(); ov = null; }
  function overlay(inner) {
    if (!ov) { ov = document.createElement('div'); ov.id = 'mscan'; ov.style.cssText = 'position:fixed;inset:0;z-index:95;background:rgba(5,3,4,.96);display:flex;flex-direction:column;align-items:center;justify-content:center;padding:18px;color:#fff;text-align:center'; document.body.appendChild(ov);
      ov.addEventListener('click', e => { const b = e.target.closest('[data-ms]'); if (b) act(b.dataset.ms, b); }); }
    ov.innerHTML = inner;
  }
  const btn = (k, t, cls) => `<button type="button" class="btn ${cls || ''}" data-ms="${k}" style="margin:6px">${t}</button>`;
  async function open(cb) {
    done = cb || null;
    overlay(`<div style="position:relative;width:min(92vw,420px);aspect-ratio:3/4;border-radius:18px;overflow:hidden;background:#000">
        <video id="msv" playsinline muted style="width:100%;height:100%;object-fit:cover"></video>
        <div style="position:absolute;left:10%;right:10%;top:42%;height:16%;border:3px solid #95d600;border-radius:12px;box-shadow:0 0 0 999px rgba(0,0,0,.35)"></div></div>
      <p id="msmsg" style="margin:14px 0 6px;font-weight:700">Point at the barcode on the can</p>
      <div>${btn('photo', '📷 Take a photo instead')}${btn('close', 'Close')}</div>`);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } }, audio: false });
      const v = ov.querySelector('#msv'); v.srcObject = stream; await v.play();
      const tick = async () => {
        if (!ov || !stream) return;
        const code = v.videoWidth ? await read(v, v.videoWidth, v.videoHeight) : '';
        if (code) { try { navigator.vibrate && navigator.vibrate(60); } catch (e) {} close(); return found(code); }
        loop = setTimeout(tick, 250);
      };
      tick();
    } catch (e) {   /* no camera for the page (or no permission): use a photo */
      ov.querySelector('#msmsg').innerHTML = 'Take a photo of the barcode.<br><small style="opacity:.7">Hold the can close, barcode flat and sharp.</small>';
      ov.querySelector('video').parentElement.style.display = 'none';
    }
  }
  function photo() {
    const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.capture = 'environment';
    inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return; overlay(`<p style="font-weight:700">Reading the barcode…</p>`);
      const img = new Image(); img.src = URL.createObjectURL(f); await img.decode().catch(() => {});
      const code = await read(img, img.naturalWidth, img.naturalHeight); URL.revokeObjectURL(img.src);
      if (code) return found(code);
      overlay(`<p style="font-weight:700">Couldn’t read a barcode in that photo.</p><p style="opacity:.75;margin-top:0">Closer, sharper, barcode straight.</p><div>${btn('photo', '📷 Try again')}${btn('pick', 'Choose the flavour')}${btn('close', 'Close')}</div>`);
    };
    inp.click();
  }
  let pending = null;
  async function found(code) {
    const can = eans()[code] && Monster.byId(eans()[code]);
    if (can) return log(can.id, code);
    pending = { code };
    overlay(`<p style="font-weight:700">New barcode · ${K.esc(code)}</p><p style="opacity:.75">Looking it up…</p>`);
    const info = await lookup(code); pending.info = info;
    const sug = info && info.monster ? guess(info.name) : null; pending.sug = sug;
    if (info && !info.monster) return overlay(`<p style="font-weight:700">That’s not a Monster</p><p style="opacity:.8">${K.esc(info.name || 'Unknown product')}${info.brands ? ' · ' + K.esc(info.brands) : ''}</p><div>${btn('pick', 'It is a Monster: choose')}${btn('again', '📷 Scan again')}${btn('close', 'Close')}</div>`);
    pickScreen(sug, info);
  }
  function pickScreen(sug, info) {
    const favs = Monster.favourites(6).filter(c => !sug || c.id !== sug.id);
    overlay(`<div style="width:min(92vw,420px)"><p style="font-weight:800;font-size:18px;margin:0 0 4px">Which Monster is this?</p>
      <p style="opacity:.75;margin:0 0 12px">${info && info.name ? 'Found: ' + K.esc(info.name) + '. ' : ''}You only do this once per barcode.</p>
      ${sug ? `<button type="button" class="btn primary block" data-ms="can" data-id="${K.esc(sug.id)}" style="margin:0 0 10px">✓ ${K.esc(sug.name)}</button>` : ''}
      <input id="msq" type="search" placeholder="Search a flavour…" style="width:100%;margin-bottom:8px">
      <div id="msl" style="max-height:44vh;overflow:auto;text-align:left">${list(favs.concat(Monster.all().filter(c => !favs.includes(c) && (!sug || c.id !== sug.id))))}</div>
      <div style="margin-top:8px">${btn('close', 'Cancel')}</div></div>`);
    ov.querySelector('#msq').addEventListener('input', e => { const q = e.target.value.toLowerCase(); ov.querySelector('#msl').innerHTML = list(Monster.all().filter(c => (c.name + ' ' + c.line).toLowerCase().includes(q))); });
  }
  const list = cs => cs.slice(0, 80).map(c => `<button type="button" data-ms="can" data-id="${K.esc(c.id)}" style="display:flex;align-items:center;gap:10px;width:100%;padding:9px 6px;background:none;border:0;border-bottom:1px solid rgba(255,255,255,.08);color:inherit;font:inherit;text-align:left"><i style="width:12px;height:22px;border-radius:3px;background:${K.esc(c.color)}"></i>${K.esc(c.name)}<small style="margin-left:auto;opacity:.6">${K.esc(c.line)}</small></button>`).join('');
  function log(id, code) {
    if (code) saveEan(code, id);
    const c = Monster.byId(id), first = !(Monster.counts()[id]), e = Monster.drink(id);
    close();
    K.toast((first ? `New flavour: ${c.name} 🎉` : `+1 ${c.name} (${Monster.counts()[id]}×)`) + (e.caf ? ` · +${Monster.MG} mg caffeine` : ''), () => { Monster.undrink(e.id); done && done(); });
    done && done(e);
  }
  function act(k, b) {
    if (k === 'close') close();
    else if (k === 'photo') { if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; } photo(); }
    else if (k === 'again') { close(); open(done); }
    else if (k === 'pick') pickScreen(pending && pending.sug, pending && pending.info);
    else if (k === 'can') log(b.dataset.id, pending && pending.code);
  }
  window.MonsterScan = { open, close, guess, read, _found: found };
})();
