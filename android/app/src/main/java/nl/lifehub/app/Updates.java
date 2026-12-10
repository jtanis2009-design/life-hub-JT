package nl.lifehub.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** ✨ "Uquna updated" notification without opening the app: about once an hour, read lib/changes.js from the site
    and tell you about entries newer than the last one you saw (in the app or here). */
final class Updates {
    private static final Pattern ENTRY = Pattern.compile("\\{\\s*v:\\s*(\\d+),\\s*date:\\s*'[^']*',(?:\\s*app:\\s*\\d+,)?\\s*title:\\s*'((?:[^'\\\\]|\\\\.)*)'(?:,\\s*app:\\s*\\d+)?,\\s*items:\\s*\\[(.*?)\\]\\s*\\}", Pattern.DOTALL);
    private static final Pattern STR = Pattern.compile("'((?:[^'\\\\]|\\\\.)*)'");

    static void check(Context c, Runnable done) {
        SharedPreferences p = Store.prefs(c); long now = System.currentTimeMillis();
        if (!p.getBoolean("updon", true) || now - p.getLong("updat", 0) < 55 * 60000L) { done.run(); return; }
        p.edit().putLong("updat", now).apply();
        new Thread(() -> {
            try { run(c, RideService.get(Store.HOME + "lib/changes.js?t=" + now)); } catch (Exception ignored) {}
            done.run();
        }).start();
    }
    private static String un(String s) { return s.replace("\\'", "'").replace("\\\"", "\"").replace("\\\\", "\\"); }
    static void run(Context c, String js) {
        SharedPreferences p = Store.prefs(c); int seen = p.getInt("updseen", 0);
        Matcher m = ENTRY.matcher(js); List<String> titles = new ArrayList<>(), items = new ArrayList<>(); int latest = 0;
        while (m.find()) {
            int v = Integer.parseInt(m.group(1)); if (latest == 0) latest = v;
            if (seen == 0 || v <= seen || titles.size() >= 8) break;
            titles.add(un(m.group(2)));
            Matcher s = STR.matcher(m.group(3)); while (s.find() && items.size() < 4) items.add(un(s.group(1)));
        }
        if (latest == 0) return;
        if (seen == 0) { p.edit().putInt("updseen", latest).apply(); return; }   /* first run: start from here, no old news */
        if (latest <= seen || titles.isEmpty()) return;
        p.edit().putInt("updseen", latest).apply();
        String title = "✨ Uquna updated: " + titles.get(0) + (titles.size() > 1 ? " and " + (titles.size() - 1) + " more" : "");
        NotifyReceiver.show(c, ("update-" + latest).hashCode(), title, String.join(" · ", items), Store.HOME);
    }
}
