package nl.lifehub.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.GeolocationPermissions;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Uquna itself (the same site as always), plus window.LifeHubNative for real alarms and notifications. */
public class MainActivity extends Activity {
    private WebView web;
    private ValueCallback<Uri[]> fileCb;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().setStatusBarColor(Color.parseColor("#0b0607"));
        getWindow().setNavigationBarColor(Color.parseColor("#0b0607"));
        web = new WebView(this);
        web.setBackgroundColor(Color.parseColor("#0b0607"));
        setContentView(web);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setGeolocationEnabled(true);
        s.setUserAgentString(s.getUserAgentString() + " LifeHubApp/1");
        web.addJavascriptInterface(new Bridge(this), "LifeHubNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(); String host = u.getHost() == null ? "" : u.getHost(), sc = u.getScheme() == null ? "" : u.getScheme();
                if (sc.startsWith("http") && (host.endsWith("github.io") || host.endsWith("spotify.com") || host.endsWith("scdn.co") || host.endsWith("spotifycdn.com") || host.equals("accounts.google.com") || host.equals("appleid.apple.com") || host.endsWith("facebook.com"))) return false;   /* Uquna + Spotify login stay in the app */
                try { startActivity(sc.equals("intent") ? Intent.parseUri(u.toString(), Intent.URI_INTENT_SCHEME) : new Intent(Intent.ACTION_VIEW, u)); }
                catch (Exception e) { if (sc.equals("intent") && u.toString().contains("forest")) try { startActivity(new Intent(android.provider.Settings.ACTION_SETTINGS)); } catch (Exception ignored) {} }   /* no Samsung Digital Wellbeing: open Settings */
                return true;                                                                                                  /* everything else: its own app or the browser */
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (fileCb != null) fileCb.onReceiveValue(null);
                fileCb = cb;
                try { startActivityForResult(p.createIntent(), 7); } catch (Exception e) { fileCb = null; return false; }
                return true;
            }
            /* 📷 the page asks for the camera (scanning a Monster barcode): only for Uquna's own site, only the camera */
            @Override public void onPermissionRequest(final android.webkit.PermissionRequest req) {
                runOnUiThread(() -> {
                    String host = req.getOrigin() == null ? "" : String.valueOf(req.getOrigin().getHost());
                    boolean cam = java.util.Arrays.asList(req.getResources()).contains(android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE);
                    if (!cam || !host.endsWith("github.io")) { req.deny(); return; }
                    if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) req.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE});
                    else { if (camReq != null) camReq.deny(); camReq = req; requestPermissions(new String[]{Manifest.permission.CAMERA}, 11); }
                });
            }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback cb) {
                if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) != PackageManager.PERMISSION_GRANTED)
                    requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION}, 3);
                cb.invoke(origin, true, false);
            }
        });
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, 1);
        StepReceiver.schedule(this);
        if (b != null) web.restoreState(b); else web.loadUrl(startUrl(getIntent()));
    }

    private String startUrl(Intent i) {
        String u = i == null ? null : i.getStringExtra("url");
        if (u != null && u.startsWith(Store.HOME)) return u;
        String shared = i == null ? null : i.getStringExtra(Intent.EXTRA_TEXT);      /* Share → Uquna (YouTube/Spotify songs) */
        if (shared != null && shared.matches("(?s).*(youtube\\.com|youtu\\.be|open\\.spotify\\.com).*")) return Store.HOME + "alarm/#addsong=" + Uri.encode(shared.trim());
        return Store.HOME;
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); if (i.hasExtra("url") || i.hasExtra(Intent.EXTRA_TEXT)) web.loadUrl(startUrl(i)); }
    @Override protected void onResume() { super.onResume(); if (Build.VERSION.SDK_INT < 29 || checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED) Steps.listen(this); }
    @Override protected void onPause() { Steps.stop(this); super.onPause(); }
    private android.webkit.PermissionRequest camReq;
    @Override public void onRequestPermissionsResult(int r, String[] p, int[] g) { super.onRequestPermissionsResult(r, p, g); if (r == 9) Steps.listen(this);
        if (r == HrBle.PERM) HrBle.permResult(this);
        if (r == 11 && camReq != null) { if (g.length > 0 && g[0] == PackageManager.PERMISSION_GRANTED) camReq.grant(new String[]{android.webkit.PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else camReq.deny(); camReq = null; } }
    @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }
    /** 🎧 pick music files: they're copied into the app (plays without data, even if the original is deleted) */
    void pickMusic() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("audio/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        try { startActivityForResult(i, 21); } catch (Exception e) { web.evaluateJavascript("window.onMusicImported&&onMusicImported(-1)", null); }
    }
    private void copyMusic(final java.util.List<Uri> uris) {
        new Thread(() -> {
            int ok = 0;
            for (Uri u : uris) {
                String name = "song.mp3";
                try (android.database.Cursor c = getContentResolver().query(u, new String[]{android.provider.OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst()) name = c.getString(0); } catch (Exception ignored) {}
                name = Bridge.safe(name); if (name.isEmpty()) name = "song-" + System.currentTimeMillis() + ".mp3";
                java.io.File f = new java.io.File(Player.dir(this), name);
                try (java.io.InputStream in = getContentResolver().openInputStream(u); java.io.FileOutputStream out = new java.io.FileOutputStream(f)) {
                    byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) out.write(b, 0, n); ok++; Player.forget(name);
                } catch (Exception e) { f.delete(); }
            }
            final int done = ok;
            runOnUiThread(() -> web.evaluateJavascript("window.onMusicImported&&onMusicImported(" + done + ")", null));
        }).start();
    }
    @Override protected void onActivityResult(int req, int res, Intent data) {
        if (req == 21) {
            java.util.ArrayList<Uri> L = new java.util.ArrayList<>();
            if (res == RESULT_OK && data != null) { if (data.getClipData() != null) { android.content.ClipData c = data.getClipData(); for (int k = 0; k < c.getItemCount(); k++) L.add(c.getItemAt(k).getUri()); } else if (data.getData() != null) L.add(data.getData()); }
            if (L.isEmpty()) web.evaluateJavascript("window.onMusicImported&&onMusicImported(0)", null); else copyMusic(L);
            return;
        }
        if (req == 7 && fileCb != null) {   /* one photo comes back as getData(), several as ClipData */
            Uri[] out = null;
            if (res == RESULT_OK && data != null && data.getClipData() != null) { android.content.ClipData c = data.getClipData(); out = new Uri[c.getItemCount()]; for (int k = 0; k < out.length; k++) out[k] = c.getItemAt(k).getUri(); }
            else out = WebChromeClient.FileChooserParams.parseResult(res, data);
            fileCb.onReceiveValue(out); fileCb = null; return;
        }
        super.onActivityResult(req, res, data);
    }
    @Override public void onBackPressed() { if (web.canGoBack()) web.goBack(); else super.onBackPressed(); }
}
