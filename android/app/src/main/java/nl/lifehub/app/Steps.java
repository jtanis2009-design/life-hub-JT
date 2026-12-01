package nl.lifehub.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONObject;

/** Steps from the phone's own step counter (counts all day, also when Life Hub is closed). */
final class Steps {
    private Steps() {}
    private static long lastDraw;
    private static SensorEventListener live;
    /** while Life Hub is open: every step event is counted straight away */
    static void listen(Context c) {
        if (live != null) return;
        SensorManager sm = c.getSystemService(SensorManager.class); Sensor s = sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (s == null) return;
        final Context app = c.getApplicationContext();
        live = new SensorEventListener() { @Override public void onSensorChanged(SensorEvent e) { record(app, e.values[0]); } @Override public void onAccuracyChanged(Sensor x, int a) {} };
        try { sm.registerListener(live, s, SensorManager.SENSOR_DELAY_UI); } catch (Exception e) { live = null; }
    }
    static void stop(Context c) { if (live == null) return; SensorManager sm = c.getSystemService(SensorManager.class); if (sm != null) sm.unregisterListener(live); live = null; HubWidget.draw(c.getApplicationContext()); }
    static boolean listening() { return live != null; }
    static String today() { return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date()); }

    /** add what the counter moved since the last look to today's total */
    static synchronized void record(Context c, float counter) {
        SharedPreferences p = Store.prefs(c);
        float last = p.getFloat("st_last", -1);
        String day = p.getString("st_day", today()), t = today();
        int steps = p.getInt("st_today", 0);
        try {
            JSONObject hist = new JSONObject(p.getString("st_hist", "{}"));
            if (!day.equals(t)) { hist.put(day, steps); steps = 0; day = t; }
            float delta = last < 0 ? 0 : (counter >= last ? counter - last : counter);   /* lower = the phone restarted */
            if (delta < 50000) steps += (int) delta;
            hist.put(t, steps);
            p.edit().putFloat("st_last", counter).putString("st_day", day).putInt("st_today", steps).putString("st_hist", hist.toString()).apply();
            long now = System.currentTimeMillis(); if (now - lastDraw > 20000) { lastDraw = now; HubWidget.draw(c); }   /* widget follows along */
        } catch (Exception ignored) {}
    }

    /** read the counter once (it answers straight away when asked) */
    static void poll(Context c, Runnable done) {
        SensorManager sm = c.getSystemService(SensorManager.class);
        Sensor s = sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        if (s == null) { if (done != null) done.run(); return; }
        final boolean[] got = {false};
        SensorEventListener l = new SensorEventListener() {
            @Override public void onSensorChanged(SensorEvent e) { if (got[0]) return; got[0] = true; record(c, e.values[0]); sm.unregisterListener(this); if (done != null) done.run(); }
            @Override public void onAccuracyChanged(Sensor x, int a) {}
        };
        try { sm.registerListener(l, s, SensorManager.SENSOR_DELAY_NORMAL); } catch (Exception e) { if (done != null) done.run(); return; }
        new android.os.Handler(android.os.Looper.getMainLooper()).postDelayed(() -> { if (!got[0]) { got[0] = true; sm.unregisterListener(l); if (done != null) done.run(); } }, 4000);
    }

    static boolean hasSensor(Context c) { SensorManager sm = c.getSystemService(SensorManager.class); return sm != null && sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null; }

    static String json(Context c) {
        SharedPreferences p = Store.prefs(c);
        try { JSONObject h = new JSONObject(p.getString("st_hist", "{}")); if (!today().equals(p.getString("st_day", ""))) h.put(today(), 0);
            return new JSONObject().put("today", today().equals(p.getString("st_day", "")) ? p.getInt("st_today", 0) : 0).put("hist", h).put("at", System.currentTimeMillis()).toString(); }
        catch (Exception e) { return "{}"; }
    }
}
