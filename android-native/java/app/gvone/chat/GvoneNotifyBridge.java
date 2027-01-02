package app.gvone.chat;

import android.Manifest;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import androidx.core.content.ContextCompat;
import java.lang.ref.WeakReference;
import java.lang.reflect.Proxy;
import java.util.Locale;
import org.json.JSONObject;

/**
 * Narrowly scoped JavaScript bridge exposed as window.GvoneNotify.
 * Lets the web layer configure the native Android background message notifier,
 * report foreground/background transitions, mark seen message IDs, request
 * battery optimization exemption, and read pending conversation IDs from tapped
 * Android notifications.
 */
public class GvoneNotifyBridge {
    private static final String JS_INTERFACE_NAME = "GvoneNotify";
    private final Context appContext;
    private final WeakReference<WebView> webViewRef;
    private volatile String pendingConversationId = "";
    private volatile String pendingCallActionJson = "";

    public GvoneNotifyBridge(Context context, WebView webView) {
        this.appContext = context.getApplicationContext();
        this.webViewRef = new WeakReference<>(webView);
    }

    public static String interfaceName() {
        return JS_INTERFACE_NAME;
    }

    public void setPendingConversationId(String conversationId) {
        if (conversationId != null && !conversationId.trim().isEmpty()) {
            this.pendingConversationId = conversationId.trim();
        }
    }

    public void setPendingCallAction(String callId, String action, String conversationId) {
        if (action == null || action.trim().isEmpty()) return;
        try {
            JSONObject obj = new JSONObject();
            obj.put("callId", callId != null ? callId.trim() : "");
            obj.put("action", action.trim());
            obj.put("conversationId", conversationId != null ? conversationId.trim() : "");
            this.pendingCallActionJson = obj.toString();
        } catch (Exception ignored) {
            // Ignore
        }
    }

    @JavascriptInterface
    public void configure(String configJson) {
        runIfTrustedOrigin(() -> {
            GvoneBackgroundService.saveConfig(appContext, configJson);
            if (isFcmConfigured()) {
                String cachedToken = GvoneBackgroundService.getSavedFcmToken(appContext);
                if (cachedToken != null && !cachedToken.isEmpty()) {
                    GvoneBackgroundService.registerFcmTokenWithServerAsync(appContext, cachedToken);
                } else {
                    fetchFcmTokenAsync();
                }
            }
            if (GvoneBackgroundService.shouldRun(appContext)) {
                GvoneBackgroundService.startIfAllowed(appContext);
                if (!GvoneBackgroundService.isAppInForeground()) {
                    GvoneRestartReceiver.scheduleNext(appContext, 20_000L);
                    GvoneSyncJobService.schedule(appContext, 20_000L);
                }
            } else {
                GvoneRestartReceiver.cancel(appContext);
                GvoneSyncJobService.cancel(appContext);
                GvoneBackgroundService.stopServiceNow(appContext);
            }
        });
    }

    @JavascriptInterface
    public void setAppForeground(boolean inForeground) {
        runIfTrustedOrigin(() -> {
            GvoneBackgroundService.setAppForeground(inForeground);
            if (inForeground) {
                GvoneRestartReceiver.cancel(appContext);
                GvoneSyncJobService.cancel(appContext);
            } else if (GvoneBackgroundService.shouldRun(appContext)) {
                GvoneRestartReceiver.scheduleNext(appContext, 12_000L);
                GvoneSyncJobService.schedule(appContext, 15_000L);
                GvoneBackgroundService.startIfAllowed(appContext);
            }
        });
    }

    @JavascriptInterface
    public void markSeen(String messageId) {
        runIfTrustedOrigin(() -> GvoneBackgroundService.markMessageSeen(appContext, messageId));
    }

    @JavascriptInterface
    public String consumePendingConversationId() {
        String id = pendingConversationId;
        pendingConversationId = "";
        return id != null ? id : "";
    }

    @JavascriptInterface
    public String consumePendingCallAction() {
        String json = pendingCallActionJson;
        pendingCallActionJson = "";
        return json != null ? json : "";
    }

    @JavascriptInterface
    public void showNotification(
            String title,
            String body,
            String conversationId,
            boolean quiet,
            boolean vibrate
    ) {
        runIfTrustedOrigin(() ->
                GvoneBackgroundService.postMessageNotification(
                        appContext,
                        conversationId,
                        title,
                        body,
                        quiet,
                        vibrate
                )
        );
    }

    @JavascriptInterface
    public void showCallNotification(
            String callId,
            String conversationId,
            String callType,
            String title,
            String body
    ) {
        runIfTrustedOrigin(() ->
                GvoneBackgroundService.postCallNotification(
                        appContext,
                        callId,
                        conversationId,
                        callType,
                        title,
                        body
                )
        );
    }

    @JavascriptInterface
    public void cancelCallNotification(String callId) {
        runIfTrustedOrigin(() -> GvoneBackgroundService.cancelCallNotification(appContext, callId));
    }

