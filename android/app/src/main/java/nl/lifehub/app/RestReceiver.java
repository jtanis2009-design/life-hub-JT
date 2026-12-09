package nl.lifehub.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** The rest timer on the lock screen: a countdown with "+30 s" and "Skip" buttons, and a buzz when it is over.
 *  The end time lives in prefs ("restend"), so the page can pick up changes made from the notification. */
public class RestReceiver extends BroadcastReceiver {
    static final String ADD = "nl.lifehub.app.REST_ADD", SKIP = "nl.lifehub.app.REST_SKIP";

    @Override public void onReceive(Context c, Intent in) {
        String act = in.getAction() == null ? "" : in.getAction();
        String label = Store.prefs(c).getString("restlabel", "");
        if (ADD.equals(act)) {
            long end = Math.max(System.currentTimeMillis(), Store.prefs(c).getLong("restend", 0)) + 30000;
            start(c, end, label); return;
        }
        if (SKIP.equals(act)) { stop(c); return; }
        /* the alarm: rest is over */
        Store.prefs(c).edit().putLong("restend", 0).apply();
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel("restdone", "Rest timer done", NotificationManager.IMPORTANCE_HIGH);
        ch.enableVibration(true); ch.setVibrationPattern(new long[]{0, 400, 200, 400, 200, 600}); nm.createNotificationChannel(ch);
        nm.cancel(77);
        nm.notify(78, new Notification.Builder(c, "restdone").setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("⏱️ Rest over: next set!").setContentText(label)
            .setCategory(Notification.CATEGORY_REMINDER).setVisibility(Notification.VISIBILITY_PUBLIC).setContentIntent(open(c)).setAutoCancel(true).setTimeoutAfter(60000).build());
    }

    static PendingIntent open(Context c) {
        return PendingIntent.getActivity(c, 9, new Intent(c, MainActivity.class).putExtra("url", Store.HOME + "workout/").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }
    private static PendingIntent bc(Context c, int code, String action) {
        Intent i = new Intent(c, RestReceiver.class); if (action != null) i.setAction(action);
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** show the countdown until `end` and set the alarm for it */
    static void start(Context c, long end, String label) {
        Store.prefs(c).edit().putLong("restend", end).putString("restlabel", label == null ? "" : label).apply();
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel("rest", "Rest timer", NotificationManager.IMPORTANCE_LOW); ch.setShowBadge(false); nm.createNotificationChannel(ch);
        nm.cancel(78);
        String[] parts = (label == null ? "" : label).split("\n", 2);
        Notification.Builder b = new Notification.Builder(c, "rest").setSmallIcon(android.R.drawable.ic_lock_idle_alarm).setContentTitle("Rest · " + parts[0])
            .setUsesChronometer(true).setChronometerCountDown(true).setWhen(end).setShowWhen(true).setOngoing(true).setOnlyAlertOnce(true)
            .setVisibility(Notification.VISIBILITY_PUBLIC).setContentIntent(open(c)).setTimeoutAfter(end - System.currentTimeMillis() + 1500)
            .addAction(new Notification.Action.Builder(null, "+30 s", bc(c, 74, ADD)).build())
            .addAction(new Notification.Action.Builder(null, "Skip", bc(c, 75, SKIP)).build());
        if (parts.length > 1) b.setContentText(parts[1]);
        nm.notify(77, b.build());
        AlarmManager am = c.getSystemService(AlarmManager.class);
        PendingIntent done = bc(c, 76, null);
        try { am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, done); } catch (SecurityException e) { am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, end, done); }
    }
    static void stop(Context c) {
        Store.prefs(c).edit().putLong("restend", -1).apply();   /* -1: skipped from the notification */
        c.getSystemService(NotificationManager.class).cancel(77);
        PendingIntent done = PendingIntent.getBroadcast(c, 76, new Intent(c, RestReceiver.class), PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
        if (done != null) { c.getSystemService(AlarmManager.class).cancel(done); done.cancel(); }
    }
}
