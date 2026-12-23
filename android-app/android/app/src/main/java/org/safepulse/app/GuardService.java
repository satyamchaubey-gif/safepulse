package org.safepulse.app;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.os.BatteryManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.SystemClock;
import android.os.VibrationEffect;
import android.os.Vibrator;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import org.json.JSONObject;

/**
 * Keeps SafePulse working while the phone is locked or the app is closed.
 *
 * Armed: counts power-button presses (each press turns the screen on or off).
 * Four presses within three seconds starts an eight-second countdown on the
 * lock screen. If it isn't cancelled, the service raises the SOS itself.
 *
 * Tracking: while an SOS is on, the service streams GPS location to the server
 * every few seconds, screen on or off.
 */
public class GuardService extends Service {

    static final String ACTION_ARM = "org.safepulse.app.guard.ARM";
    static final String ACTION_DISARM = "org.safepulse.app.guard.DISARM";
    static final String ACTION_CANCEL_COUNTDOWN = "org.safepulse.app.guard.CANCEL";
    static final String ACTION_START_TRACKING = "org.safepulse.app.guard.START_TRACKING";
    static final String ACTION_STOP_TRACKING = "org.safepulse.app.guard.STOP_TRACKING";
    static final String EXTRA_SESSION_ID = "session_id";
    static final String EXTRA_FROM_ALERT = "safepulse_sos_alert";

    static final int PRESSES_NEEDED = 4;
    static final long PRESS_WINDOW_MS = 3000;
    static final int COUNTDOWN_SECONDS = 8;

    private static final String CHANNEL_GUARD = "safepulse_guard";
    private static final String CHANNEL_ALERT = "safepulse_sos_alert";
    private static final int NOTIF_ONGOING = 4101;
    private static final int NOTIF_ALERT = 4102;
    private static final long POST_EVERY_MS = 4000;
    private static final long HEARTBEAT_MS = 15000;

    private static volatile boolean running = false;

    private GuardStore store;
    private Handler main;
    private HandlerThread netThread;
    private Handler net;
    private LocationManager locationManager;
    private PowerManager.WakeLock wakeLock;

    private final ArrayDeque<Long> screenEvents = new ArrayDeque<>();
    private boolean screenReceiverOn = false;
    private boolean locationOn = false;
    private boolean sending = false;
    private Location lastFix;
    private long lastPostAt = 0;

    static boolean isRunning() { return running; }

    static void send(Context context, String action, String sessionId) {
        Intent i = new Intent(context, GuardService.class).setAction(action);
        if (sessionId != null) i.putExtra(EXTRA_SESSION_ID, sessionId);
        ContextCompat.startForegroundService(context, i);
    }

    // ---------------------------------------------------------------- lifecycle

    @Override
    public void onCreate() {
        super.onCreate();
        running = true;
        store = new GuardStore(this);
        main = new Handler(Looper.getMainLooper());
        netThread = new HandlerThread("safepulse-guard-net");
        netThread.start();
        net = new Handler(netThread.getLooper());
        locationManager = (LocationManager) getSystemService(Context.LOCATION_SERVICE);
        createChannels();
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!goForeground()) {
            stopSelf();
            return START_NOT_STICKY;
        }

        String action = intent == null ? null : intent.getAction();
        if (ACTION_ARM.equals(action)) {
            store.setArmed(true);
        } else if (ACTION_DISARM.equals(action)) {
            store.setArmed(false);
        } else if (ACTION_CANCEL_COUNTDOWN.equals(action)) {
            cancelCountdown();
        } else if (ACTION_START_TRACKING.equals(action)) {
            String id = intent.getStringExtra(EXTRA_SESSION_ID);
            if (id != null && !id.isEmpty()) store.setSessionId(id);
        } else if (ACTION_STOP_TRACKING.equals(action)) {
            store.setSessionId("");
            store.setPendingSos("");
            main.removeCallbacks(heartbeat);
            notificationManager().cancel(NOTIF_ALERT);
            if (store.countdownEndsAt() == 0 && !sending) releaseWakeLock();
        }

        // Bring every part in line with what is stored (also covers a restart by Android).
        if (store.armed() && store.isSignedIn()) startScreenWatch(); else stopScreenWatch();
        if (!store.sessionId().isEmpty()) startTracking(); else if (store.countdownEndsAt() == 0) stopLocation();
        resumeCountdownIfNeeded();

