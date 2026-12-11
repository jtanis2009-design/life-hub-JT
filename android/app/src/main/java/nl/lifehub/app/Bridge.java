package nl.lifehub.app;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import java.io.File;
import java.io.FileOutputStream;

/** window.LifeHubNative in the Uquna pages */
final class Bridge {
    private final Activity a;
    Bridge(Activity a) { this.a = a; }

    @JavascriptInterface public int version() { return 17; }

    /** ✨ update notes: the newest one the app has notified about, and what you've seen in Uquna (+ whether you want them) */
    @JavascriptInterface public int updSeen() { return Store.prefs(a).getInt("updseen", 0); }
    @JavascriptInterface public void setUpdSeen(int v, boolean on) { android.content.SharedPreferences p = Store.prefs(a); p.edit().putInt("updseen", Math.max(v, p.getInt("updseen", 0))).putBoolean("updon", on).apply(); }

    /** 🎧 offline music: import files into the app, list them, play/pause/next/seek, delete */
    @JavascriptInterface public void musicImport() { a.runOnUiThread(() -> ((MainActivity) a).pickMusic()); }
    @JavascriptInterface public String musicList() { return Player.list(a); }
    @JavascriptInterface public String musicState() { return Player.state(a); }
    @JavascriptInterface public void musicCmd(String cmd, String arg) { Player.cmd(a, cmd, arg); }
    @JavascriptInterface public boolean musicDelete(String name) {
        String n = safe(name); Player.forget(n); boolean ok = new File(Player.dir(a), n).delete();
        if (n.equals(Player.cur)) Player.cmd(a, Player.names(a).isEmpty() ? "stop" : "next", ""); return ok;
    }

