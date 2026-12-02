package nl.lifehub.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** rest over: buzz and say so (the countdown notification is replaced) */
public class RestReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent in) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel("restdone", "Rest timer done", NotificationManager.IMPORTANCE_HIGH);
        ch.enableVibration(true); ch.setVibrationPattern(new long[]{0, 400, 200, 400, 200, 600}); nm.createNotificationChannel(ch);
        PendingIntent open = PendingIntent.getActivity(c, 8, new Intent(c, MainActivity.class).putExtra("url", Store.HOME + "workout/").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        nm.cancel(77);
        nm.notify(78, new Notification.Builder(c, "restdone").setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("⏱️ Rest over: next set!").setContentText(in.getStringExtra("label") == null ? "" : in.getStringExtra("label"))
            .setCategory(Notification.CATEGORY_REMINDER).setVisibility(Notification.VISIBILITY_PUBLIC).setContentIntent(open).setAutoCancel(true).setTimeoutAfter(60000).build());
    }
}
