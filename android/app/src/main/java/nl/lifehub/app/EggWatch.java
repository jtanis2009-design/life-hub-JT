package nl.lifehub.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.NumberFormat;
import java.util.Iterator;
import org.json.JSONArray;
import org.json.JSONObject;

/** 🥚 Hatchery eggs, watched with the phone's step counter: a notification when one is ready, and a line for the widget. */
final class EggWatch {
    private EggWatch() {}

    /** phone steps walked since `base` steps on `day` */
    static int walked(Context c, String day, int base) {
        SharedPreferences p = Store.prefs(c);
        try {
            JSONObject h = new JSONObject(p.getString("st_hist", "{}"));
            String t = Steps.today(); int today = t.equals(p.getString("st_day", "")) ? p.getInt("st_today", 0) : 0;
            if (day.isEmpty()) return 0;
            if (day.equals(t)) return Math.max(0, today - base);
            int sum = Math.max(0, h.optInt(day, 0) - base);
            for (Iterator<String> it = h.keys(); it.hasNext(); ) { String k = it.next(); if (k.compareTo(day) > 0 && k.compareTo(t) < 0) sum += h.optInt(k, 0); }
            return sum + today;
        } catch (Exception e) { return 0; }
    }

    /** posts a notification for each egg that just became ready; returns the widget line */
    static synchronized String check(Context c) {
        SharedPreferences p = Store.prefs(c);
        JSONObject eg;
        try { eg = new JSONObject(p.getString("widget", "{}")).optJSONObject("eggs"); } catch (Exception e) { return ""; }
        if (eg == null) return "";
        JSONArray list = eg.optJSONArray("list");
        int ready = eg.optInt("ready", 0), next = -1, walked = walked(c, eg.optString("day", ""), eg.optInt("base", 0));
        String told = p.getString("egg_told", "");
        StringBuilder add = new StringBuilder();
        if (list != null) for (int i = 0; i < list.length(); i++) {
            JSONObject e = list.optJSONObject(i); if (e == null) continue;
            int left = e.optInt("left", 1) - walked; String id = "|" + e.optString("id") + "|";
            if (left > 0) { if (next < 0 || left < next) next = left; continue; }
            ready++;
            if (!told.contains(id)) {
                if (eg.optBoolean("notify", true)) NotifyReceiver.show(c, ("egg" + id).hashCode(), "🥚 " + e.optString("name", "An egg") + " is ready to hatch!", "Open the Hatchery to see what's inside.", Store.HOME + "hatch/");
                add.append(id);
            }
        }
        if (add.length() > 0) { String s = told + add; if (s.length() > 3000) s = s.substring(s.length() - 3000); p.edit().putString("egg_told", s).apply(); }
        if (ready > 0) return "🥚 " + ready + (ready > 1 ? " eggs" : " egg") + " ready to hatch!";
        if (next > 0) return "🥚 Next egg in " + NumberFormat.getInstance().format(next) + " steps";
        return "";
    }
}