        if (!store.armed() && store.sessionId().isEmpty() && store.countdownEndsAt() == 0 && !sending) {
            stopSelf();
            return START_NOT_STICKY;
        }
        refreshOngoing();
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        stopScreenWatch();
        stopLocation();
        main.removeCallbacksAndMessages(null);
        releaseWakeLock();
        netThread.quitSafely();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }

    private boolean goForeground() {
        Notification n = buildOngoing();
        try {
            if (Build.VERSION.SDK_INT >= 29) {
                int type = 0;
                if (hasLocationPermission()) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION;
                if (Build.VERSION.SDK_INT >= 34) type |= ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE;
                startForeground(NOTIF_ONGOING, n, type);
            } else {
                startForeground(NOTIF_ONGOING, n);
            }
            return true;
        } catch (Exception first) {
            // Android may refuse location access when the service restarts in the background.
            // Keep the power-button watch alive without it.
            try {
                if (Build.VERSION.SDK_INT >= 34) {
                    startForeground(NOTIF_ONGOING, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
                    return true;
                }
            } catch (Exception ignored) {}
            return false;
        }
    }

    // ------------------------------------------------------------ power button

    private final BroadcastReceiver screenReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            onScreenToggled();
        }
    };

    private void startScreenWatch() {
        if (screenReceiverOn) return;
        IntentFilter filter = new IntentFilter();
        filter.addAction(Intent.ACTION_SCREEN_ON);
        filter.addAction(Intent.ACTION_SCREEN_OFF);
        registerReceiver(screenReceiver, filter);
        screenReceiverOn = true;
    }

    private void stopScreenWatch() {
        if (!screenReceiverOn) return;
        try { unregisterReceiver(screenReceiver); } catch (Exception ignored) {}
        screenReceiverOn = false;
        screenEvents.clear();
    }

    private void onScreenToggled() {
        long now = SystemClock.elapsedRealtime();
        screenEvents.addLast(now);
        while (!screenEvents.isEmpty() && now - screenEvents.peekFirst() > PRESS_WINDOW_MS) screenEvents.pollFirst();
        if (screenEvents.size() < PRESSES_NEEDED) return;
        screenEvents.clear();

        if (!store.isSignedIn()) return;
        if (store.countdownEndsAt() != 0 || !store.sessionId().isEmpty() || sending) {
            vibrate(new long[] { 0, 120 });
            return;
        }
        startCountdown();
    }

    // --------------------------------------------------------------- countdown

    private final Runnable tick = new Runnable() {
        @Override
        public void run() {
            long ends = store.countdownEndsAt();
            if (ends == 0) return;
            long left = ends - System.currentTimeMillis();
            if (left <= 0) {
                store.setCountdownEndsAt(0);
                raiseSos();
                return;
            }
            int seconds = (int) Math.ceil(left / 1000.0);
            showAlert("SOS in " + seconds + "s", "Tap Cancel if this was a mistake.", true, true);
            main.postDelayed(this, 1000);
        }
    };

    private void startCountdown() {
        long ends = System.currentTimeMillis() + COUNTDOWN_SECONDS * 1000L;
        store.setCountdownEndsAt(ends);
        acquireWakeLock(10 * 60 * 1000L);
        startLocation(); // warm up GPS while the countdown runs
        vibrate(new long[] { 0, 400, 150, 400 });
        JSObject data = new JSObject();
        data.put("endsAt", ends);
        data.put("seconds", COUNTDOWN_SECONDS);
        GuardPlugin.emit("countdown", data);
        main.removeCallbacks(tick);
        main.post(tick);
        refreshOngoing();
    }

    private void resumeCountdownIfNeeded() {
        if (store.countdownEndsAt() == 0) return;
        startLocation();
        main.removeCallbacks(tick);
        main.post(tick);
    }

    private void cancelCountdown() {
        if (store.countdownEndsAt() == 0) return;
        store.setCountdownEndsAt(0);
        main.removeCallbacks(tick);
        notificationManager().cancel(NOTIF_ALERT);
        if (store.sessionId().isEmpty()) {
            stopLocation();
            releaseWakeLock();
        }
        vibrate(new long[] { 0, 80 });
        GuardPlugin.emit("countdownCancelled", new JSObject());
    }

    // --------------------------------------------------------------- raise SOS

    private void raiseSos() {
        sending = true;
        showAlert("Sending SOS…", "Getting your location to your circle.", false, true);
        net.post(() -> {
            String error = null;
            try {
                Location fix = bestLocation();
                JSONObject body = new JSONObject();
                body.put("emergencyType", "RAPID_PANIC_SOS");
                if (fix != null) {
                    body.put("latitude", fix.getLatitude());
                    body.put("longitude", fix.getLongitude());
                    body.put("accuracy", Math.round(fix.getAccuracy()));
                }
                int battery = batteryLevel();
                if (battery >= 0) body.put("batteryLevel", battery);

                HttpResult res = postJson("/api/emergency/instant-sos", body);
                if (res.code >= 200 && res.code < 300) {
                    JSONObject json = new JSONObject(res.body);
                    String sessionId = json.optString("sessionId", "");
                    if (sessionId.isEmpty()) throw new IllegalStateException("no session");
                    store.setSessionId(sessionId);
                    store.setPendingSos(res.body);
                } else if (res.code == 401) {
                    error = "signed_out";
                } else {
                    error = "server_" + res.code;
                }
            } catch (Exception e) {
                error = "offline";
            }
            final String failure = error;
            main.post(() -> onSosResult(failure));
        });
    }

    private void onSosResult(String failure) {
        sending = false;
        if (failure == null) {
            vibrate(new long[] { 0, 700 });
            showAlert("SOS is on", "Open SafePulse to send WhatsApp alerts to your circle.", false, true);
            JSObject data = new JSObject();
            data.put("sessionId", store.sessionId());
            data.put("response", store.pendingSos());
            GuardPlugin.emit("sosActivated", data);
            startTracking();
        } else {
            vibrate(new long[] { 0, 200, 100, 200, 100, 200 });
            String text = "signed_out".equals(failure)
                ? "Open SafePulse and sign in again, then send your SOS."
                : "Couldn’t reach SafePulse. Open the app to alert your circle, or call 112.";
            showAlert("SOS not sent", text, false, true);
            // Leave a note so the app falls back to WhatsApp when it is opened.
            try {
                JSONObject note = new JSONObject();
                note.put("failed", failure);
                note.put("at", System.currentTimeMillis());
                store.setPendingSos(note.toString());
            } catch (Exception ignored) {}
            JSObject data = new JSObject();
            data.put("reason", failure);
            GuardPlugin.emit("sosFailed", data);
            if (store.sessionId().isEmpty()) {
                stopLocation();
                releaseWakeLock();
            }
        }
        refreshOngoing();
    }

    // ---------------------------------------------------------------- tracking

    private final Runnable heartbeat = new Runnable() {
        @Override
        public void run() {
            if (store.sessionId().isEmpty()) return;
            Location fix = lastFix != null ? lastFix : bestLocation();
            if (fix != null) postLocation(fix, true);
            main.postDelayed(this, HEARTBEAT_MS);
        }
    };

    private void startTracking() {
        acquireWakeLock(6 * 60 * 60 * 1000L);
        startLocation();
        main.removeCallbacks(heartbeat);
        main.postDelayed(heartbeat, HEARTBEAT_MS);
    }

    private void stopTrackingBecauseEnded() {
        store.setSessionId("");
        store.setPendingSos("");
        main.removeCallbacks(heartbeat);
        notificationManager().cancel(NOTIF_ALERT);
        if (store.countdownEndsAt() == 0) stopLocation();
        releaseWakeLock();
        GuardPlugin.emit("trackingStopped", new JSObject());
        if (!store.armed()) stopSelf(); else refreshOngoing();
    }

    private final LocationListener locationListener = new LocationListener() {
        @Override
        public void onLocationChanged(Location location) {
            if (location == null) return;
            if (lastFix == null || isBetter(location, lastFix)) lastFix = location;
            if (!store.sessionId().isEmpty()) postLocation(lastFix, false);
        }

        // Older Android versions need these three implemented.
        @Override public void onStatusChanged(String provider, int status, Bundle extras) {}
        @Override public void onProviderEnabled(String provider) {}
        @Override public void onProviderDisabled(String provider) {}
    };

    private void startLocation() {
        if (locationOn || locationManager == null || !hasLocationPermission()) return;
        try {
            if (locationManager.isProviderEnabled(LocationManager.GPS_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.GPS_PROVIDER, 3000, 0, locationListener, Looper.getMainLooper());
            }
            if (locationManager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)) {
                locationManager.requestLocationUpdates(LocationManager.NETWORK_PROVIDER, 5000, 0, locationListener, Looper.getMainLooper());
            }
            locationOn = true;
        } catch (SecurityException ignored) {}
    }

    private void stopLocation() {
        if (!locationOn || locationManager == null) return;
        try { locationManager.removeUpdates(locationListener); } catch (Exception ignored) {}
        locationOn = false;
    }

    private void postLocation(Location fix, boolean force) {
        long now = SystemClock.elapsedRealtime();
        if (!force && now - lastPostAt < POST_EVERY_MS) return;
        lastPostAt = now;
        final String sessionId = store.sessionId();
        final double lat = fix.getLatitude();
        final double lng = fix.getLongitude();
        final float acc = fix.getAccuracy();
        final boolean hasSpeed = fix.hasSpeed();
        final float speed = fix.getSpeed();
        final boolean hasBearing = fix.hasBearing();
        final float bearing = fix.getBearing();
        net.post(() -> {
            try {
                JSONObject body = new JSONObject();
                body.put("sessionId", sessionId);
                body.put("latitude", lat);
                body.put("longitude", lng);
                body.put("accuracy", Math.round(acc));
                if (hasSpeed) body.put("speed", speed);
                if (hasBearing) body.put("heading", bearing);
                int battery = batteryLevel();
                if (battery >= 0) body.put("batteryLevel", battery);
                HttpResult res = postJson("/api/emergency/location", body);
                // 404 or 409: the SOS was turned off somewhere else, so stop sharing.
                if (res.code == 404 || res.code == 409) {
                    main.post(() -> {
                        if (sessionId.equals(store.sessionId())) stopTrackingBecauseEnded();
                    });
                }
            } catch (Exception ignored) {
                // No signal right now; the next fix will try again.
            }
        });
    }

    private Location bestLocation() {
        Location best = lastFix;
        if (locationManager == null || !hasLocationPermission()) return best;
        String[] providers = { LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER };
        for (String p : providers) {
            try {
                Location l = locationManager.getLastKnownLocation(p);
                if (l != null && (best == null || isBetter(l, best))) best = l;
            } catch (Exception ignored) {}
        }
        return best;
    }

    private static boolean isBetter(Location candidate, Location current) {
        long ageDiff = candidate.getTime() - current.getTime();
        if (ageDiff > 30000) return true;
        if (ageDiff < -30000) return false;
        return candidate.getAccuracy() <= current.getAccuracy() || ageDiff > 0;
    }

    // ------------------------------------------------------------------ network

    private static final class HttpResult {
        final int code;
        final String body;
        HttpResult(int code, String body) { this.code = code; this.body = body; }
    }

    private HttpResult postJson(String path, JSONObject body) throws Exception {
        HttpResult res = rawPost(path, body.toString(), store.accessToken());
        if (res.code == 401 && refreshAccessToken()) {
            res = rawPost(path, body.toString(), store.accessToken());
        }
        return res;
    }

    private boolean refreshAccessToken() {
        String rt = store.refreshToken();
        if (rt == null || rt.isEmpty()) return false;
        try {
            JSONObject body = new JSONObject();
            body.put("refreshToken", rt);
            HttpResult res = rawPost("/api/auth/refresh", body.toString(), null);
            if (res.code < 200 || res.code >= 300) return false;
            String token = new JSONObject(res.body).optString("accessToken", "");
            if (token.isEmpty()) return false;
            store.setAccessToken(token);
            JSObject data = new JSObject();
            data.put("accessToken", token);
            GuardPlugin.emit("tokenRefreshed", data);
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    private HttpResult rawPost(String path, String json, String token) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(store.serverUrl() + path).openConnection();
        try {
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(20000);
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json");
            if (token != null && !token.isEmpty()) conn.setRequestProperty("Authorization", "Bearer " + token);
            try (OutputStream out = conn.getOutputStream()) {
                out.write(json.getBytes(StandardCharsets.UTF_8));
            }
            int code = conn.getResponseCode();
            InputStream in = code >= 400 ? conn.getErrorStream() : conn.getInputStream();
            StringBuilder sb = new StringBuilder();
            if (in != null) {
                try (BufferedReader r = new BufferedReader(new InputStreamReader(in, StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = r.readLine()) != null) sb.append(line);
                }
            }
            return new HttpResult(code, sb.toString());
        } finally {
            conn.disconnect();
        }
    }

    // ------------------------------------------------------------ notifications

    private NotificationManager notificationManager() {
        return (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
    }

    private void createChannels() {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = notificationManager();
        NotificationChannel guard = new NotificationChannel(CHANNEL_GUARD, "Protection status", NotificationManager.IMPORTANCE_LOW);
        guard.setDescription("Shows while power-button SOS or live location is on.");
        guard.setShowBadge(false);
        nm.createNotificationChannel(guard);

        NotificationChannel alert = new NotificationChannel(CHANNEL_ALERT, "SOS alerts", NotificationManager.IMPORTANCE_HIGH);
        alert.setDescription("The SOS countdown and SOS status.");
        alert.enableVibration(true);
        alert.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        alert.setBypassDnd(true);
        nm.createNotificationChannel(alert);
    }

    private PendingIntent openAppIntent(boolean fromAlert, int requestCode) {
        Intent open = new Intent(this, MainActivity.class)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (fromAlert) open.putExtra(EXTRA_FROM_ALERT, true);
        return PendingIntent.getActivity(this, requestCode, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private Notification buildOngoing() {
        String title;
        String text;
        if (store != null && !store.sessionId().isEmpty()) {
            title = "SOS is on";
            text = "Sharing your live location with your circle.";
        } else if (store != null && store.countdownEndsAt() != 0) {
            title = "SOS countdown";
            text = "Tap Cancel on the alert if this was a mistake.";
        } else {
            title = "Protection on";
            text = "Press the power button 4 times quickly to send an SOS.";
        }
        return new NotificationCompat.Builder(this, CHANNEL_GUARD)
            .setSmallIcon(R.drawable.ic_stat_safepulse)
            .setContentTitle(title)
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentIntent(openAppIntent(false, 10))
            .build();
    }

    private void refreshOngoing() {
        try { notificationManager().notify(NOTIF_ONGOING, buildOngoing()); } catch (Exception ignored) {}
    }

    private void showAlert(String title, String text, boolean withCancel, boolean fullScreen) {
        PendingIntent open = openAppIntent(true, 11);
        NotificationCompat.Builder b = new NotificationCompat.Builder(this, CHANNEL_ALERT)
            .setSmallIcon(R.drawable.ic_stat_safepulse)
            .setContentTitle(title)
            .setContentText(text)
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOnlyAlertOnce(true)
            .setAutoCancel(!withCancel)
            .setOngoing(withCancel)
            .setContentIntent(open);
        if (fullScreen) b.setFullScreenIntent(open, true);
        if (withCancel) {
            Intent cancel = new Intent(this, GuardService.class).setAction(ACTION_CANCEL_COUNTDOWN);
            PendingIntent cancelPi = PendingIntent.getService(this, 12, cancel, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
            b.addAction(0, "Cancel SOS", cancelPi);
        }
        try { notificationManager().notify(NOTIF_ALERT, b.build()); } catch (Exception ignored) {}
    }

    // ------------------------------------------------------------------ helpers

    private boolean hasLocationPermission() {
        return ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED
            || ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED;
    }

    private int batteryLevel() {
        try {
            BatteryManager bm = (BatteryManager) getSystemService(Context.BATTERY_SERVICE);
            int cap = bm == null ? -1 : bm.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
            return cap >= 0 && cap <= 100 ? cap : -1;
        } catch (Exception e) {
            return -1;
        }
    }

    private void vibrate(long[] pattern) {
        try {
            Vibrator v = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (v != null && v.hasVibrator()) v.vibrate(VibrationEffect.createWaveform(pattern, -1));
        } catch (Exception ignored) {}
    }

    private void acquireWakeLock(long timeoutMs) {
        try {
            if (wakeLock == null) {
                PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "SafePulse:guard");
                wakeLock.setReferenceCounted(false);
            }
            wakeLock.acquire(timeoutMs);
        } catch (Exception ignored) {}
    }

    private void releaseWakeLock() {
        try { if (wakeLock != null && wakeLock.isHeld()) wakeLock.release(); } catch (Exception ignored) {}
    }
}
