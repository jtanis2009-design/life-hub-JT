/* ❤️ Live heart rate over Bluetooth (the standard "Heart Rate" service that watches and chest straps send).
   Garmin: on the watch, turn on "Broadcast Heart Rate" (hold the menu button → sensors / heart rate), then tap Connect.
   Works in Chrome (Android, Windows, Mac). Not in the Uquna Android app: its built-in browser has no Bluetooth.
   Standalone (no kit.js) so Workout can load it too.
   KHR.ok()  → can this browser do it        KHR.on(fn) → fn(bpm) on every beat update (and fn(0) on disconnect)
   KHR.bpm   → last bpm (0 = not connected)  KHR.connect() / KHR.disconnect()
   KHR.target(rhr, age) → "recovered enough for the next set" heart rate */
(function () {
  var KHR = window.KHR = { bpm: 0, name: '', at: 0, state: 'off' };
  var subs = [], dev = null, ch = null;
  KHR.ok = function () { return !!(navigator.bluetooth && navigator.bluetooth.requestDevice) && !window.LifeHubNative; };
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
  KHR.connect = function () {
    if (!KHR.ok()) return Promise.reject(new Error(window.LifeHubNative ? 'Live heart rate needs Chrome: the Uquna app has no Bluetooth for web pages. Open Uquna in Chrome.' : 'This browser has no Bluetooth. Use Chrome.'));
    KHR.state = 'connecting'; emit();
    return navigator.bluetooth.requestDevice({ filters: [{ services: ['heart_rate'] }] }).then(function (d) {
      dev = d; KHR.name = d.name || 'Heart rate'; d.addEventListener('gattserverdisconnected', lost); return attach(d);
    }).catch(function (e) { KHR.state = 'off'; emit(); throw e; });
  };
  KHR.disconnect = function () { KHR.state = 'off'; try { if (dev && dev.gatt.connected) dev.gatt.disconnect(); } catch (e) {} dev = null; KHR.bpm = 0; emit(); };
  /* recovered: back down to resting + 40% of the way to max (about 110-120 for most teens) */
  KHR.target = function (rhr, age) { rhr = rhr || 60; var mx = 220 - (age || 17); return Math.round(rhr + 0.4 * (mx - rhr)); };
})();
