package app.gvone.chat;

import android.annotation.SuppressLint;
import android.content.Intent;
import android.os.Bundle;
import android.webkit.WebView;
import com.getcapacitor.BridgeActivity;
import org.json.JSONObject;

/**
 * Custom Capacitor BridgeActivity for Gvone.
 * Preserves all existing Capacitor plugins, navigation, and WebView behavior
 * while attaching the safe native GvoneUpdate and GvoneNotify JavaScript bridges.
 */
public class MainActivity extends BridgeActivity {
    private static final long AUTO_CHECK_DELAY_MS = 1800L;
    private UpdateManager updateManager;
    private GvoneNotifyBridge notifyBridge;

    @SuppressLint("AddJavascriptInterface")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        updateManager = new UpdateManager(this);
        GvoneBackgroundService.ensureChannels(this);
        GvoneBackgroundService.setAppForeground(true);

        if (getBridge() != null && getBridge().getWebView() != null) {
            final WebView webView = getBridge().getWebView();
            final GvoneUpdateBridge bridge = new GvoneUpdateBridge(updateManager, webView);
            webView.addJavascriptInterface(bridge, GvoneUpdateBridge.interfaceName());

            notifyBridge = new GvoneNotifyBridge(this, webView);
            webView.addJavascriptInterface(notifyBridge, GvoneNotifyBridge.interfaceName());
            handleNotificationIntent(getIntent());

            updateManager.setStatusListener(statusJson -> {
                if (isFinishing() || isDestroyed()) return;
                final String quotedJson = JSONObject.quote(statusJson);
                final String script =
                        "(function(){try{" +
                        "var d=JSON.parse(" + quotedJson + ");" +
                        "window.dispatchEvent(new CustomEvent('gvone:update-status',{detail:d}));" +
                        "}catch(e){}})();";
                webView.post(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        webView.evaluateJavascript(script, null);
                    }
                });
            });

            // Automatic non-blocking update check on app launch
            webView.postDelayed(() -> {
                if (!isFinishing() && !isDestroyed() && updateManager != null) {
                    updateManager.checkForUpdates(false);
                }
            }, AUTO_CHECK_DELAY_MS);
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        handleNotificationIntent(intent);
    }

    private void handleNotificationIntent(Intent intent) {
        if (intent == null) return;
        String convId = intent.getStringExtra(GvoneBackgroundService.EXTRA_CONVERSATION_ID);
        if (convId == null || convId.trim().isEmpty()) {
            convId = intent.getStringExtra("conversationId");
        }
        if (convId == null || convId.trim().isEmpty()) return;
        if (notifyBridge != null) {
            notifyBridge.setPendingConversationId(convId);
        }
        if (getBridge() != null && getBridge().getWebView() != null) {
            final WebView webView = getBridge().getWebView();
            final String quotedConv = JSONObject.quote(convId.trim());
            final String script =
                    "(function(){try{" +
                    "window.dispatchEvent(new CustomEvent('gvone:open-conversation',{detail:{conversationId:" + quotedConv + "}}));" +
                    "}catch(e){}})();";
            webView.post(() -> {
                if (!isFinishing() && !isDestroyed()) {
                    webView.evaluateJavascript(script, null);
                }
            });
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        GvoneBackgroundService.setAppForeground(true);
        GvoneRestartReceiver.cancel(this);
        GvoneSyncJobService.cancel(this);
        if (updateManager != null) {
            updateManager.onResume();
        }
    }

    @Override
    public void onPause() {
        GvoneBackgroundService.setAppForeground(false);
        if (GvoneBackgroundService.shouldRun(this)) {
            GvoneRestartReceiver.scheduleNext(this, 12_000L);
            GvoneSyncJobService.schedule(this, 15_000L);
            GvoneBackgroundService.startIfAllowed(this);
        }
        super.onPause();
    }

    @Override
    public void onDestroy() {
        if (updateManager != null) {
            updateManager.onDestroy();
            updateManager = null;
        }
        super.onDestroy();
    }
}
