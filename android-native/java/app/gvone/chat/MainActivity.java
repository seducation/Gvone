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
        String callId = intent.getStringExtra(GvoneBackgroundService.EXTRA_CALL_ID);
        if (callId == null || callId.trim().isEmpty()) {
            callId = intent.getStringExtra("callId");
        }
        String callAction = intent.getStringExtra(GvoneBackgroundService.EXTRA_CALL_ACTION);
        if (callAction == null || callAction.trim().isEmpty()) {
            callAction = intent.getStringExtra("callAction");
        }
        String safeConv = convId != null ? convId.trim() : "";
        String safeCallId = callId != null ? callId.trim() : "";
        String safeCallAction = callAction != null ? callAction.trim() : "";

        if (!safeCallAction.isEmpty() && ("answer".equals(safeCallAction) || "decline".equals(safeCallAction))) {
            GvoneBackgroundService.cancelCallNotification(this, safeCallId);
        }

        if (!safeConv.isEmpty() && notifyBridge != null) {
            notifyBridge.setPendingConversationId(safeConv);
        }
        if (!safeCallAction.isEmpty() && notifyBridge != null) {
            notifyBridge.setPendingCallAction(safeCallId, safeCallAction, safeConv);
        }

        if (getBridge() != null && getBridge().getWebView() != null) {
            final WebView webView = getBridge().getWebView();
            final StringBuilder scriptBuilder = new StringBuilder("(function(){try{");
            if (!safeConv.isEmpty()) {
                scriptBuilder.append("window.dispatchEvent(new CustomEvent('gvone:open-conversation',{detail:{conversationId:")
                        .append(JSONObject.quote(safeConv))
                        .append("}}));");
            }
            if (!safeCallAction.isEmpty()) {
                scriptBuilder.append("window.dispatchEvent(new CustomEvent('gvone:call-action',{detail:{callId:")
                        .append(JSONObject.quote(safeCallId))
                        .append(",action:")
                        .append(JSONObject.quote(safeCallAction))
                        .append(",conversationId:")
                        .append(JSONObject.quote(safeConv))
                        .append("}}));");
            }
            scriptBuilder.append("}catch(e){}})();");
            final String script = scriptBuilder.toString();
            if (!safeConv.isEmpty() || !safeCallAction.isEmpty()) {
                webView.post(() -> {
                    if (!isFinishing() && !isDestroyed()) {
                        webView.evaluateJavascript(script, null);
                    }
                });
            }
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
