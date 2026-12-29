package app.gvone.chat;

import android.net.Uri;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;
import java.lang.ref.WeakReference;
import java.util.Locale;

/**
 * Narrowly scoped JavaScript bridge exposed as window.GvoneUpdate.
 *
 * Exposes ONLY the four safe update methods required by the frontend:
 *  - checkForUpdates()
 *  - downloadUpdate()
 *  - getUpdateStatus()
 *  - installUpdate()
 *
 * Mutating calls validate that the WebView is currently on a trusted local
 * Capacitor origin so third-party pages cannot trigger downloads or installs.
 */
public class GvoneUpdateBridge {
    private static final String JS_INTERFACE_NAME = "GvoneUpdate";
    private final UpdateManager updateManager;
    private final WeakReference<WebView> webViewRef;

    public GvoneUpdateBridge(UpdateManager updateManager, WebView webView) {
        this.updateManager = updateManager;
        this.webViewRef = new WeakReference<>(webView);
    }

    public static String interfaceName() {
        return JS_INTERFACE_NAME;
    }

    @JavascriptInterface
    public String checkForUpdates() {
        runIfTrustedOrigin(() -> updateManager.checkForUpdates(true));
        return updateManager.getStatusJson();
    }

    @JavascriptInterface
    public String downloadUpdate() {
        runIfTrustedOrigin(updateManager::downloadUpdate);
        return updateManager.getStatusJson();
    }

    @JavascriptInterface
    public String getUpdateStatus() {
        return updateManager.getStatusJson();
    }

    @JavascriptInterface
    public String installUpdate() {
        runIfTrustedOrigin(updateManager::installUpdate);
        return updateManager.getStatusJson();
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
