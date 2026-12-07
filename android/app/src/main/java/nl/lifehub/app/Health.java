package nl.lifehub.app;

import android.app.Activity;
import android.content.Context;
import android.health.connect.HealthConnectException;
import android.health.connect.HealthConnectManager;
import android.health.connect.ReadRecordsRequestUsingFilters;
import android.health.connect.ReadRecordsResponse;
import android.health.connect.TimeInstantRangeFilter;
import android.health.connect.datatypes.DistanceRecord;
import android.health.connect.datatypes.ExerciseSessionRecord;
import android.health.connect.datatypes.HeartRateRecord;
import android.health.connect.datatypes.HeartRateVariabilityRmssdRecord;
import android.health.connect.datatypes.Record;
import android.health.connect.datatypes.RestingHeartRateRecord;
import android.health.connect.datatypes.SleepSessionRecord;
import android.health.connect.datatypes.StepsRecord;
import android.health.connect.datatypes.TotalCaloriesBurnedRecord;
import android.health.connect.datatypes.WeightRecord;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.OutcomeReceiver;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.TreeMap;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** Garmin (and other watches) → Health Connect → Uquna. Android 14+ (the platform Health Connect API).
 *  Reads the last N days and hands one JSON blob to the page; the page does the maths. */
final class Health {
    static final String[] PERMS = {
        "android.permission.health.READ_STEPS", "android.permission.health.READ_SLEEP", "android.permission.health.READ_HEART_RATE",
        "android.permission.health.READ_RESTING_HEART_RATE", "android.permission.health.READ_EXERCISE", "android.permission.health.READ_DISTANCE",
        "android.permission.health.READ_TOTAL_CALORIES_BURNED", "android.permission.health.READ_WEIGHT", "android.permission.health.READ_HEART_RATE_VARIABILITY" };
    private static final Executor EX = Executors.newSingleThreadExecutor();
    static volatile String result = "";
    static volatile boolean busy = false;

    static boolean available(Context c) { return Build.VERSION.SDK_INT >= 34 && c.getSystemService(HealthConnectManager.class) != null; }
    static boolean granted(Context c) {
        if (Build.VERSION.SDK_INT < 34) return false;
        for (String p : PERMS) if (c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED) return true;
        return false;
    }
    static String grantedList(Context c) {
        JSONArray a = new JSONArray(); if (Build.VERSION.SDK_INT < 34) return "[]";
        for (String p : PERMS) if (c.checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED) a.put(p.substring(p.lastIndexOf('.') + 1));
        return a.toString();
    }
    static void request(Activity a) { if (Build.VERSION.SDK_INT >= 34) a.requestPermissions(PERMS, 9); }

    /* ---------- reading ---------- */
    interface Got<T> { void on(List<T> list); }
    private static <T extends Record> void read(HealthConnectManager m, Class<T> cls, Instant s, Instant e, List<T> acc, long token, Got<T> done) {
        try {
            ReadRecordsRequestUsingFilters.Builder<T> b = new ReadRecordsRequestUsingFilters.Builder<>(cls)
                .setTimeRangeFilter(new TimeInstantRangeFilter.Builder().setStartTime(s).setEndTime(e).build()).setPageSize(5000);
            if (token > 0) b.setPageToken(token);
            m.readRecords(b.build(), EX, new OutcomeReceiver<ReadRecordsResponse<T>, HealthConnectException>() {
                @Override public void onResult(ReadRecordsResponse<T> r) {
                    acc.addAll(r.getRecords());
                    long next = r.getNextPageToken();
                    if (next > 0 && acc.size() < 40000) read(m, cls, s, e, acc, next, done); else done.on(acc);
                }
                @Override public void onError(HealthConnectException err) { done.on(acc); }
            });
        } catch (Exception ex) { done.on(acc); }
    }
    private static String src(Record r) { try { return r.getMetadata().getDataOrigin().getPackageName(); } catch (Exception e) { return ""; } }

