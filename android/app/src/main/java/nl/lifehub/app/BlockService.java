package nl.lifehub.app;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.view.accessibility.AccessibilityEvent;
import java.util.Calendar;
import org.json.JSONArray;
import org.json.JSONObject;

/** Focus: when an app you blocked opens (during its block time), send it away and show the block screen. */
public class BlockService extends AccessibilityService {
    private long lastAt; private String lastPkg = "";

    @Override public void onAccessibilityEvent(AccessibilityEvent e) {
        if (e == null || e.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED || e.getPackageName() == null) return;
        String pkg = e.getPackageName().toString();
        if (pkg.equals(getPackageName()) || pkg.matches("(?i).*(systemui|settings|dialer|telecom|incallui|contacts|launcher|deskclock|\\.clock|emergency|packageinstaller|permissioncontroller).*")) return;   /* never block these */
        String why = blockedNow(this, pkg);
        if (why == null) return;
        long now = System.currentTimeMillis(); if (pkg.equals(lastPkg) && now - lastAt < 1500) return; lastPkg = pkg; lastAt = now;
        performGlobalAction(GLOBAL_ACTION_HOME);
        startActivity(new Intent(this, BlockActivity.class).putExtra("pkg", pkg).putExtra("why", why).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP));
    }
    @Override public void onInterrupt() {}

    /** why this app is blocked right now, or null */
    static String blockedNow(android.content.Context c, String pkg) {
        try {
            JSONObject cfg = new JSONObject(Store.prefs(c).getString("blocks", "{}"));
            long now = System.currentTimeMillis();
            JSONArray apps = cfg.optJSONArray("apps"); if (apps == null) return null;
            boolean listed = false; for (int i = 0; i < apps.length(); i++) if (pkg.equals(apps.optString(i))) listed = true;
            if (!listed) return null;
            if (cfg.optLong("until") > now) return "until " + hm(cfg.optLong("until"));                   /* Focus now */
            JSONArray sch = cfg.optJSONArray("schedules");
            Calendar cal = Calendar.getInstance(); int dow = cal.get(Calendar.DAY_OF_WEEK) - 1, min = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
            if (sch != null) for (int i = 0; i < sch.length(); i++) {
                JSONObject s = sch.getJSONObject(i); if (!s.optBoolean("on", true)) continue;
                int f = toMin(s.optString("from", "00:00")), t = toMin(s.optString("to", "23:59")); JSONArray days = s.optJSONArray("days");
                boolean in = f <= t ? (min >= f && min < t) : (min >= f || min < t);
                int day = (f > t && min < t) ? (dow + 6) % 7 : dow;                                     /* after midnight counts as the day it started */
                boolean dayOk = days == null || days.length() == 0; if (days != null) for (int k = 0; k < days.length(); k++) if (days.optInt(k) == day) dayOk = true;
                if (in && dayOk) return s.optString("name", "Focus") + " until " + s.optString("to");
            }
            if (cfg.optBoolean("always")) return "always";
        } catch (Exception ignored) {}
        return null;
    }
    static int toMin(String hm) { try { String[] p = hm.split(":"); return Integer.parseInt(p[0]) * 60 + Integer.parseInt(p[1]); } catch (Exception e) { return 0; } }
    static String hm(long t) { Calendar c = Calendar.getInstance(); c.setTimeInMillis(t); return String.format(java.util.Locale.US, "%02d:%02d", c.get(Calendar.HOUR_OF_DAY), c.get(Calendar.MINUTE)); }
}
