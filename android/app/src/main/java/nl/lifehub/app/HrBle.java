package nl.lifehub.app;

import android.Manifest;
import android.app.Activity;
import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothGatt;
import android.bluetooth.BluetoothGattCallback;
import android.bluetooth.BluetoothGattCharacteristic;
import android.bluetooth.BluetoothGattDescriptor;
import android.bluetooth.BluetoothGattService;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.bluetooth.le.BluetoothLeScanner;
import android.bluetooth.le.ScanCallback;
import android.bluetooth.le.ScanFilter;
import android.bluetooth.le.ScanResult;
import android.bluetooth.le.ScanSettings;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.ParcelUuid;
import java.util.Collections;
import java.util.UUID;

/** Live heart rate from a watch or chest strap over Bluetooth (the standard "Heart Rate" service),
 *  so it works inside the app, where the web page has no Bluetooth. The page polls state(). */
@SuppressWarnings({"MissingPermission", "deprecation"})
final class HrBle {
    static final UUID SVC = UUID.fromString("0000180d-0000-1000-8000-00805f9b34fb");
    static final UUID HRM = UUID.fromString("00002a37-0000-1000-8000-00805f9b34fb");
    static final UUID CCC = UUID.fromString("00002902-0000-1000-8000-00805f9b34fb");
    static final int PERM = 13;

    /* off · perm (asking) · noperm · btoff · scan · none (nothing found) · connecting · on · retry */
    static volatile String state = "off", name = "";
    static volatile int bpm = 0;
    static volatile long at = 0;
    private static boolean wanted;
    private static BluetoothGatt gatt;
    private static BluetoothLeScanner scanner;
    private static ScanCallback scanCb;
    private static Context app;
    private static final Handler h = new Handler(Looper.getMainLooper());

    static String[] perms() {
        return Build.VERSION.SDK_INT >= 31 ? new String[]{Manifest.permission.BLUETOOTH_SCAN, Manifest.permission.BLUETOOTH_CONNECT}
                                           : new String[]{Manifest.permission.ACCESS_FINE_LOCATION};
    }
    static boolean allowed(Context c) {
        for (String p : perms()) if (c.checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) return false;
        return true;
    }
    static boolean available(Context c) { return c.getPackageManager().hasSystemFeature(PackageManager.FEATURE_BLUETOOTH_LE); }

    static String json() {
        return "{\"state\":\"" + state + "\",\"bpm\":" + (System.currentTimeMillis() - at > 15000 ? 0 : bpm) + ",\"name\":\"" + name.replace("\\", "").replace("\"", "'") + "\"}";
    }

    /** from the page: ask for permission if needed, then find and connect */
    static void start(Activity a) {
        app = a.getApplicationContext(); wanted = true;
        if (!allowed(a)) { state = "perm"; a.requestPermissions(perms(), PERM); return; }
        BluetoothAdapter ad = adapter();
        if (ad == null) { state = "none"; return; }
        if (!ad.isEnabled()) {
            state = "btoff";
            try { a.startActivity(new Intent(BluetoothAdapter.ACTION_REQUEST_ENABLE)); } catch (Exception ignored) {}
            return;
        }
        String last = Store.prefs(a).getString("hrdev", "");
        if (!last.isEmpty()) { try { connect(ad.getRemoteDevice(last)); return; } catch (Exception ignored) {} }
        scan(ad);
    }
    /** after the permission dialog */
    static void permResult(Activity a) { if (!wanted) return; if (allowed(a)) start(a); else { state = "noperm"; wanted = false; } }

    static void stop() {
        wanted = false; stopScan(); h.removeCallbacksAndMessages(null);
        if (gatt != null) { try { gatt.disconnect(); gatt.close(); } catch (Exception ignored) {} gatt = null; }
        bpm = 0; state = "off";
    }
    /** forget the remembered watch, so the next connect searches again */
    static void forget(Context c) { Store.prefs(c).edit().remove("hrdev").apply(); }

    private static BluetoothAdapter adapter() {
        BluetoothManager m = app.getSystemService(BluetoothManager.class);
        return m == null ? null : m.getAdapter();
    }

