package nl.lifehub.app;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.Build;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 🚌 Bus detection in the background (the same idea as lib/ride.js in the app).
 * Uquna hands over its school-trip windows (setRideWindows). At the start of a window Android wakes this
 * service; it shows a quiet notification and compares your GPS with the live vehicles from Transitous.
 * Moving with the same bus, on its road, for about 2 minutes = you're on it. The notification then shows
 * where to get off and the delay. The ride ends when the bus moves away from you for 3 minutes.
 * Needs location "Allow all the time" (Android doesn't give location to a service started in the background otherwise).
 */
public class RideService extends Service {
    static final String API = "https://api.transitous.org/api/v5";
    static final int NOTE = 7301;
    static final long CHECK_MS = 20000;

    private HandlerThread thread; private Handler h; private LocationManager lm;
    private final List<double[]> fixes = new ArrayList<>();      /* lat, lon, acc, speed, time */
    private final Map<String, Cand> cands = new HashMap<>();
    private JSONObject ride;            /* the ride now, or null */
    private long until;                 /* end of this window */
    private boolean rodeThisWindow;

    static class Seg { long dep, arr; double[][] pts; double[] cum; }
    static class Veh { String id, name, mode; List<Seg> segs = new ArrayList<>(); }
    static class Cand { Veh v; long first; int hits, miss; double dsum; }

    /* ---------- windows from Uquna ---------- */
    static void setWindows(Context c, String json) {
        try { cancel(c); Store.prefs(c).edit().putString("ridewin", new JSONArray(json).toString()).apply(); schedule(c); } catch (Exception ignored) {}
    }
    static void schedule(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class); long now = System.currentTimeMillis();
        JSONArray w = Store.read(c, "ridewin");
        for (int i = 0; i < w.length(); i++) {
            JSONObject o = w.optJSONObject(i); if (o == null) continue; long s = o.optLong("s"), e = o.optLong("e"); if (e <= now) continue;
            Intent in = new Intent(c, RideReceiver.class).putExtra("until", e);
            PendingIntent pi = PendingIntent.getBroadcast(c, ("ride" + s).hashCode(), in, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            long at = Math.max(s, now + 5000);
            boolean exact = Build.VERSION.SDK_INT < 31 || am.canScheduleExactAlarms();
            if (exact) am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi); else am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
        }
    }
    static void cancel(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class); JSONArray w = Store.read(c, "ridewin");
        for (int i = 0; i < w.length(); i++) { JSONObject o = w.optJSONObject(i); if (o == null) continue;
            PendingIntent pi = PendingIntent.getBroadcast(c, ("ride" + o.optLong("s")).hashCode(), new Intent(c, RideReceiver.class), PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (pi != null) { am.cancel(pi); pi.cancel(); } }
    }
    static boolean allowed(Context c) {
        if (c.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED) return false;
        return Build.VERSION.SDK_INT < 29 || c.checkSelfPermission(Manifest.permission.ACCESS_BACKGROUND_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }
    /** what Uquna reads when it opens: the ride now and the rides since it last looked */
    static String state(Context c) {
        try { JSONObject o = new JSONObject(); o.put("ride", new JSONObject(Store.prefs(c).getString("ride", "{}"))); o.put("rides", Store.read(c, "rides")); o.put("bg", allowed(c)); return o.toString(); }
        catch (Exception e) { return "{}"; }
    }

    /* ---------- service ---------- */
    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent in, int flags, int id) {
        long u = in == null ? 0 : in.getLongExtra("until", 0);
        until = Math.max(until, u > 0 ? u : System.currentTimeMillis() + 90 * 60000L);
        try {
            Notification n = note("🚌 Looking for your bus", "Uquna checks if you're on a bus until " + BlockService.hm(until) + ".");
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION); else startForeground(NOTE, n);
        } catch (Exception e) { stopSelf(); return START_NOT_STICKY; }      /* no location permission: Android refuses */
        if (thread == null) {
            try { JSONObject r = new JSONObject(Store.prefs(this).getString("ride", "{}")); if (r.has("trip") && System.currentTimeMillis() - r.optLong("lastSeen") < 5 * 60000) ride = r; } catch (Exception ignored) {}
            thread = new HandlerThread("ride"); thread.start(); h = new Handler(thread.getLooper());
            lm = getSystemService(LocationManager.class);
            try {
                lm.requestLocationUpdates(LocationManager.GPS_PROVIDER, 5000, 15, listener, thread.getLooper());
                if (lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) lm.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 10000, 30, listener, thread.getLooper());
            } catch (SecurityException | IllegalArgumentException e) { stopSelf(); return START_NOT_STICKY; }
            h.postDelayed(tick, CHECK_MS);
        }
        return START_NOT_STICKY;
    }

    @Override public void onDestroy() {
        try { if (lm != null) lm.removeUpdates(listener); } catch (Exception ignored) {}
        if (h != null) h.removeCallbacksAndMessages(null);
        if (thread != null) thread.quitSafely();
        super.onDestroy();
    }

    private final LocationListener listener = new LocationListener() {
        @Override public void onLocationChanged(Location l) {
            if (l.getAccuracy() > 200) return;
            long t = System.currentTimeMillis();
            fixes.add(new double[]{l.getLatitude(), l.getLongitude(), l.getAccuracy(), l.hasSpeed() ? l.getSpeed() : -1, t});
            while (!fixes.isEmpty() && fixes.get(0)[4] < t - 10 * 60000) fixes.remove(0);
        }
        @Override public void onProviderEnabled(String p) {}
        @Override public void onProviderDisabled(String p) {}
        @Override public void onStatusChanged(String p, int s, android.os.Bundle b) {}
    };

    private final Runnable tick = new Runnable() { @Override public void run() {
        long now = System.currentTimeMillis();
        try { check(now); } catch (Exception ignored) {}
        /* stop: window over and not on a bus, or the ride of this window is done (you arrived) */
        if (ride == null && (now > until || (rodeThisWindow && now > until - 60 * 60000L))) { finish(); return; }
        if (now > until + 2 * 3600000L) { endRide(); finish(); return; }
        h.postDelayed(this, CHECK_MS);
    } };

    private void finish() { stopForeground(STOP_FOREGROUND_REMOVE); stopSelf(); }

    private double speedNow(long now) {
        double v = 0; double[] a = null, b = null;
        for (double[] f : fixes) if (f[4] > now - 90000) { if (a == null) a = f; b = f; }
        if (a != null && b != a) v = dist(a[0], a[1], b[0], b[1]) / Math.max(1, (b[4] - a[4]) / 1000.0);
        if (b != null && b[3] > v) v = b[3];
        return v;
    }

    private void check(long now) throws Exception {
        if (fixes.isEmpty()) return;
        double[] f = fixes.get(fixes.size() - 1);
        if (now - f[4] > 5 * 60000 && ride == null) return;          /* no fresh location */
        double sp = speedNow(now);
        if (ride == null && sp < 4) return;                             /* slower than ~15 km/h */
        Map<String, Veh> vs = vehiclesNear(f[0], f[1], now);
        double tol = Math.min(150, f[2] > 0 ? f[2] : 30);
        List<Object[]> near = new ArrayList<>();
        for (Veh v : vs.values()) {
            double[] p = posAt(v, now); if (p == null) continue;
            double d = dist(f[0], f[1], p[0], p[1]); if (d > 450) continue;
            if (routeDist(f[0], f[1], v, now) > 40 + tol) continue;
            near.add(new Object[]{v, d});
        }
        if (ride != null) {
            Object[] hit = null; for (Object[] n : near) if (((Veh) n[0]).id.equals(ride.optString("trip"))) hit = n;
            if (hit != null) {
                ride.put("lastSeen", now); ride.put("d", Math.round((double) hit[1]));
                if (now - ride.optLong("stopsAt") > 120000) loadStops();
                save(); showRide();
            } else if (now - ride.optLong("lastSeen") > 3 * 60000) endRide();
            return;
        }
        Set<String> ids = new HashSet<>(); for (Object[] n : near) ids.add(((Veh) n[0]).id);
        for (String k : new ArrayList<>(cands.keySet())) if (!ids.contains(k) && ++cands.get(k).miss > 1) cands.remove(k);
        for (Object[] n : near) { Veh v = (Veh) n[0]; Cand c = cands.get(v.id); if (c == null) { c = new Cand(); c.first = now; cands.put(v.id, c); } c.v = v; c.hits++; c.miss = 0; c.dsum += (double) n[1]; }
        Cand best = null;
        for (Cand c : cands.values()) if (c.hits >= 3 && now - c.first >= 100000 && (best == null || c.dsum / c.hits < best.dsum / best.hits)) best = c;
        if (best != null) {
            ride = new JSONObject(); ride.put("trip", best.v.id); ride.put("name", best.v.name); ride.put("mode", best.v.mode); ride.put("since", best.first); ride.put("lastSeen", now);
            ride.put("at", new JSONArray().put(f[0]).put(f[1])); ride.put("native", true);
            cands.clear(); rodeThisWindow = true; loadStops(); save(); showRide();
        }
    }

    private void endRide() {
        if (ride == null) return;
        try {
            JSONObject r = ride; long min = Math.round((r.optLong("lastSeen") - r.optLong("since")) / 60000.0);
            JSONArray log = Store.read(this, "rides");
            log.put(new JSONObject().put("trip", r.optString("trip")).put("name", r.optString("name")).put("mode", r.optString("mode")).put("since", r.optLong("since")).put("end", r.optLong("lastSeen")).put("min", min).put("at", r.optJSONArray("at")));
            JSONArray keep = new JSONArray(); for (int i = Math.max(0, log.length() - 100); i < log.length(); i++) keep.put(log.get(i));
            Store.prefs(this).edit().putString("rides", keep.toString()).putString("ride", "{}").apply();
            if (min >= 5) NotifyReceiver.show(this, ("busq" + r.optString("trip")).hashCode(), "🚌 How full was " + busName(r) + "?", "One tap: seats, standing or packed. It makes the bus guess better.", Store.HOME + "#busq");
        } catch (Exception ignored) {}
        ride = null;
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.notify(NOTE, note("🚌 Looking for your bus", "Ride saved. Still checking until " + BlockService.hm(until) + "."));
    }

    private void save() { Store.prefs(this).edit().putString("ride", ride == null ? "{}" : ride.toString()).apply(); }

    static String busName(JSONObject r) { String n = r.optString("name"); return n.isEmpty() ? "the bus" : (n.matches("^\\d.*") ? "bus " : "") + n; }

    private void showRide() {
        try {
            String title = "🚌 On " + busName(ride) + (ride.optString("head").isEmpty() ? "" : " → " + ride.optString("head"));
            String text = "Riding for " + Math.round((System.currentTimeMillis() - ride.optLong("since")) / 60000.0) + " min";
            JSONObject off = getOff();
            if (off != null) { int late = off.optInt("late"); text = "Get off at " + off.optString("n") + " " + BlockService.hm(off.optLong("a")) + (late >= 2 ? " · " + late + " min late" : late <= -2 ? " · " + (-late) + " min early" : " · on time"); }
            getSystemService(NotificationManager.class).notify(NOTE, note(title, text));
        } catch (Exception ignored) {}
    }

    /** the stop on this trip closest to where you're going: school before 13:00, home after */
    private JSONObject getOff() {
        JSONArray st = ride.optJSONArray("stops"); if (st == null || st.length() == 0) return null;
        double[] dest = null;
        try { JSONObject tr = new JSONObject(Store.prefs(this).getString("ridedest", "{}")); JSONArray d = tr.optJSONArray(java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY) >= 13 ? "home" : "school"); if (d != null) dest = new double[]{d.getDouble(0), d.getDouble(1)}; } catch (Exception ignored) {}
        long now = System.currentTimeMillis(); JSONObject best = null; double bd = Double.MAX_VALUE;
        for (int i = 0; i < st.length(); i++) { JSONObject s = st.optJSONObject(i); if (s == null || s.optLong("a") < now - 60000) continue;
            double d = dest == null ? -i : dist(s.optDouble("lat"), s.optDouble("lon"), dest[0], dest[1]); if (d < bd) { bd = d; best = s; } }
        return best;
    }

    private void loadStops() {
        try {
            JSONObject d = new JSONObject(get(API + "/trip?tripId=" + URLEncoder.encode(ride.optString("trip"), "UTF-8")));
            JSONArray legs = d.optJSONArray("legs"); if (legs == null) return; JSONObject leg = null;
            for (int i = 0; i < legs.length(); i++) { JSONObject l = legs.getJSONObject(i); if (ride.optString("trip").equals(l.optString("tripId"))) leg = l; }
            if (leg == null) return;
            JSONArray raw = new JSONArray(); raw.put(leg.getJSONObject("from")); JSONArray mid = leg.optJSONArray("intermediateStops"); if (mid != null) for (int i = 0; i < mid.length(); i++) raw.put(mid.get(i)); raw.put(leg.getJSONObject("to"));
            JSONArray stops = new JSONArray();
            for (int i = 0; i < raw.length(); i++) { JSONObject s = raw.getJSONObject(i);
                long a = time(s.optString("arrival", s.optString("departure"))), sc = time(s.optString("scheduledArrival", s.optString("scheduledDeparture", s.optString("arrival", s.optString("departure")))));
                stops.put(new JSONObject().put("n", s.optString("name")).put("lat", s.optDouble("lat")).put("lon", s.optDouble("lon")).put("a", a).put("late", Math.round((a - sc) / 60000.0))); }
            ride.put("stops", stops); ride.put("head", leg.optString("headsign")); ride.put("stopsAt", System.currentTimeMillis());
        } catch (Exception ignored) {}
    }

    /* ---------- live vehicles around you ---------- */
    private Map<String, Veh> vehiclesNear(double lat, double lon, long now) throws Exception {
        double d = 0.02;
        String q = "min=" + fmt(lat - d) + "," + fmt(lon - d * 1.6) + "&max=" + fmt(lat + d) + "," + fmt(lon + d * 1.6) + "&zoom=15&startTime=" + URLEncoder.encode(iso(now - 180000), "UTF-8") + "&endTime=" + URLEncoder.encode(iso(now + 180000), "UTF-8");
        Map<String, Veh> out = new HashMap<>();
        String body = get(API + "/map/trips?" + q); if (!body.trim().startsWith("[")) return out;
        JSONArray segs = new JSONArray(body);
        for (int i = 0; i < segs.length(); i++) {
            JSONObject s = segs.getJSONObject(i); String mode = s.optString("mode");
            if (mode.equals("WALK") || mode.equals("AIRPLANE") || mode.equals("CAR") || mode.equals("BIKE")) continue;
            JSONArray trips = s.optJSONArray("trips"); if (trips == null) continue;
            Seg g = null;
            for (int k = 0; k < trips.length(); k++) {
                JSONObject tr = trips.getJSONObject(k); String tid = tr.optString("tripId"); if (!tid.matches("(?s)(^|.*_)nl-.*")) continue;
                if (g == null) g = seg(s);
                Veh v = out.get(tid); if (v == null) { v = new Veh(); v.id = tid; v.name = tr.optString("displayName", tr.optString("routeShortName", "")); v.mode = mode; out.put(tid, v); }
                v.segs.add(g);
            }
        }
        for (Veh v : out.values()) Collections.sort(v.segs, (a, b) -> Long.compare(a.dep, b.dep));
        return out;
    }
    private static Seg seg(JSONObject s) {
        Seg g = new Seg(); g.dep = time(s.optString("departure")); g.arr = time(s.optString("arrival"));
        List<double[]> pts = s.optString("polyline").isEmpty() ? new ArrayList<>() : decode(s.optString("polyline"));
        if (pts.size() < 2) { pts = new ArrayList<>(); JSONObject a = s.optJSONObject("from"), b = s.optJSONObject("to"); if (a != null && b != null) { pts.add(new double[]{a.optDouble("lat"), a.optDouble("lon")}); pts.add(new double[]{b.optDouble("lat"), b.optDouble("lon")}); } }
        g.pts = pts.toArray(new double[0][]); g.cum = new double[g.pts.length];
        for (int i = 1; i < g.pts.length; i++) g.cum[i] = g.cum[i - 1] + dist(g.pts[i - 1][0], g.pts[i - 1][1], g.pts[i][0], g.pts[i][1]);
        return g;
    }
    static List<double[]> decode(String str) {
        List<double[]> out = new ArrayList<>(); int i = 0, lat = 0, lon = 0;
        while (i < str.length()) {
            for (int k = 0; k < 2; k++) { int r = 0, sh = 0, b; do { b = str.charAt(i++) - 63; r |= (b & 31) << sh; sh += 5; } while (b >= 32 && i < str.length()); int v = (r & 1) != 0 ? ~(r >> 1) : r >> 1; if (k == 0) lat += v; else lon += v; }
            out.add(new double[]{lat / 1e5, lon / 1e5});
        }
        return out;
    }
    static double[] pointAt(Seg g, double f) {
        if (g.pts.length == 0) return null; if (g.pts.length == 1) return g.pts[0];
        double len = g.cum[g.cum.length - 1], d = Math.max(0, Math.min(1, f)) * len; int i = 1;
        while (i < g.cum.length - 1 && g.cum[i] < d) i++;
        double[] a = g.pts[i - 1], b = g.pts[i]; double seg = g.cum[i] - g.cum[i - 1], k = seg > 0 ? (d - g.cum[i - 1]) / seg : 0;
        return new double[]{a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k};
    }
    static double[] posAt(Veh v, long t) {
        List<Seg> s = v.segs; if (s.isEmpty()) return null;
        if (t < s.get(0).dep) return s.get(0).dep - t <= 120000 ? pointAt(s.get(0), 0) : null;
        for (int i = 0; i < s.size(); i++) { Seg g = s.get(i); if (t < g.dep) return pointAt(s.get(i - 1), 1); if (t <= g.arr) return pointAt(g, g.arr > g.dep ? (double) (t - g.dep) / (g.arr - g.dep) : 1); }
        return t - s.get(s.size() - 1).arr <= 180000 ? pointAt(s.get(s.size() - 1), 1) : null;
    }
    static double routeDist(double lat, double lon, Veh v, long t) {
        double m = Double.MAX_VALUE;
        for (Seg g : v.segs) if (g.arr >= t - 240000 && g.dep <= t + 240000) for (int i = 1; i < g.pts.length; i++) m = Math.min(m, segDist(lat, lon, g.pts[i - 1], g.pts[i]));
        return m;
    }
    static double segDist(double lat, double lon, double[] a, double[] b) {
        double R = 6371000, rad = Math.PI / 180, kx = Math.cos(lat * rad) * R * rad, ky = R * rad;
        double ax = (a[1] - lon) * kx, ay = (a[0] - lat) * ky, bx = (b[1] - lon) * kx, by = (b[0] - lat) * ky, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
        double t = L > 0 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L)) : 0, x = ax + t * dx, y = ay + t * dy; return Math.sqrt(x * x + y * y);
    }
    static double dist(double la1, double lo1, double la2, double lo2) {
        double rad = Math.PI / 180, dLa = (la2 - la1) * rad, dLo = (lo2 - lo1) * rad;
        double x = Math.pow(Math.sin(dLa / 2), 2) + Math.cos(la1 * rad) * Math.cos(la2 * rad) * Math.pow(Math.sin(dLo / 2), 2);
        return 12742000 * Math.asin(Math.sqrt(x));
    }

    /* ---------- small helpers ---------- */
    static String fmt(double v) { return String.format(Locale.US, "%.5f", v); }
    static String iso(long t) { SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss'Z'", Locale.US); f.setTimeZone(TimeZone.getTimeZone("UTC")); return f.format(new Date(t)); }
    static long time(String s) {
        if (s == null || s.isEmpty()) return 0;
        try { return java.time.OffsetDateTime.parse(s).toInstant().toEpochMilli(); } catch (Exception e) {}
        try { return java.time.Instant.parse(s).toEpochMilli(); } catch (Exception e) { return 0; }
    }
    static String get(String url) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(10000); c.setReadTimeout(15000); c.setRequestProperty("User-Agent", "Uquna-Android");
        try (InputStream in = c.getInputStream()) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n; while ((n = in.read(b)) > 0) o.write(b, 0, n); return o.toString("UTF-8"); }
        finally { c.disconnect(); }
    }

    private Notification note(String title, String text) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        nm.createNotificationChannel(new NotificationChannel("ride", "Bus detection", NotificationManager.IMPORTANCE_LOW));
        PendingIntent pi = PendingIntent.getActivity(this, NOTE, new Intent(this, MainActivity.class).putExtra("url", Store.HOME + "travel/#map").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        PendingIntent stop = PendingIntent.getBroadcast(this, NOTE + 1, new Intent(this, RideReceiver.class).putExtra("stop", true), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        return new Notification.Builder(this, "ride").setSmallIcon(android.R.drawable.ic_menu_mylocation).setContentTitle(title).setContentText(text)
            .setStyle(new Notification.BigTextStyle().bigText(text)).setContentIntent(pi).setOngoing(true).setOnlyAlertOnce(true)
            .addAction(new Notification.Action.Builder(null, "Stop for now", stop).build()).build();
    }
}
