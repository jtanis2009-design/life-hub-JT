/* ❤️ Live heart rate over Bluetooth (the standard "Heart Rate" service that watches and chest straps send).
   Garmin: on the watch, turn on "Broadcast Heart Rate" (hold the menu button → sensors / heart rate), then tap Connect.
   Works in Chrome (Android, Windows, Mac), and in the Uquna Android app from app 13 on (native Bluetooth, see HrBle.java).
   Standalone (no kit.js) so Workout can load it too.
   KHR.ok()  → can this browser do it        KHR.on(fn) → fn(bpm) on every beat update (and fn(0) on disconnect)
   KHR.bpm   → last bpm (0 = not connected)  KHR.connect() / KHR.disconnect()
   KHR.target(rhr, age) → "recovered enough for the next set" heart rate */
(function () {
  var KHR = window.KHR = { bpm: 0, name: '', at: 0, state: 'off' };
  var subs = [], dev = null, ch = null;
  var N = window.LifeHubNative, native = !!(N && N.hrStart && N.hrOk && N.hrOk());
  KHR.native = native;
  KHR.ok = function () { return native || (!!(navigator.bluetooth && navigator.bluetooth.requestDevice) && !N); };
  KHR.on = function (fn) { subs.push(fn); return function () { subs = subs.filter(function (x) { return x !== fn; }); }; };
  function emit() { subs.forEach(function (fn) { try { fn(KHR.bpm); } catch (e) {} }); }
  function onValue(ev) {
    var v = ev.target.value, flags = v.getUint8(0), bpm = flags & 1 ? v.getUint16(1, true) : v.getUint8(1);
    if (bpm > 25 && bpm < 250) { KHR.bpm = bpm; KHR.at = Date.now(); emit(); }
  }
  function attach(d) {
    return d.gatt.connect().then(function (srv) { return srv.getPrimaryService('heart_rate'); })
      .then(function (s) { return s.getCharacteristic('heart_rate_measurement'); })
      .then(function (c) { ch = c; c.addEventListener('characteristicvaluechanged', onValue); return c.startNotifications(); })
      .then(function () { KHR.state = 'on'; try { localStorage.setItem('hub.hrlive', '1'); } catch (e) {} emit(); });
  }
  function lost() {
    KHR.bpm = 0; emit();
    if (KHR.state !== 'on' || !dev) return;
    KHR.state = 'retry';
    var n = 0, again = function () { if (!dev || KHR.state !== 'retry') return; attach(dev).catch(function () { if (++n < 5) setTimeout(again, 3000); else { KHR.state = 'off'; emit(); } }); };
    setTimeout(again, 1500);
  }
  /* the app: native Bluetooth, polled once a second */
  var poll = null;
  function nativeConnect() {
    return new Promise(function (ok, no) {
      var settled = false, t0 = Date.now();
      KHR.state = 'connecting'; emit(); N.hrStart();
      clearInterval(poll);
      poll = setInterval(function () {
        var j; try { j = JSON.parse(N.hrState()); } catch (e) { return; }
        var was = KHR.bpm; KHR.bpm = j.bpm || 0; KHR.name = j.name || 'Heart rate';
        if (KHR.bpm) KHR.at = Date.now();
        var st = j.state === 'on' ? 'on' : j.state === 'retry' ? 'retry' : j.state === 'off' ? 'off' : 'connecting';
        var fail = { noperm: 'Uquna needs the "Nearby devices" permission to find your watch.', none: 'No heart rate found. On your watch, turn on "Broadcast heart rate" and try again.', btoff: 'Turn on Bluetooth, then tap ❤️ again.' }[j.state];
        if (!fail && j.state === 'perm' && Date.now() - t0 > 60000) fail = 'No permission given.';
        if (!fail && j.state === 'scan' && Date.now() - t0 > 25000) fail = 'No heart rate found.';
        if (fail) { clearInterval(poll); poll = null; N.hrStop(); KHR.state = 'off'; KHR.bpm = 0; emit(); if (!settled) { settled = true; no(new Error(fail)); } return; }
        if (st !== KHR.state || was !== KHR.bpm) { KHR.state = st; emit(); }
        if (st === 'on' && KHR.bpm && !settled) { settled = true; try { localStorage.setItem('hub.hrlive', '1'); } catch (e) {} ok(); }
        if (st === 'off') { clearInterval(poll); poll = null; }
      }, 1000);
    });
  }
  KHR.connect = function () {
    if (native) return nativeConnect();
    if (!KHR.ok()) return Promise.reject(new Error(window.LifeHubNative ? 'Live heart rate needs the newest Uquna app. Update it from Settings → What\'s new.' : 'This browser has no Bluetooth. Use Chrome.'));
    KHR.state = 'connecting'; emit();
    return navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }] }).then(function (d) {
      dev = d; KHR.name = d.name || 'Heart rate'; d.addEventListener('gattserverdisconnected', lost); return attach(d);
    }).catch(function (e) { KHR.state = 'off'; emit(); throw e; });
  };
  KHR.disconnect = function () { if (native) { clearInterval(poll); poll = null; N.hrStop(); } KHR.state = 'off'; try { if (dev && dev.gatt.connected) dev.gatt.disconnect(); } catch (e) {} dev = null; KHR.bpm = 0; emit(); };
  /* recovered: back down to resting + 40% of the way to max (about 110-120 for most teens) */
  KHR.target = function (rhr, age) { rhr = rhr || 60; var mx = 220 - (age || 17); return Math.round(rhr + 0.4 * (mx - rhr)); };
})();
