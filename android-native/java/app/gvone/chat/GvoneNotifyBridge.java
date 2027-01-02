package app.gvone.chat;

import android.annotation.SuppressLint;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.lang.ref.WeakReference;
import java.util.Locale;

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

    @JavascriptInterface
    public void configure(String configJson) {
        runIfTrustedOrigin(() -> {
            GvoneBackgroundService.saveConfig(appContext, configJson);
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
    public boolean isIgnoringBatteryOptimizations() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return true;
        try {
            PowerManager pm = (PowerManager) appContext.getSystemService(Context.POWER_SERVICE);
            return pm != null && pm.isIgnoringBatteryOptimizations(appContext.getPackageName());
        } catch (Exception e) {
            return false;
        }
    }

    @SuppressLint("BatteryLife")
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
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + appContext.getPackageName()));
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                appContext.startActivity(intent);
            } catch (Exception e) {
                try {
                    Intent fallback = new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                    fallback.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    appContext.startActivity(fallback);
                } catch (Exception ignored) {
                    openAppSettingsInternal();
                }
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