    /** 🎵 what's playing on the phone (needs Notification access) and play/pause/next/previous */
    @JavascriptInterface public String nowPlaying() { return NowPlaying.json(a); }
    @JavascriptInterface public String mediaControl(String action) { return NowPlaying.control(a, action); }
    @JavascriptInterface public void openMediaAccess() {
        try { a.startActivity(new Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) {}
    }

    /* ❤️ live heart rate over Bluetooth (HrBle) */
    @JavascriptInterface public boolean hrOk() { return HrBle.available(a); }
    @JavascriptInterface public void hrStart() { a.runOnUiThread(() -> HrBle.start(a)); }
    @JavascriptInterface public void hrStop() { a.runOnUiThread(HrBle::stop); }
    @JavascriptInterface public void hrForget() { HrBle.forget(a); }
    @JavascriptInterface public String hrState() { return HrBle.json(); }

    /** 🥤 the "+1 Monster" home-screen widget: what it shows, and the taps made while Uquna was closed */
    @JavascriptInterface public void setMonster(String json) { Store.prefs(a).edit().putString("monster", json).apply(); MonsterWidget.draw(a); }
    @JavascriptInterface public String monsterQueue() { return Store.prefs(a).getString("monsterq", "[]"); }
    @JavascriptInterface public void monsterClear() { Store.prefs(a).edit().putString("monsterq", "[]").apply(); MonsterWidget.draw(a); }

    /** 🚌 bus detection in the background: windows [{s,e}] (ms), where school and home are, on/off */
    @JavascriptInterface public void setRideWindows(String json, String dest, boolean on) {
        Store.prefs(a).edit().putString("ridedest", dest == null ? "{}" : dest).putBoolean("rideon", on).apply();
        if (on) RideService.setWindows(a, json); else { RideService.cancel(a); a.stopService(new Intent(a, RideService.class)); }
    }
    @JavascriptInterface public String rideState() { return RideService.state(a); }
    @JavascriptInterface public void rideClear() { Store.prefs(a).edit().putString("rides", "[]").apply(); }
    @JavascriptInterface public boolean rideBgOk() { return RideService.allowed(a); }
    /** ask for location "Allow all the time" (first "while using", then Android's settings page for "all the time") */
    @JavascriptInterface public void rideAsk() {
        a.runOnUiThread(() -> {
            if (a.checkSelfPermission(android.Manifest.permission.ACCESS_FINE_LOCATION) != android.content.pm.PackageManager.PERMISSION_GRANTED)
                a.requestPermissions(new String[]{android.Manifest.permission.ACCESS_FINE_LOCATION, android.Manifest.permission.ACCESS_COARSE_LOCATION}, 4);
            else if (Build.VERSION.SDK_INT >= 29) {
                try { a.requestPermissions(new String[]{android.Manifest.permission.ACCESS_BACKGROUND_LOCATION}, 5); }
                catch (Exception e) { try { a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName()))); } catch (Exception ignored) {} }
            }
        });
    }
    /** start looking right now (test button) for 30 minutes */
    @JavascriptInterface public boolean rideNow() {
        if (!RideService.allowed(a)) return false;
        try { a.startForegroundService(new Intent(a, RideService.class).putExtra("until", System.currentTimeMillis() + 30 * 60000L)); return true; } catch (Exception e) { return false; }
    }

    /** ⌚ Health Connect (Garmin Connect writes the watch data there) */
    @JavascriptInterface public boolean hcAvailable() { return Health.available(a); }
    @JavascriptInterface public boolean hcGranted() { return Health.granted(a); }
    @JavascriptInterface public String hcPerms() { return Health.grantedList(a); }
    @JavascriptInterface public void hcRequest() { a.runOnUiThread(() -> Health.request(a)); }
    @JavascriptInterface public void hcSync(int days) { Health.sync(a, days); }
    @JavascriptInterface public String hcResult() { return Health.busy ? "" : Health.result; }
    @JavascriptInterface public void hcOpenSettings() { try { a.startActivity(new Intent("android.health.connect.action.MANAGE_HEALTH_PERMISSIONS").putExtra(Intent.EXTRA_PACKAGE_NAME, a.getPackageName())); } catch (Exception e) { try { a.startActivity(new Intent("android.health.connect.action.HEALTH_HOME_SETTINGS")); } catch (Exception ignored) {} } }

    /** downloads from the pages (backups, CSV, calendar files): the WebView can't save blob: links itself */
    @JavascriptInterface public String saveFile(String name, String mime, String base64) {
        try {
            byte[] data = Base64.decode(base64, Base64.DEFAULT); String n = safe(name);
            if (Build.VERSION.SDK_INT >= 29) {
                android.content.ContentValues v = new android.content.ContentValues();
                v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, n);
                v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, mime == null || mime.isEmpty() ? "application/octet-stream" : mime);
                v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS);
                Uri u = a.getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                if (u == null) return "";
                try (java.io.OutputStream o = a.getContentResolver().openOutputStream(u)) { o.write(data); }
                return "Downloads/" + n;
            }
            File d = a.getExternalFilesDir(android.os.Environment.DIRECTORY_DOWNLOADS); if (d == null) return ""; d.mkdirs();
            File f = new File(d, n); try (FileOutputStream o = new FileOutputStream(f)) { o.write(data); }
            return f.getAbsolutePath();
        } catch (Exception e) { return ""; }
    }

    /** phone voice for Uquna: the WebView has no speechSynthesis voices, Android's TextToSpeech does */
    private android.speech.tts.TextToSpeech tts; private boolean ttsOk; private String ttsPending; private volatile boolean talking;
    @JavascriptInterface public void speak(final String text, final String lang, final float rate, final float pitch) {
        a.runOnUiThread(() -> {
            if (tts == null) {
                ttsPending = text;
                tts = new android.speech.tts.TextToSpeech(a, st -> { ttsOk = st == android.speech.tts.TextToSpeech.SUCCESS; if (ttsOk) {
                    tts.setOnUtteranceProgressListener(new android.speech.tts.UtteranceProgressListener() {
                        @Override public void onStart(String id) { talking = true; }
                        @Override public void onDone(String id) { talking = false; }
                        @Override public void onError(String id) { talking = false; } });
                    if (ttsPending != null) { say(ttsPending, lang, rate, pitch); ttsPending = null; } } });
                return;
            }
            if (ttsOk) say(text, lang, rate, pitch); else ttsPending = text;
        });
    }
    private void say(String text, String lang, float rate, float pitch) {
        tts.setLanguage("nl".equals(lang) ? new java.util.Locale("nl", "NL") : java.util.Locale.US);
        tts.setSpeechRate(rate > 0 ? rate : 1f); tts.setPitch(pitch > 0 ? pitch : 1f);
        talking = true; tts.speak(text, android.speech.tts.TextToSpeech.QUEUE_FLUSH, null, "uq" + System.currentTimeMillis());
    }
    @JavascriptInterface public void stopSpeaking() { a.runOnUiThread(() -> { if (tts != null) tts.stop(); talking = false; }); }
    @JavascriptInterface public boolean isSpeaking() { return talking; }
    /** home-screen icon: "A" reactor, "B" hub grid, "C" Uquna eye */
    @JavascriptInterface public String getIcon() {
        android.content.pm.PackageManager pm = a.getPackageManager();
        for (String n : new String[]{"A", "C"}) if (pm.getComponentEnabledSetting(new android.content.ComponentName(a, "nl.lifehub.app.Icon" + n)) == android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED) return n;
        return "B";
    }
    @JavascriptInterface public void setIcon(String which) {
        android.content.pm.PackageManager pm = a.getPackageManager();
        for (String n : new String[]{"A", "B", "C"}) pm.setComponentEnabledSetting(new android.content.ComponentName(a, "nl.lifehub.app.Icon" + n),
            n.equals(which) ? android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED : android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
            android.content.pm.PackageManager.DONT_KILL_APP);
    }
    /** the Accessibility blocker was removed: Play Protect blocks home-made apps that use it */
    @JavascriptInterface public boolean hasBlocker() { return false; }
    @JavascriptInterface public void setAlarms(String json) { Store.setAlarms(a, json); }
    @JavascriptInterface public void setReminders(String json) { Store.setReminders(a, json); }
    @JavascriptInterface public void notify(String title, String body, String url) { NotifyReceiver.show(a, ("now" + title).hashCode(), title, body, url); }

    /** your own sound file, kept in the app so the alarm can play it offline */
    @JavascriptInterface public boolean saveSound(String name, String base64) {
        try { File d = new File(a.getFilesDir(), "sounds"); d.mkdirs(); try (FileOutputStream o = new FileOutputStream(new File(d, safe(name)))) { o.write(Base64.decode(base64, Base64.DEFAULT)); } return true; }
        catch (Exception e) { return false; }
    }
    @JavascriptInterface public boolean hasSound(String name) { return new File(new File(a.getFilesDir(), "sounds"), safe(name)).exists(); }
    static String safe(String n) { return n.replaceAll("[^A-Za-z0-9_.-]", "_"); }

    /** Android 14+: may the alarm take over the screen? */
    @JavascriptInterface public boolean canFullScreen() {
        if (Build.VERSION.SDK_INT < 34) return true;
        return a.getSystemService(NotificationManager.class).canUseFullScreenIntent();
    }
    @JavascriptInterface public void openFullScreenSettings() {
        a.runOnUiThread(() -> { try {
            Intent i = Build.VERSION.SDK_INT >= 34 ? new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + a.getPackageName()))
                : new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, a.getPackageName());
            a.startActivity(i);
        } catch (Exception e) { a.startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + a.getPackageName()))); } });
    }
    @JavascriptInterface public boolean notificationsOn() { return a.getSystemService(NotificationManager.class).areNotificationsEnabled(); }
    @JavascriptInterface public void openNotificationSettings() {
        a.runOnUiThread(() -> a.startActivity(new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, a.getPackageName())));
    }
    /* ---------- 👟 steps ---------- */
    @JavascriptInterface public boolean hasStepSensor() { return Steps.hasSensor(a); }
    @JavascriptInterface public boolean stepsAllowed() { return Build.VERSION.SDK_INT < 29 || a.checkSelfPermission(android.Manifest.permission.ACTIVITY_RECOGNITION) == android.content.pm.PackageManager.PERMISSION_GRANTED; }
    @JavascriptInterface public void askSteps() { if (Build.VERSION.SDK_INT >= 29) a.runOnUiThread(() -> a.requestPermissions(new String[]{android.Manifest.permission.ACTIVITY_RECOGNITION}, 9)); }
    /** today's steps and earlier days; looks at the counter first (up to 4 s) */
    @JavascriptInterface public String steps() {
        if (!stepsAllowed()) return "{}";
        if (Steps.listening()) return Steps.json(a);   /* already live */
        java.util.concurrent.CountDownLatch l = new java.util.concurrent.CountDownLatch(1);
        a.runOnUiThread(() -> Steps.poll(a, l::countDown));
        try { l.await(4500, java.util.concurrent.TimeUnit.MILLISECONDS); } catch (InterruptedException ignored) {}
        return Steps.json(a);
    }

    /* ---------- 🔒 Focus: block apps ---------- */
    @JavascriptInterface public String listApps() {
        try {
            android.content.pm.PackageManager pm = a.getPackageManager(); org.json.JSONArray out = new org.json.JSONArray();
            Intent i = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            java.util.Set<String> seen = new java.util.HashSet<>();
            for (android.content.pm.ResolveInfo r : pm.queryIntentActivities(i, 0)) { String p = r.activityInfo.packageName; if (p.equals(a.getPackageName()) || !seen.add(p)) continue;
                out.put(new org.json.JSONObject().put("pkg", p).put("name", r.loadLabel(pm).toString())); }
            return out.toString();
        } catch (Exception e) { return "[]"; }
    }
    @JavascriptInterface public void setBlocks(String json) { Store.prefs(a).edit().putString("blocks", json).apply(); }
    @JavascriptInterface public boolean blockerOn() {
        String s = Settings.Secure.getString(a.getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        return s != null && s.contains(a.getPackageName() + "/");
    }
    @JavascriptInterface public void openBlockerSettings() { a.runOnUiThread(() -> a.startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))); }
    @JavascriptInterface public String blockedNow(String pkg) { return BlockService.blockedNow(a, pkg); }

    /** what the home screen widget shows (Uquna sends it whenever things change) */
    @JavascriptInterface public void setWidget(String json) { Store.prefs(a).edit().putString("widget", json).apply(); HubWidget.draw(a); }
    /* ---------- ⏱️ rest timer on the lock screen ---------- */
    @JavascriptInterface public void restTimer(int sec, String label) { RestReceiver.start(a, System.currentTimeMillis() + sec * 1000L, label); }
    @JavascriptInterface public void restStop() { RestReceiver.stop(a); Store.prefs(a).edit().putLong("restend", 0).apply(); }
    /** when the rest ends, as changed from the notification: 0 = none, -1 = skipped there */
    @JavascriptInterface public long restEnd() { return Store.prefs(a).getLong("restend", 0); }

    @JavascriptInterface public void testAlarm() {
        try { org.json.JSONObject t = new org.json.JSONObject().put("id", "snooze-test" + System.currentTimeMillis()).put("at", System.currentTimeMillis() + 10000).put("label", "Test alarm").put("group", "test").put("snooze", 5);
            Store.addAlarm(a, t); } catch (Exception ignored) {}
    }
}
