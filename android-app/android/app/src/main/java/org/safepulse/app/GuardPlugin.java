package org.safepulse.app;

import android.Manifest;
import android.app.Activity;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import androidx.core.app.ActivityCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.lang.ref.WeakReference;

/** Bridge between the web app and GuardService. Available in JS as Capacitor.Plugins.SafePulseGuard. */
@CapacitorPlugin(name = "SafePulseGuard")
public class GuardPlugin extends Plugin {

    private static WeakReference<GuardPlugin> current = new WeakReference<>(null);

    @Override
    public void load() {
        current = new WeakReference<>(this);
    }

    /** Sends an event to the web app if it is running; kept until a listener picks it up. */
    static void emit(String event, JSObject data) {
        GuardPlugin p = current.get();
        if (p != null) {
            try { p.notifyListeners(event, data, true); } catch (Exception ignored) {}
        }
    }

    private GuardStore store() { return new GuardStore(getContext()); }

    @PluginMethod
    public void configure(PluginCall call) {
        GuardStore s = store();
        String access = call.getString("accessToken", "");
        String refresh = call.getString("refreshToken", "");
        s.setAuth(call.getString("serverUrl", ""), access, refresh);
        boolean signedOut = (access == null || access.isEmpty()) && (refresh == null || refresh.isEmpty());
        if (signedOut) {
            s.setArmed(false);
            s.setSessionId("");
            s.setPendingSos("");
            s.setCountdownEndsAt(0);
            getContext().stopService(new Intent(getContext(), GuardService.class));
        }
        call.resolve();
    }

    @PluginMethod
    public void setArmed(PluginCall call) {
        boolean armed = Boolean.TRUE.equals(call.getBoolean("armed", false));
        try {
            if (armed) {
                GuardService.send(getContext(), GuardService.ACTION_ARM, null);
            } else {
                store().setArmed(false);
                if (GuardService.isRunning()) GuardService.send(getContext(), GuardService.ACTION_DISARM, null);
            }
            call.resolve(state());
        } catch (Exception e) {
            call.reject("Couldn’t start protection: " + e.getMessage());
        }
    }

    @PluginMethod
    public void startTracking(PluginCall call) {
        String sessionId = call.getString("sessionId", "");
        if (sessionId == null || sessionId.isEmpty()) {
            call.reject("sessionId is required");
            return;
        }
        try {
            GuardService.send(getContext(), GuardService.ACTION_START_TRACKING, sessionId);
            call.resolve(state());
        } catch (Exception e) {
            call.reject("Couldn’t start background location: " + e.getMessage());
        }
    }

    @PluginMethod
    public void stopTracking(PluginCall call) {
        store().setSessionId("");
        store().setPendingSos("");
        try {
            if (GuardService.isRunning()) GuardService.send(getContext(), GuardService.ACTION_STOP_TRACKING, null);
        } catch (Exception ignored) {}
        call.resolve(state());
    }

    @PluginMethod
    public void cancelCountdown(PluginCall call) {
        try {
            if (GuardService.isRunning()) GuardService.send(getContext(), GuardService.ACTION_CANCEL_COUNTDOWN, null);
            else store().setCountdownEndsAt(0);
        } catch (Exception ignored) {}
        call.resolve();
    }

    @PluginMethod
    public void getState(PluginCall call) {
        call.resolve(state());
    }

    /** Returns the SOS raised by the power button (if any) and marks it as picked up. */
    @PluginMethod
    public void takePendingSos(PluginCall call) {
        GuardStore s = store();
        JSObject out = new JSObject();
        out.put("sessionId", s.sessionId());
        out.put("response", s.pendingSos());
        s.setPendingSos("");
        call.resolve(out);
    }

    @PluginMethod
    public void getSetupStatus(PluginCall call) {
        Context c = getContext();
        JSObject out = new JSObject();
        out.put("notifications", NotificationManagerCompat.from(c).areNotificationsEnabled());
        boolean fullScreen = true;
        if (Build.VERSION.SDK_INT >= 34) {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            fullScreen = nm != null && nm.canUseFullScreenIntent();
        }
        out.put("fullScreen", fullScreen);
        PowerManager pm = (PowerManager) c.getSystemService(Context.POWER_SERVICE);
        out.put("battery", pm != null && pm.isIgnoringBatteryOptimizations(c.getPackageName()));
        out.put("location", granted(Manifest.permission.ACCESS_FINE_LOCATION) || granted(Manifest.permission.ACCESS_COARSE_LOCATION));
        out.put("backgroundLocation", Build.VERSION.SDK_INT < 29 || granted(Manifest.permission.ACCESS_BACKGROUND_LOCATION));
        out.put("manufacturer", Build.MANUFACTURER == null ? "" : Build.MANUFACTURER);
        call.resolve(out);
    }

    @PluginMethod
    public void requestNotifications(PluginCall call) {
        Activity a = getActivity();
        if (Build.VERSION.SDK_INT >= 33 && a != null && !granted(Manifest.permission.POST_NOTIFICATIONS)) {
            ActivityCompat.requestPermissions(a, new String[] { Manifest.permission.POST_NOTIFICATIONS }, 4201);
        }
        call.resolve();
    }

    @PluginMethod
    public void openSetting(PluginCall call) {
        String which = call.getString("which", "app");
        Context c = getContext();
        String pkg = c.getPackageName();
        Intent i;
        if ("notifications".equals(which)) {
            i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, pkg);
        } else if ("fullScreen".equals(which) && Build.VERSION.SDK_INT >= 34) {
            i = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT, Uri.parse("package:" + pkg));
        } else if ("battery".equals(which)) {
            i = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
        } else {
            i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            c.startActivity(i);
        } catch (Exception e) {
            Intent fallback = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg));
            fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            try { c.startActivity(fallback); } catch (Exception ignored) {}
        }
        call.resolve();
    }

    /** Stops showing the app over the lock screen once the SOS screen is no longer needed. */
    @PluginMethod
    public void releaseLockScreen(PluginCall call) {
        Activity a = getActivity();
        if (a instanceof MainActivity) {
            a.runOnUiThread(() -> ((MainActivity) a).setShownOverLockScreen(false));
        }
        call.resolve();
    }

    private boolean granted(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission) == PackageManager.PERMISSION_GRANTED;
    }

    private JSObject state() {
        GuardStore s = store();
        JSObject out = new JSObject();
        out.put("armed", s.armed());
        out.put("running", GuardService.isRunning());
        out.put("sessionId", s.sessionId());
        out.put("countdownEndsAt", s.countdownEndsAt());
        out.put("hasPendingSos", !s.pendingSos().isEmpty());
        out.put("presses", GuardService.PRESSES_NEEDED);
        out.put("countdownSeconds", GuardService.COUNTDOWN_SECONDS);
        return out;
    }
}
