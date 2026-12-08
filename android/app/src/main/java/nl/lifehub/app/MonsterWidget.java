package nl.lifehub.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import android.widget.Toast;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * 🥤 "+1 Monster" on the home screen. +1 logs your usual flavour without opening Uquna (the tap is kept here and
 * Uquna adds it, with its time and caffeine, the next time it opens). Tapping the name opens the barcode scanner.
 */
public class MonsterWidget extends AppWidgetProvider {
    static final String PLUS = "nl.lifehub.app.MONSTER_PLUS";

    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { draw(c); }

    @Override public void onReceive(Context c, Intent in) {
        super.onReceive(c, in);
        if (!PLUS.equals(in.getAction())) return;
        JSONObject st = state(c); String can = st.optString("id");
        if (can.isEmpty()) { open(c, "monster/?scan=1"); return; }               /* Uquna never said your usual flavour: scan instead */
        try {
            JSONArray q = Store.read(c, "monsterq");
            q.put(new JSONObject().put("t", System.currentTimeMillis()).put("can", can));
            Store.prefs(c).edit().putString("monsterq", q.toString()).apply();
        } catch (Exception ignored) {}
        Toast.makeText(c, "+1 " + st.optString("name", "Monster") + " 🥤", Toast.LENGTH_SHORT).show();
        draw(c);
    }

    static JSONObject state(Context c) { try { return new JSONObject(Store.prefs(c).getString("monster", "{}")); } catch (Exception e) { return new JSONObject(); } }

    /** cans today: what Uquna knew + taps it hasn't picked up yet */
    static int today(Context c) {
        JSONObject st = state(c); String day = Steps.today(); int n = day.equals(st.optString("day")) ? st.optInt("today") : 0;
        JSONArray q = Store.read(c, "monsterq"); java.util.Calendar cal = java.util.Calendar.getInstance();
        for (int i = 0; i < q.length(); i++) { cal.setTimeInMillis(q.optJSONObject(i).optLong("t")); if (cal.get(java.util.Calendar.DAY_OF_YEAR) == java.util.Calendar.getInstance().get(java.util.Calendar.DAY_OF_YEAR)) n++; }
        return n;
    }

    static void draw(Context c) {
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, MonsterWidget.class));
        if (ids == null || ids.length == 0) return;
        JSONObject st = state(c); int n = today(c);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget_monster);
        v.setTextViewText(R.id.m_name, st.optString("name", "Monster"));
        v.setTextViewText(R.id.m_today, n > 0 ? "✓ " + n + " today · 📷 scan" : "📷 tap to scan");
        PendingIntent plus = PendingIntent.getBroadcast(c, 41, new Intent(c, MonsterWidget.class).setAction(PLUS), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.m_plus, plus);
        v.setOnClickPendingIntent(R.id.m_open, PendingIntent.getActivity(c, 42, new Intent(c, MainActivity.class).putExtra("url", Store.HOME + "monster/?scan=1").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        m.updateAppWidget(ids, v);
    }

    static void open(Context c, String path) {
        try { c.startActivity(new Intent(c, MainActivity.class).putExtra("url", Store.HOME + path).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)); } catch (Exception ignored) {}
    }
}