    static void sync(Context c, int days) {
        if (busy || Build.VERSION.SDK_INT < 34) return;
        HealthConnectManager m = c.getSystemService(HealthConnectManager.class); if (m == null) return;
        busy = true; result = "";
        final Instant e = Instant.now(), s = e.minusSeconds(86400L * Math.max(1, Math.min(days, 60)));
        final JSONObject out = new JSONObject();
        try { out.put("at", System.currentTimeMillis()); out.put("perms", new JSONArray(grantedList(c))); } catch (Exception ignored) {}
        read(m, StepsRecord.class, s, e, new ArrayList<>(), 0, steps -> {
            JSONArray a = new JSONArray();
            for (StepsRecord r : steps) a.put(new JSONArray().put(r.getStartTime().toEpochMilli()).put(r.getEndTime().toEpochMilli()).put(r.getCount()).put(src(r)));
            put(out, "steps", a);
            read(m, SleepSessionRecord.class, s, e, new ArrayList<>(), 0, sleep -> {
                JSONArray b = new JSONArray();
                for (SleepSessionRecord r : sleep) {
                    JSONArray st = new JSONArray();
                    for (SleepSessionRecord.Stage g : r.getStages()) st.put(new JSONArray().put(g.getStartTime().toEpochMilli()).put(g.getEndTime().toEpochMilli()).put(g.getType()));
                    b.put(new JSONArray().put(r.getStartTime().toEpochMilli()).put(r.getEndTime().toEpochMilli()).put(st).put(src(r)));
                }
                put(out, "sleep", b);
                read(m, HeartRateRecord.class, s, e, new ArrayList<>(), 0, hr -> {
                    /* 5-minute buckets: [time, avg, max] */
                    TreeMap<Long, long[]> bk = new TreeMap<>();
                    for (HeartRateRecord r : hr) for (HeartRateRecord.HeartRateSample x : r.getSamples()) {
                        long k = x.getTime().toEpochMilli() / 300000L * 300000L; long[] v = bk.get(k); if (v == null) { v = new long[3]; bk.put(k, v); }
                        v[0] += x.getBeatsPerMinute(); v[1]++; v[2] = Math.max(v[2], x.getBeatsPerMinute());
                    }
                    JSONArray h = new JSONArray();
                    for (java.util.Map.Entry<Long, long[]> en : bk.entrySet()) h.put(new JSONArray().put(en.getKey()).put(en.getValue()[0] / en.getValue()[1]).put(en.getValue()[2]));
                    put(out, "hr", h);
                    read(m, RestingHeartRateRecord.class, s, e, new ArrayList<>(), 0, rhr -> {
                        JSONArray x = new JSONArray(); for (RestingHeartRateRecord r : rhr) x.put(new JSONArray().put(r.getTime().toEpochMilli()).put(r.getBeatsPerMinute()));
                        put(out, "rhr", x);
                        read(m, HeartRateVariabilityRmssdRecord.class, s, e, new ArrayList<>(), 0, hrv -> {
                            JSONArray v = new JSONArray(); for (HeartRateVariabilityRmssdRecord r : hrv) v.put(new JSONArray().put(r.getTime().toEpochMilli()).put((Object) Double.valueOf(r.getHeartRateVariabilityMillis())));
                            put(out, "hrv", v);
                            read(m, ExerciseSessionRecord.class, s, e, new ArrayList<>(), 0, ex -> {
                                JSONArray w = new JSONArray();
                                for (ExerciseSessionRecord r : ex) w.put(new JSONArray().put(r.getStartTime().toEpochMilli()).put(r.getEndTime().toEpochMilli()).put(r.getExerciseType()).put(r.getTitle() == null ? "" : r.getTitle().toString()).put(src(r)));
                                put(out, "ex", w);
                                read(m, DistanceRecord.class, s, e, new ArrayList<>(), 0, di -> {
                                    JSONArray d = new JSONArray(); for (DistanceRecord r : di) d.put(new JSONArray().put(r.getStartTime().toEpochMilli()).put(r.getEndTime().toEpochMilli()).put(Math.round(r.getDistance().getInMeters())).put(src(r)));
                                    put(out, "dist", d);
                                    read(m, TotalCaloriesBurnedRecord.class, s, e, new ArrayList<>(), 0, kc -> {
                                        JSONArray k = new JSONArray(); for (TotalCaloriesBurnedRecord r : kc) k.put(new JSONArray().put(r.getStartTime().toEpochMilli()).put(r.getEndTime().toEpochMilli()).put(Math.round(r.getEnergy().getInCalories() / 1000)).put(src(r)));
                                        put(out, "kcal", k);
                                        read(m, WeightRecord.class, s, e, new ArrayList<>(), 0, wt -> {
                                            JSONArray q = new JSONArray(); for (WeightRecord r : wt) q.put(new JSONArray().put(r.getTime().toEpochMilli()).put((Object) Double.valueOf(r.getWeight().getInGrams() / 1000.0)));
                                            put(out, "weight", q);
                                            result = out.toString(); busy = false;
                                        });
                                    });
                                });
                            });
                        });
                    });
                });
            });
        });
    }
    private static void put(JSONObject o, String k, Object v) { try { o.put(k, v); } catch (Exception ignored) {} }
}
