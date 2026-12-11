package nl.lifehub.app;

import android.content.ComponentName;
import android.content.Context;
import android.media.MediaMetadata;
import android.media.session.MediaController;
import android.media.session.MediaSessionManager;
import android.media.session.PlaybackState;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import java.util.List;
import org.json.JSONObject;

/** 🎵 "what am I listening to?": Android only shares the playing media with apps that have Notification access.
    This service exists so Uquna can be given that access; it ignores the notifications themselves. */
public class NowPlaying extends NotificationListenerService {

    static boolean allowed(Context c) {
        String s = Settings.Secure.getString(c.getContentResolver(), "enabled_notification_listeners");
        return s != null && s.contains(new ComponentName(c, NowPlaying.class).flattenToString());
    }

    /** the session that's playing (or else the most recent one), null without access or when nothing has played */
    static MediaController pick(Context c) {
        if (!allowed(c)) return null;
        try {
            MediaSessionManager m = (MediaSessionManager) c.getSystemService(Context.MEDIA_SESSION_SERVICE);
            List<MediaController> l = m.getActiveSessions(new ComponentName(c, NowPlaying.class));
            for (MediaController mc : l) { PlaybackState p = mc.getPlaybackState(); if (p != null && p.getState() == PlaybackState.STATE_PLAYING) return mc; }
            return l.isEmpty() ? null : l.get(0);
        } catch (SecurityException e) { return null; }
    }

    static String json(Context c) {
        JSONObject o = new JSONObject();
        try {
            if (!allowed(c)) return o.put("access", false).toString();
            MediaController mc = pick(c);
            if (mc == null) return o.toString();
            MediaMetadata md = mc.getMetadata();
            PlaybackState p = mc.getPlaybackState();
            String app = mc.getPackageName();
            try { app = String.valueOf(c.getPackageManager().getApplicationLabel(c.getPackageManager().getApplicationInfo(app, 0))); } catch (Exception ignored) {}
            o.put("app", app);
            o.put("playing", p != null && p.getState() == PlaybackState.STATE_PLAYING);
            if (md != null) {
                o.put("title", md.getString(MediaMetadata.METADATA_KEY_TITLE));
                String artist = md.getString(MediaMetadata.METADATA_KEY_ARTIST);
                if (artist == null) artist = md.getString(MediaMetadata.METADATA_KEY_ALBUM_ARTIST);
                o.put("artist", artist);
                o.put("album", md.getString(MediaMetadata.METADATA_KEY_ALBUM));
                long d = md.getLong(MediaMetadata.METADATA_KEY_DURATION);
                if (d > 0) o.put("length_s", d / 1000);
            }
            if (p != null && p.getPosition() >= 0) o.put("position_s", p.getPosition() / 1000);
        } catch (Exception ignored) {}
        return o.toString();
    }

    /** play / pause / next / previous → "ok", "none" (nothing to control) or "access" */
    static String control(Context c, String action) {
        if (!allowed(c)) return "access";
        MediaController mc = pick(c);
        if (mc == null) return "none";
        MediaController.TransportControls t = mc.getTransportControls();
        switch (action) {
            case "play": t.play(); break;
            case "pause": t.pause(); break;
            case "next": t.skipToNext(); break;
            case "previous": t.skipToPrevious(); break;
            default: return "none";
        }
        return "ok";
    }
}
