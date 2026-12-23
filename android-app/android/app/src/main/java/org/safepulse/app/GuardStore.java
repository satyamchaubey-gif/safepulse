package org.safepulse.app;

import android.content.Context;
import android.content.SharedPreferences;

/**
 * Small settings store shared by the guard service and the plugin.
 * The web app hands over the server URL and sign-in tokens so the service
 * can raise an SOS and stream location even when the app is closed.
 */
final class GuardStore {
    private static final String PREFS = "safepulse_guard";

    private final SharedPreferences prefs;

    GuardStore(Context context) {
        prefs = context.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    String serverUrl() {
        String url = prefs.getString("server_url", "");
        if (url == null || url.trim().isEmpty()) url = "https://safepulse-server-n1cq.onrender.com";
        url = url.trim();
        while (url.endsWith("/")) url = url.substring(0, url.length() - 1);
        return url;
    }

    String accessToken() { return prefs.getString("access_token", ""); }
    String refreshToken() { return prefs.getString("refresh_token", ""); }

    boolean isSignedIn() {
        String t = accessToken();
        String r = refreshToken();
        return (t != null && !t.isEmpty() && !"cached_offline_session".equals(t)) || (r != null && !r.isEmpty());
    }

    void setAuth(String serverUrl, String accessToken, String refreshToken) {
        prefs.edit()
            .putString("server_url", serverUrl == null ? "" : serverUrl)
            .putString("access_token", accessToken == null ? "" : accessToken)
            .putString("refresh_token", refreshToken == null ? "" : refreshToken)
            .apply();
    }

    void setAccessToken(String token) { prefs.edit().putString("access_token", token == null ? "" : token).apply(); }

    boolean armed() { return prefs.getBoolean("armed", false); }
    void setArmed(boolean armed) { prefs.edit().putBoolean("armed", armed).apply(); }

    String sessionId() { return prefs.getString("session_id", ""); }
    void setSessionId(String id) { prefs.edit().putString("session_id", id == null ? "" : id).apply(); }

    long countdownEndsAt() { return prefs.getLong("countdown_ends_at", 0L); }
    void setCountdownEndsAt(long at) { prefs.edit().putLong("countdown_ends_at", at).apply(); }

    /** The last SOS raised by the power button, waiting for the web app to pick it up. */
    String pendingSos() { return prefs.getString("pending_sos", ""); }
    void setPendingSos(String json) { prefs.edit().putString("pending_sos", json == null ? "" : json).apply(); }

    void clearAll() { prefs.edit().clear().apply(); }
}
