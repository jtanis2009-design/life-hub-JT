package nl.lifehub.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** start of a school-trip window: start bus detection (or "Stop for now" from its notification) */
public class RideReceiver extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent in) {
        if (in.getBooleanExtra("stop", false)) { c.stopService(new Intent(c, RideService.class)); return; }
        if (!Store.prefs(c).getBoolean("rideon", true) || !RideService.allowed(c)) return;
        long until = in.getLongExtra("until", 0); if (until > 0 && until < System.currentTimeMillis()) return;
        try { c.startForegroundService(new Intent(c, RideService.class).putExtra("until", until)); } catch (Exception ignored) {}
    }
}
