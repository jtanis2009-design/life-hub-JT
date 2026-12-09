package nl.lifehub.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.widget.RemoteViews;
import java.text.NumberFormat;
import org.json.JSONObject;

/** Home screen widget: next alarm, your bus (live when Uquna last looked), steps today, and what's next. */
public class HubWidget extends AppWidgetProvider {
    @Override public void onUpdate(Context c, AppWidgetManager m, int[] ids) { Steps.poll(c.getApplicationContext(), () -> draw(c)); draw(c); }

    static void draw(Context c) {
        String eggs = EggWatch.check(c);   /* also tells you when an egg is ready, widget or not */
        AppWidgetManager m = AppWidgetManager.getInstance(c);
        int[] ids = m.getAppWidgetIds(new ComponentName(c, HubWidget.class));
        if (ids == null || ids.length == 0) return;
        JSONObject w; try { w = new JSONObject(Store.prefs(c).getString("widget", "{}")); } catch (Exception e) { w = new JSONObject(); }
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setTextViewText(R.id.w_alarm, w.optString("alarm", "⏰ Open Uquna once"));
        v.setTextViewText(R.id.w_bus, w.optString("bus", ""));
        int st = Steps.today().equals(Store.prefs(c).getString("st_day", "")) ? Store.prefs(c).getInt("st_today", 0) : 0, goal = w.optInt("stepGoal", 8000);
        v.setTextViewText(R.id.w_steps, Steps.hasSensor(c) ? "👟 " + NumberFormat.getInstance().format(st) + " / " + NumberFormat.getInstance().format(goal) + " steps" : "");
        v.setTextViewText(R.id.w_next, w.optString("next", ""));
        v.setTextViewText(R.id.w_eggs, eggs);
        PendingIntent open = PendingIntent.getActivity(c, 5, new Intent(c, MainActivity.class).putExtra("url", Store.HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.w_root, open);
        m.updateAppWidget(ids, v);
    }
}
