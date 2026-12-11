package nl.lifehub.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.media.MediaMetadata;
import android.media.MediaMetadataRetriever;
import android.media.MediaPlayer;
import android.media.session.MediaSession;
import android.media.session.PlaybackState;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Random;
import org.json.JSONArray;
import org.json.JSONObject;

/** 🎧 your own music files (imported into the app, so no data): keeps playing when you leave Uquna or lock the phone,
    with play/pause/next on the lock screen, in the notification and on headphones. */
public class Player extends Service {
    static Player inst;
    static String cur = "";              /* file name playing */
    static boolean shuffle = false;
    static String repeat = "all";        /* all, one, off */
    private static final HashMap<String, String[]> META = new HashMap<>();   /* name → title, artist, ms */

    private MediaPlayer mp;
    private MediaSession ms;
    private AudioManager am;
    private AudioFocusRequest focus;
    private boolean lostFocus = false;
    private final Handler h = new Handler(Looper.getMainLooper());
    private final Random rnd = new Random();
    private final ArrayList<String> history = new ArrayList<>();
    private final BroadcastReceiver noisy = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { pause(); } };   /* headphones out: pause */

    static File dir(Context c) { File d = new File(c.getFilesDir(), "music"); d.mkdirs(); return d; }
    static List<String> names(Context c) {
        String[] a = dir(c).list(); if (a == null) a = new String[0];
        Arrays.sort(a, String.CASE_INSENSITIVE_ORDER); return new ArrayList<>(Arrays.asList(a));
    }
    static String[] meta(Context c, String name) {
        String[] m = META.get(name); if (m != null) return m;
        String title = name.replaceAll("\\.[A-Za-z0-9]{2,4}$", "").replace('_', ' ').trim(), artist = "", dur = "0";
        MediaMetadataRetriever r = new MediaMetadataRetriever();
        try {
            r.setDataSource(new File(dir(c), name).getAbsolutePath());
            String t = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_TITLE), ar = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_ARTIST), d = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
            if (t != null && !t.trim().isEmpty()) title = t.trim(); if (ar != null) artist = ar.trim(); if (d != null) dur = d;
        } catch (Exception ignored) {} finally { try { r.release(); } catch (Exception ignored) {} }
        m = new String[]{title, artist, dur}; META.put(name, m); return m;
    }
    static String list(Context c) {
        JSONArray a = new JSONArray();
        for (String n : names(c)) { try { String[] m = meta(c, n); a.put(new JSONObject().put("name", n).put("title", m[0]).put("artist", m[1]).put("ms", Long.parseLong(m[2])).put("size", new File(dir(c), n).length())); } catch (Exception ignored) {} }
        return a.toString();
    }
    static String state(Context c) {
        JSONObject o = new JSONObject();
        try {
            o.put("shuffle", shuffle).put("repeat", repeat).put("name", cur);
            Player p = inst;
            if (p != null && p.mp != null && !cur.isEmpty()) { String[] m = meta(c, cur);
                o.put("title", m[0]).put("artist", m[1]).put("playing", p.mp.isPlaying()).put("pos", p.mp.getCurrentPosition()).put("ms", p.mp.getDuration()); }
            else o.put("playing", false);
        } catch (Exception ignored) {}
        return o.toString();
    }
    static void forget(String name) { META.remove(name); }
    /* from the page: play "name", toggle, next, prev, seek (ms), stop, shuffle, repeat */
    static void cmd(Context c, String cmd, String arg) {
        Intent i = new Intent(c, Player.class).putExtra("cmd", cmd).putExtra("arg", arg == null ? "" : arg);
        if (inst == null && !("play".equals(cmd) || "toggle".equals(cmd))) { if ("shuffle".equals(cmd)) shuffle = "1".equals(arg); if ("repeat".equals(cmd)) repeat = arg; return; }
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    @Override public IBinder onBind(Intent i) { return null; }
    @Override public void onCreate() {
        super.onCreate(); inst = this;
        am = getSystemService(AudioManager.class);
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("music", "Music", NotificationManager.IMPORTANCE_LOW));
        ms = new MediaSession(this, "Uquna music");
        ms.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { resume(); }
            @Override public void onPause() { pause(); }
            @Override public void onSkipToNext() { next(true); }
            @Override public void onSkipToPrevious() { prev(); }
            @Override public void onSeekTo(long pos) { if (mp != null) { mp.seekTo((int) pos); update(); } }
            @Override public void onStop() { stopAll(); }
        });
        ms.setActive(true);
        registerReceiver(noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY));
    }
    @Override public int onStartCommand(Intent in, int flags, int id) {
        notifyNow();                                                   /* a foreground service must show itself right away */
        String c = in == null ? "" : String.valueOf(in.getStringExtra("cmd")), a = in == null ? "" : String.valueOf(in.getStringExtra("arg"));
        switch (c) {
            case "play": play(a); break;
            case "toggle": if (mp != null && mp.isPlaying()) pause(); else resume(); break;
            case "next": next(true); break;
            case "prev": prev(); break;
            case "seek": try { if (mp != null) { mp.seekTo(Integer.parseInt(a)); update(); } } catch (Exception ignored) {} break;
            case "shuffle": shuffle = "1".equals(a); update(); break;
            case "repeat": repeat = a; update(); break;
            case "stop": stopAll(); break;
            default: if (mp == null) stopAll();
        }
        return START_NOT_STICKY;
    }

    private void play(String name) {
        List<String> all = names(this);
        if (name == null || name.isEmpty() || !all.contains(name)) { if (all.isEmpty()) { stopAll(); return; } name = all.get(0); }
        release();
        if (!cur.isEmpty() && !cur.equals(name)) { history.add(cur); if (history.size() > 50) history.remove(0); }
        cur = name;
        try {
            mp = new MediaPlayer();
            AudioAttributes at = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();
            mp.setAudioAttributes(at);
            mp.setWakeMode(this, android.os.PowerManager.PARTIAL_WAKE_LOCK);
            mp.setDataSource(new File(dir(this), name).getAbsolutePath());
            mp.setOnCompletionListener(p -> { if ("one".equals(repeat)) { p.seekTo(0); p.start(); update(); } else next(false); });
            mp.prepare();
            if (!askFocus()) { update(); return; }
            mp.start();
        } catch (Exception e) { h.postDelayed(() -> next(false), 300); }        /* a file that won't play: skip it */
        update();
    }
    private boolean askFocus() {
        if (focus == null) focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
            .setOnAudioFocusChangeListener(ch -> {
                if (ch == AudioManager.AUDIOFOCUS_LOSS) { lostFocus = false; pause(); }
                else if (ch == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) { boolean was = mp != null && mp.isPlaying(); pause(); lostFocus = was; }
                else if (ch == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK) { if (mp != null) mp.setVolume(.3f, .3f); }
                else if (ch == AudioManager.AUDIOFOCUS_GAIN) { if (mp != null) mp.setVolume(1f, 1f); if (lostFocus) { lostFocus = false; resume(); } }
            }).build();
        return am.requestAudioFocus(focus) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
    }
    private void resume() {
        if (mp == null) { play(cur); return; }
        if (!askFocus()) return;
        mp.start(); h.removeCallbacks(idleStop); update();
    }
    private void pause() { if (mp != null && mp.isPlaying()) mp.pause(); update(); h.removeCallbacks(idleStop); h.postDelayed(idleStop, 20 * 60 * 1000L); }
    private final Runnable idleStop = () -> { if (mp == null || !mp.isPlaying()) stopAll(); };   /* paused for 20 min: close the player */
    private void next(boolean user) {
        List<String> all = names(this); if (all.isEmpty()) { stopAll(); return; }
        int i = all.indexOf(cur), n;
        if (shuffle && all.size() > 1) { do { n = rnd.nextInt(all.size()); } while (n == i); }
        else { n = i + 1; if (n >= all.size()) { if (!user && "off".equals(repeat)) { release(); cur = ""; update(); return; } n = 0; } }
        play(all.get(n));
    }
    private void prev() {
        if (mp != null && mp.getCurrentPosition() > 4000) { mp.seekTo(0); update(); return; }   /* like other players: first back to the start */
        List<String> all = names(this); if (all.isEmpty()) return;
        if (!history.isEmpty()) { String p = history.remove(history.size() - 1); if (all.contains(p)) { String keep = cur; cur = ""; play(p); history.remove(keep); return; } }
        int i = all.indexOf(cur); play(all.get(i <= 0 ? all.size() - 1 : i - 1));
    }
    private void release() { if (mp != null) { try { mp.stop(); } catch (Exception ignored) {} mp.release(); mp = null; } }
    private void stopAll() {
        release(); cur = ""; if (focus != null) am.abandonAudioFocusRequest(focus);
        h.removeCallbacksAndMessages(null);
        stopForeground(true); stopSelf();
    }
    private void update() {
        boolean playing = mp != null && mp.isPlaying();
        String[] m = cur.isEmpty() ? new String[]{"Uquna music", "", "0"} : meta(this, cur);
        ms.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, m[0]).putString(MediaMetadata.METADATA_KEY_ARTIST, m[1])
            .putLong(MediaMetadata.METADATA_KEY_DURATION, mp != null ? mp.getDuration() : 0).build());
        ms.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO | PlaybackState.ACTION_STOP)
            .setState(playing ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, mp != null ? mp.getCurrentPosition() : 0, playing ? 1f : 0f).build());
        notifyNow();
    }
    private PendingIntent act(int code, String cmd) { return PendingIntent.getService(this, code, new Intent(this, Player.class).putExtra("cmd", cmd), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT); }
    private void notifyNow() {
        boolean playing = mp != null && mp.isPlaying();
        String[] m = cur.isEmpty() ? new String[]{"Uquna music", "", "0"} : meta(this, cur);
        PendingIntent open = PendingIntent.getActivity(this, 30, new Intent(this, MainActivity.class).putExtra("url", Store.HOME + "music/").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Notification n = new Notification.Builder(this, "music").setSmallIcon(playing ? android.R.drawable.ic_media_play : android.R.drawable.ic_media_pause)
            .setContentTitle(m[0]).setContentText(m[1].isEmpty() ? "Uquna · offline" : m[1]).setContentIntent(open).setOngoing(playing).setShowWhen(false)
            .setVisibility(Notification.VISIBILITY_PUBLIC)
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_previous, "Previous", act(31, "prev")).build())
            .addAction(new Notification.Action.Builder(playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play, playing ? "Pause" : "Play", act(32, "toggle")).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_media_next, "Next", act(33, "next")).build())
            .addAction(new Notification.Action.Builder(android.R.drawable.ic_menu_close_clear_cancel, "Close", act(34, "stop")).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(ms.getSessionToken()).setShowActionsInCompactView(0, 1, 2)).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(43, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK); else startForeground(43, n);
    }
    @Override public void onDestroy() {
        release(); try { unregisterReceiver(noisy); } catch (Exception ignored) {}
        if (ms != null) { ms.setActive(false); ms.release(); }
        inst = null; super.onDestroy();
    }
}