    private static void scan(BluetoothAdapter ad) {
        scanner = ad.getBluetoothLeScanner();
        if (scanner == null) { state = "btoff"; return; }
        state = "scan";
        scanCb = new ScanCallback() {
            @Override public void onScanResult(int type, ScanResult r) { stopScan(); connect(r.getDevice()); }
            @Override public void onScanFailed(int code) { state = "none"; }
        };
        ScanFilter f = new ScanFilter.Builder().setServiceUuid(new ParcelUuid(SVC)).build();
        ScanSettings s = new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build();
        try { scanner.startScan(Collections.singletonList(f), s, scanCb); } catch (Exception e) { state = "noperm"; return; }
        h.postDelayed(() -> { if ("scan".equals(state)) { stopScan(); state = "none"; wanted = false; } }, 20000);
    }
    private static void stopScan() {
        if (scanner != null && scanCb != null) { try { scanner.stopScan(scanCb); } catch (Exception ignored) {} }
        scanCb = null;
    }

    private static void connect(BluetoothDevice d) {
        if (!wanted) return;
        state = "connecting";
        try { name = d.getName() != null ? d.getName() : "Heart rate"; } catch (Exception e) { name = "Heart rate"; }
        if (gatt != null) { try { gatt.close(); } catch (Exception ignored) {} }
        final boolean remembered = d.getAddress().equals(Store.prefs(app).getString("hrdev", ""));
        gatt = d.connectGatt(app, false, cb, BluetoothDevice.TRANSPORT_LE);
        /* the remembered watch is not broadcasting: search for any heart rate sender instead */
        if (remembered) h.postDelayed(() -> {
            if (wanted && "connecting".equals(state)) { if (gatt != null) { try { gatt.close(); } catch (Exception ignored) {} gatt = null; } BluetoothAdapter ad = adapter(); if (ad != null) scan(ad); }
        }, 8000);
    }

    private static final BluetoothGattCallback cb = new BluetoothGattCallback() {
        @Override public void onConnectionStateChange(BluetoothGatt g, int status, int st) {
            if (st == BluetoothProfile.STATE_CONNECTED) { g.discoverServices(); return; }
            if (st != BluetoothProfile.STATE_DISCONNECTED) return;
            bpm = 0;
            if (!wanted) return;
            boolean wasOn = "on".equals(state) || "retry".equals(state);
            if (!wasOn) return;  /* the 8 s fallback above handles a first connect that fails */
            state = "retry";
            final BluetoothDevice d = g.getDevice();
            h.postDelayed(() -> { if (wanted && "retry".equals(state)) { try { g.close(); } catch (Exception ignored) {} gatt = d.connectGatt(app, true, cb, BluetoothDevice.TRANSPORT_LE); } }, 2000);
        }
        @Override public void onServicesDiscovered(BluetoothGatt g, int status) {
            BluetoothGattService s = g.getService(SVC);
            BluetoothGattCharacteristic c = s == null ? null : s.getCharacteristic(HRM);
            if (c == null) { state = "none"; try { g.disconnect(); } catch (Exception ignored) {} return; }
            g.setCharacteristicNotification(c, true);
            BluetoothGattDescriptor dsc = c.getDescriptor(CCC);
            if (dsc != null) { dsc.setValue(BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE); g.writeDescriptor(dsc); }
            Store.prefs(app).edit().putString("hrdev", g.getDevice().getAddress()).apply();
            state = "on";
        }
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c) { read(c.getValue()); }
        @Override public void onCharacteristicChanged(BluetoothGatt g, BluetoothGattCharacteristic c, byte[] v) { read(v); }
    };

    private static void read(byte[] v) {
        if (v == null || v.length < 2) return;
        int b = (v[0] & 1) != 0 && v.length >= 3 ? ((v[1] & 0xff) | ((v[2] & 0xff) << 8)) : (v[1] & 0xff);
        if (b > 25 && b < 250) { bpm = b; at = System.currentTimeMillis(); state = "on"; }
    }
}
