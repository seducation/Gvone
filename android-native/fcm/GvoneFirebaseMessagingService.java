package app.gvone.chat;

import android.util.Log;
import androidx.annotation.NonNull;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;
import java.util.Map;

/**
 * Receives high-priority Firebase Cloud Messaging (FCM) data messages even
 * when Gvone has been swiped away from Recents or the device is in Doze mode.
 * This file is copied into the Android project only when google-services.json
 * is present during the APK build.
 */
public class GvoneFirebaseMessagingService extends FirebaseMessagingService {
    private static final String TAG = "GvoneFCM";

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        GvoneBackgroundService.saveFcmToken(getApplicationContext(), token);
        GvoneBackgroundService.registerFcmTokenWithServerAsync(getApplicationContext(), token);
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);
        Map<String, String> data = remoteMessage.getData();
        RemoteMessage.Notification notif = remoteMessage.getNotification();
        if ((data == null || data.isEmpty()) && notif == null) return;

        String kind = data != null ? safe(data.get("kind")) : "";
        if (kind.isEmpty()) kind = "message";
        String convId = data != null ? safe(data.get("conversationId")) : "";
        String msgId = data != null ? safe(data.get("messageId")) : "";
        String callId = data != null ? safe(data.get("callId")) : "";
        String callType = data != null ? safe(data.get("callType")) : "audio";
        String title = data != null ? safe(data.get("title")) : "";
        if (title.isEmpty() && notif != null) title = safe(notif.getTitle());
        String body = data != null ? safe(data.get("body")) : "";
        if (body.isEmpty() && notif != null) body = safe(notif.getBody());
        boolean force = data != null && "true".equalsIgnoreCase(safe(data.get("force")));

        // Skip showing a duplicate alert while the user is actively viewing the app
        if (GvoneBackgroundService.isAppInForeground()
                && !force
                && !"call".equals(kind)
                && !"call_ended".equals(kind)
                && !"missed_call".equals(kind)) {
            if (!msgId.isEmpty()) {
                GvoneBackgroundService.markMessageSeen(getApplicationContext(), msgId);
            }
            return;
        }

        try {
            if ("call_ended".equals(kind)) {
                GvoneBackgroundService.cancelCallNotification(getApplicationContext(), callId);
                return;
            }
            if ("missed_call".equals(kind)) {
                GvoneBackgroundService.postMissedCallNotification(
                        getApplicationContext(),
                        callId,
                        convId,
                        title.isEmpty() ? "Missed call" : title,
                        body.isEmpty() ? "Tap to return call" : body
                );
                return;
            }
            if ("call".equals(kind)) {
                GvoneBackgroundService.postCallNotification(
                        getApplicationContext(),
                        callId,
                        convId,
                        callType,
                        title.isEmpty() ? "Incoming call" : title,
                        body.isEmpty() ? "Tap to answer" : body
                );
                return;
            }
            if (!GvoneBackgroundService.shouldAlertForFcm(getApplicationContext(), convId, msgId, force)) {
                return;
            }
            boolean quiet = !force && GvoneBackgroundService.isQuietAlertNow(getApplicationContext());
            boolean vibrate = !quiet && GvoneBackgroundService.shouldVibrateAlert(getApplicationContext());
            String finalBody = GvoneBackgroundService.isPreviewsEnabled(getApplicationContext()) || force
                    ? (body.isEmpty() ? "New message" : body)
                    : "New message";
            GvoneBackgroundService.postMessageNotification(
                    getApplicationContext(),
                    convId,
                    title.isEmpty() ? "Gvone Chat" : title,
                    finalBody,
                    quiet,
                    vibrate
            );
        } catch (Exception e) {
            Log.w(TAG, "Failed to display FCM notification: " + e.getMessage());
        }
    }

    private static String safe(String val) {
        return val != null ? val.trim() : "";
    }
}