    @JavascriptInterface
    public boolean areNotificationsEnabled() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                NotificationManager nm =
                        (NotificationManager) appContext.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null && !nm.areNotificationsEnabled()) {
                    return false;
                }
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                return ContextCompat.checkSelfPermission(
                        appContext,
                        Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED;
            }
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public boolean isIgnoringBatteryOptimizations() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try {
            PowerManager pm = (PowerManager) appContext.getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(appContext.getPackageName());
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public void requestIgnoreBatteryOptimizations() {
        runIfTrustedOrigin(() -> {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
            try {
                PowerManager pm = (PowerManager) appContext.getSystemService(Context.POWER_SERVICE);
                if (pm != null && pm.isIgnoringBatteryOptimizations(appContext.getPackageName())) {
                    openAppSettingsInternal();
                    return;
                }
                Intent intent = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                appContext.startActivity(intent);
            } catch (Exception ignored) {
                openAppSettingsInternal();
            }
        });
    }

    @JavascriptInterface
    public void openAppSettings() {
        runIfTrustedOrigin(this::openAppSettingsInternal);
    }

    private void openAppSettingsInternal() {
        try {
            Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
            intent.setData(Uri.parse("package:" + appContext.getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            appContext.startActivity(intent);
        } catch (Exception ignored) {
            // Ignore
        }
    }

    @JavascriptInterface
    public void stop() {
        runIfTrustedOrigin(() -> {
            GvoneRestartReceiver.cancel(appContext);
            GvoneSyncJobService.cancel(appContext);
            GvoneBackgroundService.clearConfig(appContext);
            GvoneBackgroundService.stopServiceNow(appContext);
        });
    }

    @JavascriptInterface
    public boolean isServiceRunning() {
        return GvoneBackgroundService.isRunning();
    }

    @JavascriptInterface
    public boolean isFcmConfigured() {
        try {
            Class.forName("com.google.firebase.messaging.FirebaseMessaging");
            Class.forName("app.gvone.chat.GvoneFirebaseMessagingService");
            return true;
        } catch (Throwable ignored) {
            return false;
        }
    }

    @JavascriptInterface
    public String getFcmToken() {
        String cached = GvoneBackgroundService.getSavedFcmToken(appContext);
        if (cached != null && !cached.isEmpty()) {
            return cached;
        }
        if (isFcmConfigured()) {
            fetchFcmTokenAsync();
        }
        return "";
    }

    @JavascriptInterface
    public void refreshFcmToken() {
        runIfTrustedOrigin(this::fetchFcmTokenAsync);
    }

    private void fetchFcmTokenAsync() {
        if (!isFcmConfigured()) return;
        try {
            Class<?> fmClass = Class.forName("com.google.firebase.messaging.FirebaseMessaging");
            Object fm = fmClass.getMethod("getInstance").invoke(null);
            Object task = fmClass.getMethod("getToken").invoke(fm);
            if (task == null) return;
            Class<?> listenerClass = Class.forName("com.google.android.gms.tasks.OnCompleteListener");
            Object proxy = Proxy.newProxyInstance(
                    listenerClass.getClassLoader(),
                    new Class<?>[] { listenerClass },
                    (obj, method, args) -> {
                        if ("onComplete".equals(method.getName()) && args != null && args.length == 1 && args[0] != null) {
                            try {
                                Object ok = args[0].getClass().getMethod("isSuccessful").invoke(args[0]);
                                if (Boolean.TRUE.equals(ok)) {
                                    Object res = args[0].getClass().getMethod("getResult").invoke(args[0]);
                                    if (res instanceof String) {
                                        String token = ((String) res).trim();
                                        if (!token.isEmpty()) {
                                            GvoneBackgroundService.saveFcmToken(appContext, token);
                                            GvoneBackgroundService.registerFcmTokenWithServerAsync(appContext, token);
                                            emitFcmTokenEvent(token);
                                        }
                                    }
                                }
                            } catch (Throwable ignored) {
                                // Ignore Firebase task reflection errors
                            }
                        }
                        return null;
                    }
            );
            task.getClass().getMethod("addOnCompleteListener", listenerClass).invoke(task, proxy);
        } catch (Throwable ignored) {
            // Firebase not configured in this build
        }
    }

    private void emitFcmTokenEvent(String token) {
        WebView webView = webViewRef.get();
        if (webView == null) return;
        final String quoted = JSONObject.quote(token);
        final String script =
                "(function(){try{" +
                "window.dispatchEvent(new CustomEvent('gvone:fcm-token',{detail:{token:" + quoted + "}}));" +
                "}catch(e){}})();";
        webView.post(() -> {
            try {
                if (isTrustedAppOrigin(webView.getUrl())) {
                    webView.evaluateJavascript(script, null);
                }
            } catch (Exception ignored) {
                // Ignore
            }
        });
    }

    private void runIfTrustedOrigin(Runnable action) {
        WebView webView = webViewRef.get();
        if (webView == null) return;
        webView.post(() -> {
            String url = webView.getUrl();
            if (isTrustedAppOrigin(url)) {
                action.run();
            }
        });
    }

    private static boolean isTrustedAppOrigin(String rawUrl) {
        if (rawUrl == null || rawUrl.isEmpty()) return false;
        try {
            Uri uri = Uri.parse(rawUrl);
            String scheme = uri.getScheme() != null ? uri.getScheme().toLowerCase(Locale.US) : "";
            String host = uri.getHost() != null ? uri.getHost().toLowerCase(Locale.US) : "";
            if ("capacitor".equals(scheme) && "localhost".equals(host)) {
                return true;
            }
            if (("https".equals(scheme) || "http".equals(scheme)) && "localhost".equals(host)) {
                return true;
            }
            return "file".equals(scheme) && rawUrl.startsWith("file:///android_asset/");
        } catch (Exception e) {
            return false;
        }
    }
}
