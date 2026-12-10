package nl.lifehub.app;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** every 15 minutes: look at the step counter, so steps land on the right day (and, hourly, for Uquna updates) */
public class StepReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent in) {
        PendingResult r = goAsync();
        Context ac = c.getApplicationContext();
        Steps.poll(ac, () -> { HubWidget.draw(ac); Updates.check(ac, r::finish); });
    }
    static void schedule(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent pi = PendingIntent.getBroadcast(c, 77, new Intent(c, StepReceiver.class), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        am.setInexactRepeating(AlarmManager.RTC, System.currentTimeMillis() + 60000, AlarmManager.INTERVAL_FIFTEEN_MINUTES, pi);
    }
}
