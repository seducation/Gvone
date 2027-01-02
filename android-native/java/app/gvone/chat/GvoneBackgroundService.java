package app.gvone.chat;

import android.Manifest;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.Color;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.util.Log;
import android.webkit.CookieManager;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Lightweight background message sync service for the Gvone Android APK.
 * Polls Appwrite REST API while the app is backgrounded or the screen is off
 * so incoming messages from other devices always appear in the Android
 * notification panel without requiring Firebase/FCM.
 */
public class GvoneBackgroundService extends Service {
    private static final String TAG = "GvoneBgNotify";
    public static final String EXTRA_CONVERSATION_ID = "gvone_conversation_id";
    public static final String EXTRA_CALL_ID = "gvone_call_id";
    public static final String EXTRA_CALL_ACTION = "gvone_call_action";
    public static final String EXTRA_CALL_TYPE = "gvone_call_type";
    public static final String ACTION_START = "app.gvone.chat.action.START_BG_NOTIFY";
    public static final String ACTION_STOP = "app.gvone.chat.action.STOP_BG_NOTIFY";
    public static final String ACTION_DECLINE_CALL = "app.gvone.chat.action.DECLINE_CALL";

    private static final String PREFS_NAME = "gvone_bg_notify_prefs";
    private static final String KEY_LAST_CALL_NOTIF_ID = "lastCallNotifId";
    private static final String CHANNEL_BG_SYNC_OLD = "gvone_bg_sync";
    private static final String CHANNEL_BG_SYNC = "gvone_bg_sync_v2";
    private static final String CHANNEL_MESSAGES = "gvone_messages";
    private static final String CHANNEL_QUIET_MESSAGES = "gvone_messages_quiet";
    private static final String CHANNEL_CALLS_MISSED = "gvone_calls";
    private static final String CHANNEL_CALLS_RINGING = "gvone_calls_ringing_v2";
    private static final int FG_NOTIFICATION_ID = 900001;
    private static final long POLL_INTERVAL_MS = 10_000L;
    private static final long CALL_RING_TIMEOUT_MS = 55_000L;
    private static final int MAX_SEEN_IDS = 300;
    private static final String INTERNAL_CALL_CONV = "rtc_call_signal";
    private static final String INTERNAL_POSTS_CONV = "profile_posts";
    private static final String INTERNAL_STATUSES_CONV = "user_statuses";

    private static volatile boolean serviceRunning = false;
    private static volatile boolean appInForeground = false;
    private static final Object POLL_LOCK = new Object();

    private final Handler mainHandler = new Handler(Looper.getMainLooper());
    private final ExecutorService executor = Executors.newSingleThreadExecutor();
    private volatile boolean pollInFlight = false;
    private volatile boolean destroyed = false;

    private final Runnable pollRunnable = new Runnable() {
        @Override
        public void run() {
            if (destroyed) return;
            if (!appInForeground && shouldRun(GvoneBackgroundService.this)) {
                triggerPollAsync();
            }
            mainHandler.postDelayed(this, POLL_INTERVAL_MS);
        }
    };

    public static boolean isRunning() {
        return serviceRunning;
    }

    public static boolean isAppInForeground() {
        return appInForeground;
    }

    public static void setAppForeground(boolean inForeground) {
        appInForeground = inForeground;
    }

    public static void saveConfig(Context context, String rawJson) {
        if (context == null || rawJson == null || rawJson.isEmpty()) return;
        try {
            JSONObject obj = new JSONObject(rawJson);
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            SharedPreferences.Editor ed = prefs.edit();
            putIfPresent(ed, obj, "endpoint");
            putIfPresent(ed, obj, "projectId");
            putIfPresent(ed, obj, "databaseId");
            putIfPresent(ed, obj, "conversationsCollectionId");
            putIfPresent(ed, obj, "messagesCollectionId");
            putIfPresent(ed, obj, "profilesCollectionId");
            putIfPresent(ed, obj, "userId");
            if (obj.has("cookieFallback")) {
                String cf = obj.optString("cookieFallback", "").trim();
                if (!cf.isEmpty()) {
                    ed.putString("cookieFallback", cf);
                }
            }
            putIfPresent(ed, obj, "quietHoursStart");
            putIfPresent(ed, obj, "quietHoursEnd");
            if (obj.has("pushApiUrl")) {
                String apiUrl = trimTrailingSlash(obj.optString("pushApiUrl", ""));
                if (!apiUrl.isEmpty() && apiUrl.startsWith("https://")) {
                    ed.putString("pushApiUrl", apiUrl);
                }
            }

            if (!prefs.contains("configuredAtMs")) {
                ed.putLong("configuredAtMs", System.currentTimeMillis());
            }
            if (obj.has("useTablesApi")) ed.putBoolean("useTablesApi", obj.optBoolean("useTablesApi", true));
            if (obj.has("enabled")) ed.putBoolean("enabled", obj.optBoolean("enabled", true));
            if (obj.has("previews")) ed.putBoolean("previews", obj.optBoolean("previews", true));
            if (obj.has("sound")) ed.putBoolean("sound", obj.optBoolean("sound", true));
            if (obj.has("vibration")) ed.putBoolean("vibration", obj.optBoolean("vibration", true));
            if (obj.has("headsUp")) ed.putBoolean("headsUp", obj.optBoolean("headsUp", true));
            if (obj.has("quietHoursEnabled")) {
                ed.putBoolean("quietHoursEnabled", obj.optBoolean("quietHoursEnabled", false));
            }
            if (obj.has("mutedIds")) {
                JSONArray muted = obj.optJSONArray("mutedIds");
                Set<String> set = new HashSet<>();
                if (muted != null) {
                    for (int i = 0; i < muted.length(); i++) {
                        String id = muted.optString(i, "").trim();
                        if (!id.isEmpty()) set.add(id);
                    }
                }
                ed.putStringSet("mutedIds", set);
            }
            if (obj.has("seenMessageIds")) {
                JSONArray seenArr = obj.optJSONArray("seenMessageIds");
                if (seenArr != null && seenArr.length() > 0) {
                    LinkedHashSet<String> merged = loadSeenSet(prefs);
                    for (int i = 0; i < seenArr.length(); i++) {
                        String id = seenArr.optString(i, "").trim();
                        if (!id.isEmpty()) merged.add(id);
                    }
                    ed.putString("seenMessageIdsCsv", joinTrimmed(merged, MAX_SEEN_IDS));
                }
            }
            ed.apply();
        } catch (Exception e) {
            Log.w(TAG, "Failed to save config: " + e.getMessage());
        }
    }

    public static void markMessageSeen(Context context, String messageId) {
        if (context == null || messageId == null || messageId.trim().isEmpty()) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        LinkedHashSet<String> seen = loadSeenSet(prefs);
        if (seen.add(messageId.trim())) {
            prefs.edit().putString("seenMessageIdsCsv", joinTrimmed(seen, MAX_SEEN_IDS)).apply();
        }
    }

    public static void saveFcmToken(Context context, String token) {
        if (context == null || token == null || token.trim().isEmpty()) return;
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putString("fcmToken", token.trim())
                .apply();
    }

    public static String getSavedFcmToken(Context context) {
        if (context == null) return "";
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getString("fcmToken", "");
    }

    public static boolean shouldAlertForFcm(
            Context context,
            String conversationId,
            String messageId,
            boolean force
    ) {
        if (context == null || !hasNotificationPermission(context)) return false;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!force && !prefs.getBoolean("enabled", true)) return false;
        if (conversationId != null && !conversationId.trim().isEmpty()) {
            Set<String> muted = prefs.getStringSet("mutedIds", new HashSet<>());
            if (!force && muted != null && muted.contains(conversationId.trim())) {
                return false;
            }
        }
        if (messageId != null && !messageId.trim().isEmpty()) {
            LinkedHashSet<String> seen = loadSeenSet(prefs);
            if (!seen.add(messageId.trim())) {
                return false;
            }
            prefs.edit().putString("seenMessageIdsCsv", joinTrimmed(seen, MAX_SEEN_IDS)).apply();
        }
        return true;
    }

    public static boolean isQuietAlertNow(Context context) {
        if (context == null) return false;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return isWithinQuietHours(prefs)
                || (!prefs.getBoolean("sound", true) && !prefs.getBoolean("headsUp", true));
    }

    public static boolean shouldVibrateAlert(Context context) {
        if (context == null) return true;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getBoolean("vibration", true);
    }

    public static boolean isPreviewsEnabled(Context context) {
        if (context == null) return true;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        return prefs.getBoolean("previews", true);
    }

    public static void cancelCallNotification(Context context, String callId) {
        if (context == null) return;
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            if (callId != null && !callId.trim().isEmpty()) {
                int id = stableNotifId("gvone_call_" + callId.trim());
                nm.cancel(id);
                if (prefs.getInt(KEY_LAST_CALL_NOTIF_ID, 0) == id) {
                    prefs.edit().remove(KEY_LAST_CALL_NOTIF_ID).apply();
                }
            } else {
                int lastId = prefs.getInt(KEY_LAST_CALL_NOTIF_ID, 0);
                if (lastId != 0) {
                    nm.cancel(lastId);
                    prefs.edit().remove(KEY_LAST_CALL_NOTIF_ID).apply();
                }
            }
        } catch (Exception ignored) {
            // Ignore
        }
    }

    public static boolean postCallNotification(
            Context context,
            String callId,
            String conversationId,
            String title,
            String body
    ) {
        return postCallNotification(context, callId, conversationId, "audio", title, body);
    }

    public static boolean postCallNotification(
            Context context,
            String callId,
            String conversationId,
            String callType,
            String title,
            String body
    ) {
        if (context == null || !hasNotificationPermission(context)) return false;
        ensureChannels(context);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return false;

        String safeCallId = (callId != null && !callId.trim().isEmpty())
                ? callId.trim()
                : String.valueOf(System.currentTimeMillis());
        String safeConvId = conversationId != null ? conversationId.trim() : "";
        String safeCallType = "video".equalsIgnoreCase(callType) ? "video" : "audio";
        String safeTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "Incoming call";
        String safeBody = (body != null && !body.trim().isEmpty())
                ? body.trim()
                : ("video".equals(safeCallType) ? "Incoming video call — tap to answer" : "Incoming voice call — tap to answer");

        int notifId = stableNotifId("gvone_call_" + safeCallId);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        // Body tap & full-screen intent -> opens the incoming call screen inside MainActivity
        Intent tapIntent = new Intent(context, MainActivity.class);
        tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        if (!safeConvId.isEmpty()) {
            tapIntent.putExtra(EXTRA_CONVERSATION_ID, safeConvId);
        }
        tapIntent.putExtra(EXTRA_CALL_ID, safeCallId);
        tapIntent.putExtra(EXTRA_CALL_TYPE, safeCallType);
        tapIntent.putExtra(EXTRA_CALL_ACTION, "open");
        PendingIntent contentIntent = PendingIntent.getActivity(context, notifId, tapIntent, piFlags);

        // Answer action -> launches MainActivity and auto-answers the call
        Intent answerIntent = new Intent(context, MainActivity.class);
        answerIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        if (!safeConvId.isEmpty()) {
            answerIntent.putExtra(EXTRA_CONVERSATION_ID, safeConvId);
        }
        answerIntent.putExtra(EXTRA_CALL_ID, safeCallId);
        answerIntent.putExtra(EXTRA_CALL_TYPE, safeCallType);
        answerIntent.putExtra(EXTRA_CALL_ACTION, "answer");
        PendingIntent answerPi = PendingIntent.getActivity(context, notifId + 1, answerIntent, piFlags);

        // Decline action -> broadcast cancels the ringing notification immediately without opening UI
        Intent declineIntent = new Intent(context, GvoneRestartReceiver.class);
        declineIntent.setAction(ACTION_DECLINE_CALL);
        declineIntent.putExtra(EXTRA_CALL_ID, safeCallId);
        declineIntent.putExtra(EXTRA_CONVERSATION_ID, safeConvId);
        declineIntent.putExtra(EXTRA_CALL_ACTION, "decline");
        PendingIntent declinePi = PendingIntent.getBroadcast(context, notifId + 2, declineIntent, piFlags);

        Uri ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        if (ringtoneUri == null) {
            ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_NOTIFICATION);
        }
        long[] vibratePattern = new long[] { 0L, 600L, 400L, 600L, 400L };

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_CALLS_RINGING)
                .setSmallIcon(getSmallIconResId(context))
                .setColor(Color.parseColor("#22C55E"))
                .setContentTitle(safeTitle)
                .setContentText(safeBody)
                .setSubText("video".equals(safeCallType) ? "Incoming video call" : "Incoming voice call")
                .setAutoCancel(false)
                .setOngoing(true)
                .setTimeoutAfter(CALL_RING_TIMEOUT_MS)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setVibrate(vibratePattern)
                .setContentIntent(contentIntent)
                .setFullScreenIntent(contentIntent, true)
                .addAction(
                        android.R.drawable.ic_menu_close_clear_cancel,
                        "Decline",
                        declinePi
                )
                .addAction(
                        "video".equals(safeCallType)
                                ? android.R.drawable.presence_video_online
                                : android.R.drawable.sym_action_call,
                        "video".equals(safeCallType) ? "Answer Video" : "Answer",
                        answerPi
                );
        if (ringtoneUri != null) {
            builder.setSound(ringtoneUri);
        }

        Notification notif = builder.build();
        notif.flags |= Notification.FLAG_INSISTENT;
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putInt(KEY_LAST_CALL_NOTIF_ID, notifId)
                .apply();
        nm.notify(notifId, notif);
        return true;
    }

    public static boolean postMissedCallNotification(
            Context context,
            String callId,
            String conversationId,
            String title,
            String body
    ) {
        if (context == null || !hasNotificationPermission(context)) return false;
        ensureChannels(context);
        cancelCallNotification(context, callId);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return false;

        String safeCallId = (callId != null && !callId.trim().isEmpty())
                ? callId.trim()
                : String.valueOf(System.currentTimeMillis());
        String safeConvId = conversationId != null ? conversationId.trim() : "";
        String safeTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "Missed call";
        String safeBody = (body != null && !body.trim().isEmpty()) ? body.trim() : "Tap to return call";

        Intent tapIntent = new Intent(context, MainActivity.class);
        tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_NEW_TASK);
        if (!safeConvId.isEmpty()) {
            tapIntent.putExtra(EXTRA_CONVERSATION_ID, safeConvId);
        }
        int notifId = stableNotifId("gvone_call_" + safeCallId);
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(context, notifId, tapIntent, piFlags);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, CHANNEL_CALLS_MISSED)
                .setSmallIcon(getSmallIconResId(context))
                .setColor(Color.parseColor("#F43F5E"))
                .setContentTitle(safeTitle)
                .setContentText(safeBody)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MISSED_CALL)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setDefaults(NotificationCompat.DEFAULT_ALL)
                .setContentIntent(contentIntent);
        nm.notify(notifId, builder.build());
        return true;
    }

    private static final ExecutorService FCM_EXECUTOR = Executors.newSingleThreadExecutor();

    public static void registerFcmTokenWithServerAsync(Context context, String token) {
        if (context == null || token == null || token.trim().isEmpty()) return;
        final Context appCtx = context.getApplicationContext();
        SharedPreferences prefs = appCtx.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        final String apiUrl = trimTrailingSlash(prefs.getString("pushApiUrl", ""));
        final String userId = prefs.getString("userId", "").trim();
        if (apiUrl.isEmpty() || !apiUrl.startsWith("https://") || userId.isEmpty()) return;
        final String cleanToken = token.trim();
        FCM_EXECUTOR.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(apiUrl + "/api/push/fcm-register");
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);
                conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
                JSONObject payload = new JSONObject();
                payload.put("userId", userId);
                payload.put("token", cleanToken);
                payload.put("platform", "android");
                byte[] body = payload.toString().getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(body.length);
                conn.getOutputStream().write(body);
                int code = conn.getResponseCode();
                if (code < 200 || code >= 300) {
                    Log.w(TAG, "FCM token registration returned HTTP " + code);
                }
            } catch (Exception e) {
                Log.w(TAG, "FCM token re-registration failed: " + e.getMessage());
            } finally {
                if (conn != null) conn.disconnect();
            }
        });
    }

    public static void clearConfig(Context context) {
        if (context == null) return;
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply();
    }

    public static boolean shouldRun(Context context) {
        if (context == null) return false;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean("enabled", false)) return false;
        if (!hasNotificationPermission(context)) return false;
        String endpoint = prefs.getString("endpoint", "");
        String projectId = prefs.getString("projectId", "");
        String databaseId = prefs.getString("databaseId", "");
        String messagesCol = prefs.getString("messagesCollectionId", "");
        String userId = prefs.getString("userId", "");
        return !endpoint.isEmpty()
                && !projectId.isEmpty()
                && !databaseId.isEmpty()
                && !messagesCol.isEmpty()
                && !userId.isEmpty();
    }

    public static void startIfAllowed(Context context) {
        if (!shouldRun(context)) return;
        try {
            Intent intent = new Intent(context, GvoneBackgroundService.class);
            intent.setAction(ACTION_START);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                ContextCompat.startForegroundService(context, intent);
            } else {
                context.startService(intent);
            }
        } catch (Exception e) {
            Log.w(TAG, "Unable to start background service: " + e.getMessage());
        }
    }

    public static void stopServiceNow(Context context) {
        if (context == null) return;
        GvoneRestartReceiver.cancel(context);
        GvoneSyncJobService.cancel(context);
        try {
            Intent intent = new Intent(context, GvoneBackgroundService.class);
            intent.setAction(ACTION_STOP);
            context.stopService(intent);
        } catch (Exception ignored) {
            // Ignore
        }
    }

    public static boolean postMessageNotification(
            Context context,
            String conversationId,
            String title,
            String body,
            boolean quiet,
            boolean vibrate
    ) {
        if (context == null || !hasNotificationPermission(context)) return false;
        ensureChannels(context);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return false;

        String safeConvId = conversationId != null ? conversationId.trim() : "";
        String safeTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "Gvone Chat";
        String safeBody = (body != null && !body.trim().isEmpty()) ? body.trim() : "New message";

        Intent tapIntent = new Intent(context, MainActivity.class);
        tapIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        if (!safeConvId.isEmpty()) {
            tapIntent.putExtra(EXTRA_CONVERSATION_ID, safeConvId);
        }
        int notifId = stableNotifId(safeConvId.isEmpty() ? ("msg_" + System.currentTimeMillis()) : ("conv_" + safeConvId));
        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent contentIntent = PendingIntent.getActivity(context, notifId, tapIntent, piFlags);

        String channelId = quiet ? CHANNEL_QUIET_MESSAGES : CHANNEL_MESSAGES;
        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
                .setSmallIcon(getSmallIconResId(context))
                .setColor(Color.parseColor("#3EA6FF"))
                .setContentTitle(safeTitle)
                .setContentText(safeBody)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
                .setAutoCancel(true)
                .setOnlyAlertOnce(false)
                .setVisibility(quiet ? NotificationCompat.VISIBILITY_PRIVATE : NotificationCompat.VISIBILITY_PUBLIC)
                .setPriority(quiet ? NotificationCompat.PRIORITY_LOW : NotificationCompat.PRIORITY_HIGH)
                .setCategory(NotificationCompat.CATEGORY_MESSAGE)
                .setContentIntent(contentIntent)
                .setWhen(System.currentTimeMillis());

        if (!quiet) {
            int defaults = NotificationCompat.DEFAULT_SOUND | NotificationCompat.DEFAULT_LIGHTS;
            if (vibrate) defaults |= NotificationCompat.DEFAULT_VIBRATE;
            builder.setDefaults(defaults);
        } else {
            builder.setSilent(true);
        }

        nm.notify(notifId, builder.build());
        return true;
    }

    @Override
    public void onCreate() {
        super.onCreate();
        destroyed = false;
        ensureChannels(this);
        startForegroundSafely();
        serviceRunning = true;
        mainHandler.postDelayed(pollRunnable, 2000L);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent != null ? intent.getAction() : null;
        if (ACTION_STOP.equals(action) || !shouldRun(this)) {
            GvoneRestartReceiver.cancel(this);
            GvoneSyncJobService.cancel(this);
            stopForegroundSafely();
            stopSelf();
            return START_NOT_STICKY;
        }
        startForegroundSafely();
        serviceRunning = true;
        if (!appInForeground) {
            GvoneRestartReceiver.scheduleNext(this, 25_000L);
            GvoneSyncJobService.schedule(this, 25_000L);
            triggerPollAsync();
        }
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        appInForeground = false;
        if (shouldRun(this)) {
            GvoneRestartReceiver.scheduleNext(this, 2_000L);
            GvoneSyncJobService.schedule(this, 10_000L);
            startIfAllowed(this);
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        destroyed = true;
        serviceRunning = false;
        mainHandler.removeCallbacks(pollRunnable);
        executor.shutdownNow();
        if (!appInForeground && shouldRun(this)) {
            GvoneRestartReceiver.scheduleNext(this, 4_000L);
            GvoneSyncJobService.schedule(this, 12_000L);
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void startForegroundSafely() {
        Notification notification = buildForegroundNotification();
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                startForeground(
                        FG_NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING
                );
            } else {
                startForeground(FG_NOTIFICATION_ID, notification);
            }
        } catch (Exception e) {
            Log.w(TAG, "Typed startForeground failed, retrying untyped: " + e.getMessage());
            try {
                startForeground(FG_NOTIFICATION_ID, notification);
            } catch (Exception e2) {
                Log.w(TAG, "Untyped startForeground failed: " + e2.getMessage());
                stopSelf();
            }
        }
    }

    private void stopForegroundSafely() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } else {
                stopForeground(true);
            }
        } catch (Exception ignored) {
            // Ignore
        }
    }

    private Notification buildForegroundNotification() {
        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getActivity(this, FG_NOTIFICATION_ID, openIntent, flags);

        return new NotificationCompat.Builder(this, CHANNEL_BG_SYNC)
                .setSmallIcon(getSmallIconResId(this))
                .setColor(Color.parseColor("#3EA6FF"))
                .setContentTitle("Gvone")
                .setContentText("Listening for new messages")
                .setPriority(NotificationCompat.PRIORITY_LOW)
                .setCategory(NotificationCompat.CATEGORY_SERVICE)
                .setVisibility(NotificationCompat.VISIBILITY_SECRET)
                .setSilent(true)
                .setOngoing(true)
                .setShowWhen(false)
                .setContentIntent(pi)
                .build();
    }

    private void triggerPollAsync() {
        if (pollInFlight || destroyed) return;
        pollInFlight = true;
        final Context appCtx = getApplicationContext();
        executor.execute(() -> {
            try {
                pollOnceBlocking(appCtx);
            } catch (Exception e) {
                Log.w(TAG, "Poll failed: " + e.getMessage());
            } finally {
                pollInFlight = false;
            }
        });
    }

    public static void pollOnceBlocking(Context context) {
        if (context == null) return;
        Context appCtx = context.getApplicationContext();
        synchronized (POLL_LOCK) {
            PowerManager.WakeLock wakeLock = null;
            try {
                PowerManager pm = (PowerManager) appCtx.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "gvone:bg_notify_poll");
                    wakeLock.setReferenceCounted(false);
                    wakeLock.acquire(20_000L);
                }
            } catch (Exception ignored) {
                wakeLock = null;
            }
            try {
                pollForNewMessagesInternal(appCtx);
            } finally {
                if (wakeLock != null) {
                    try {
                        if (wakeLock.isHeld()) wakeLock.release();
                    } catch (Exception ignored) {
                        // Ignore
                    }
                }
            }
        }
    }

    private static void pollForNewMessagesInternal(Context context) {
        if (appInForeground || !shouldRun(context)) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String endpoint = trimTrailingSlash(prefs.getString("endpoint", ""));
        String projectId = prefs.getString("projectId", "").trim();
        String databaseId = prefs.getString("databaseId", "").trim();
        String convsCol = prefs.getString("conversationsCollectionId", "").trim();
        String msgsCol = prefs.getString("messagesCollectionId", "").trim();
        String myUserId = prefs.getString("userId", "").trim();
        String cookieFallback = prefs.getString("cookieFallback", "").trim();
        boolean useTablesApi = prefs.getBoolean("useTablesApi", true);
        long configuredAtMs = prefs.getLong("configuredAtMs", System.currentTimeMillis());
        Set<String> mutedIds = new HashSet<>(prefs.getStringSet("mutedIds", new HashSet<>()));
        LinkedHashSet<String> seenIds = loadSeenSet(prefs);

        if (endpoint.isEmpty() || projectId.isEmpty() || databaseId.isEmpty() || msgsCol.isEmpty() || myUserId.isEmpty()) {
            return;
        }

        // Load conversations map so we know which chats belong to this user and their titles
        Map<String, String> convTitles = new HashMap<>();
        Set<String> myConvIds = new HashSet<>();
        if (!convsCol.isEmpty()) {
            JSONArray convDocs = fetchRows(endpoint, projectId, databaseId, convsCol, cookieFallback, useTablesApi,
                    new String[] { queryJson("limit", null, 100) });
            if (convDocs == null) {
                convDocs = fetchRows(endpoint, projectId, databaseId, convsCol, cookieFallback, !useTablesApi,
                        new String[] { queryJson("limit", null, 100) });
                if (convDocs != null) {
                    useTablesApi = !useTablesApi;
                    prefs.edit().putBoolean("useTablesApi", useTablesApi).apply();
                }
            }
            if (convDocs != null) {
                for (int i = 0; i < convDocs.length(); i++) {
                    JSONObject c = convDocs.optJSONObject(i);
                    if (c == null) continue;
                    String cid = c.optString("$id", "");
                    if (cid.isEmpty()) continue;
                    if (containsString(c.opt("participantIds"), myUserId)) {
                        myConvIds.add(cid);
                        String title = c.optString("title", "").trim();
                        if (!title.isEmpty()) convTitles.put(cid, title);
                        if (containsString(c.opt("mutedBy"), myUserId)) {
                            mutedIds.add(cid);
                        }
                    }
                }
            }
        }

        JSONArray msgDocs = fetchRows(endpoint, projectId, databaseId, msgsCol, cookieFallback, useTablesApi,
                new String[] {
                        queryJson("orderDesc", "$createdAt", null),
                        queryJson("limit", null, 30)
                });
        if (msgDocs == null) {
            msgDocs = fetchRows(endpoint, projectId, databaseId, msgsCol, cookieFallback, useTablesApi,
                    new String[] {
                            queryJson("orderDesc", "createdAt", null),
                            queryJson("limit", null, 30)
                    });
        }
        if (msgDocs == null) {
            msgDocs = fetchRows(endpoint, projectId, databaseId, msgsCol, cookieFallback, useTablesApi,
                    new String[] { queryJson("limit", null, 50) });
        }
        if (msgDocs == null || msgDocs.length() == 0) return;

        boolean seenChanged = false;
        boolean quiet = isWithinQuietHours(prefs)
                || (!prefs.getBoolean("sound", true) && !prefs.getBoolean("headsUp", true));
        boolean showPreviews = prefs.getBoolean("previews", true);
        boolean vibrate = !quiet && prefs.getBoolean("vibration", true);
        long freshCutoffMs = configuredAtMs - 10_000L;
        boolean hadBaseline = !seenIds.isEmpty();

        // Iterate oldest-to-newest so notification text ends on the latest message
        for (int i = msgDocs.length() - 1; i >= 0; i--) {
            JSONObject doc = msgDocs.optJSONObject(i);
            if (doc == null) continue;
            String msgId = doc.optString("$id", "").trim();
            if (msgId.isEmpty() || seenIds.contains(msgId)) continue;

            seenIds.add(msgId);
            seenChanged = true;

            if (!hadBaseline) {
                long createdMs = parseIsoTimestampMs(doc.optString("createdAt", doc.optString("$createdAt", "")));
                if (createdMs <= 0 || createdMs < freshCutoffMs) {
                    continue;
                }
            }
            if (doc.optBoolean("deleted", false)) continue;

            String convId = doc.optString("conversationId", "").trim();
            if (convId.isEmpty()
                    || INTERNAL_CALL_CONV.equals(convId)
                    || INTERNAL_POSTS_CONV.equals(convId)
                    || INTERNAL_STATUSES_CONV.equals(convId)) {
                continue;
            }
            if (!myConvIds.isEmpty() && !myConvIds.contains(convId)) {
                continue;
            }
            if (mutedIds.contains(convId)) continue;

            String senderId = doc.optString("senderId", "").trim();
            if (senderId.isEmpty() || myUserId.equals(senderId)) continue;
            if (containsString(doc.opt("readBy"), myUserId)) continue;

            String senderName = doc.optString("senderName", "").trim();
            if (senderName.isEmpty()) senderName = "New message";
            String convTitle = convTitles.get(convId);
            String title = (convTitle != null && !convTitle.isEmpty())
                    ? (convTitle + " · " + senderName)
                    : senderName;
            String body = formatPreview(doc, showPreviews);

            if (!appInForeground) {
                postMessageNotification(context, convId, title, body, quiet, vibrate);
            }
        }

        if (seenChanged) {
            prefs.edit().putString("seenMessageIdsCsv", joinTrimmed(seenIds, MAX_SEEN_IDS)).apply();
        }
    }

    private static JSONArray fetchRows(
            String endpoint,
            String projectId,
            String databaseId,
            String tableId,
            String cookieFallback,
            boolean useTablesApi,
            String[] queries
    ) {
        HttpURLConnection conn = null;
        try {
            StringBuilder urlBuilder = new StringBuilder();
            urlBuilder.append(endpoint);
            if (useTablesApi) {
                urlBuilder.append("/tablesdb/")
                        .append(encode(databaseId))
                        .append("/tables/")
                        .append(encode(tableId))
                        .append("/rows");
            } else {
                urlBuilder.append("/databases/")
                        .append(encode(databaseId))
                        .append("/collections/")
                        .append(encode(tableId))
                        .append("/documents");
            }
            if (queries != null && queries.length > 0) {
                urlBuilder.append("?");
                for (int i = 0; i < queries.length; i++) {
                    if (i > 0) urlBuilder.append("&");
                    urlBuilder.append("queries[]=").append(encode(queries[i]));
                }
            }

            conn = (HttpURLConnection) new URL(urlBuilder.toString()).openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(8000);
            conn.setReadTimeout(8000);
            conn.setRequestProperty("X-Appwrite-Project", projectId);
            conn.setRequestProperty("Origin", "https://localhost");
            conn.setRequestProperty("Accept", "application/json");

            if (cookieFallback != null && !cookieFallback.isEmpty()) {
                conn.setRequestProperty("X-Fallback-Cookies", cookieFallback);
                String sessionSecret = extractSessionSecret(cookieFallback, projectId);
                if (!sessionSecret.isEmpty()) {
                    conn.setRequestProperty("X-Appwrite-Session", sessionSecret);
                }
                String sessionCookie = buildCookieFromFallback(cookieFallback);
                if (!sessionCookie.isEmpty()) {
                    conn.setRequestProperty("Cookie", sessionCookie);
                }
            } else {
                String webCookies = readWebViewCookies(endpoint);
                if (!webCookies.isEmpty()) {
                    conn.setRequestProperty("Cookie", webCookies);
                }
            }

            int code = conn.getResponseCode();
            if (code < 200 || code >= 300) {
                Log.w(TAG, "Appwrite GET " + (useTablesApi ? "tablesdb" : "databases") + " HTTP " + code);
                return null;
            }

            InputStream stream = conn.getInputStream();
            BufferedReader reader = new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8));
            StringBuilder body = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                body.append(line);
            }
            reader.close();

            JSONObject json = new JSONObject(body.toString());
            if (json.has("rows")) return json.optJSONArray("rows");
            if (json.has("documents")) return json.optJSONArray("documents");
            return null;
        } catch (Exception e) {
            Log.w(TAG, "fetchRows error: " + e.getMessage());
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private static String readWebViewCookies(String endpoint) {
        try {
            CookieManager cm = CookieManager.getInstance();
            String c = cm.getCookie(endpoint);
            if (c != null && !c.trim().isEmpty()) return c.trim();
            Uri uri = Uri.parse(endpoint);
            String origin = uri.getScheme() + "://" + uri.getHost();
            c = cm.getCookie(origin);
            return c != null ? c.trim() : "";
        } catch (Exception ignored) {
            return "";
        }
    }

    private static String extractSessionSecret(String rawJson, String projectId) {
        try {
            JSONObject obj = new JSONObject(rawJson);
            String key = "a_session_" + projectId;
            String secret = obj.optString(key, "");
            if (!secret.isEmpty()) return secret;
            String legacy = obj.optString(key + "_legacy", "");
            if (!legacy.isEmpty()) return legacy;
            Iterator<String> keys = obj.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                if (k.startsWith("a_session_" + projectId)) {
                    String val = obj.optString(k, "");
                    if (!val.isEmpty()) return val;
                }
            }
        } catch (Exception ignored) {
            // Ignore malformed JSON
        }
        return "";
    }

    private static String buildCookieFromFallback(String rawJson) {
        try {
            JSONObject obj = new JSONObject(rawJson);
            StringBuilder sb = new StringBuilder();
            Iterator<String> keys = obj.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                String v = obj.optString(k, "");
                if (!k.isEmpty() && !v.isEmpty()) {
                    if (sb.length() > 0) sb.append("; ");
                    sb.append(k).append("=").append(v);
                }
            }
            return sb.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private static long parseIsoTimestampMs(String raw) {
        if (raw == null || raw.trim().isEmpty()) return 0L;
        String clean = raw.trim();
        // Normalize trailing Z or +HH:MM to parse cleanly across all Android API levels
        if (clean.endsWith("Z")) {
            clean = clean.substring(0, clean.length() - 1) + "+0000";
        } else if (clean.length() > 6) {
            String tail = clean.substring(clean.length() - 6);
            if ((tail.startsWith("+") || tail.startsWith("-")) && tail.charAt(3) == ':') {
                clean = clean.substring(0, clean.length() - 6) + tail.replace(":", "");
            }
        }
        String[] patterns = new String[] {
                "yyyy-MM-dd'T'HH:mm:ss.SSSZ",
                "yyyy-MM-dd'T'HH:mm:ssZ",
                "yyyy-MM-dd'T'HH:mm:ss.SSS",
                "yyyy-MM-dd'T'HH:mm:ss"
        };
        for (String pattern : patterns) {
            try {
                SimpleDateFormat sdf = new SimpleDateFormat(pattern, Locale.US);
                sdf.setTimeZone(TimeZone.getTimeZone("UTC"));
                Date d = sdf.parse(clean);
                if (d != null) return d.getTime();
            } catch (Exception ignored) {
                // Try next format
            }
        }
        return 0L;
    }

    private static String queryJson(String method, String attribute, Integer value) {
        try {
            JSONObject q = new JSONObject();
            q.put("method", method);
            if (attribute != null) q.put("attribute", attribute);
            if (value != null) {
                JSONArray vals = new JSONArray();
                vals.put(value.intValue());
                q.put("values", vals);
            }
            return q.toString();
        } catch (Exception e) {
            return "";
        }
    }

    private static String formatPreview(JSONObject doc, boolean showPreviews) {
        if (!showPreviews) return "New message";
        String type = doc.optString("type", "text");
        String text = doc.optString("text", "").replaceAll("\\s+", " ").trim();
        if ("image".equals(type)) {
            return text.isEmpty() ? "Sent a photo" : "Photo: " + trimLen(text, 100);
        }
        if ("audio".equals(type)) {
            return "Sent a voice message";
        }
        if ("file".equals(type)) {
            return text.isEmpty() ? "Sent a file" : trimLen(text, 120);
        }
        return text.isEmpty() ? "New message" : trimLen(text, 140);
    }

    private static boolean containsString(Object raw, String target) {
        if (raw == null || target == null) return false;
        if (raw instanceof JSONArray) {
            JSONArray arr = (JSONArray) raw;
            for (int i = 0; i < arr.length(); i++) {
                if (target.equals(arr.optString(i, ""))) return true;
            }
            return false;
        }
        if (raw instanceof String) {
            String s = ((String) raw).trim();
            if (s.startsWith("[")) {
                try {
                    return containsString(new JSONArray(s), target);
                } catch (Exception ignored) {
                    return false;
                }
            }
            for (String part : s.split(",")) {
                if (target.equals(part.trim())) return true;
            }
        }
        return false;
    }

    private static boolean isWithinQuietHours(SharedPreferences prefs) {
        if (!prefs.getBoolean("quietHoursEnabled", false)) return false;
        int start = parseMinutes(prefs.getString("quietHoursStart", "22:00"));
        int end = parseMinutes(prefs.getString("quietHoursEnd", "07:00"));
        if (start == end) return false;
        Calendar cal = Calendar.getInstance();
        int current = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE);
        if (start < end) return current >= start && current < end;
        return current >= start || current < end;
    }

    private static int parseMinutes(String hhmm) {
        if (hhmm == null || !hhmm.contains(":")) return 0;
        String[] parts = hhmm.split(":");
        try {
            return Integer.parseInt(parts[0]) * 60 + Integer.parseInt(parts[1]);
        } catch (Exception e) {
            return 0;
        }
    }

    private static boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU) return true;
        return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }

    public static void ensureChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        try {
            nm.deleteNotificationChannel(CHANNEL_BG_SYNC_OLD);
        } catch (Exception ignored) {
            // Ignore
        }
        NotificationChannel bgSync = new NotificationChannel(
                CHANNEL_BG_SYNC,
                "Background Sync",
                NotificationManager.IMPORTANCE_LOW
        );
        bgSync.setDescription("Keeps message alerts active in the background");
        bgSync.setShowBadge(false);
        bgSync.enableLights(false);
        bgSync.enableVibration(false);
        bgSync.setSound(null, null);
        nm.createNotificationChannel(bgSync);

        NotificationChannel messages = new NotificationChannel(
                CHANNEL_MESSAGES,
                "Messages",
                NotificationManager.IMPORTANCE_HIGH
        );
        messages.setDescription("New chat messages and replies");
        messages.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        messages.enableVibration(true);
        messages.enableLights(true);
        messages.setLightColor(Color.parseColor("#3EA6FF"));
        nm.createNotificationChannel(messages);

        NotificationChannel quiet = new NotificationChannel(
                CHANNEL_QUIET_MESSAGES,
                "Quiet Messages",
                NotificationManager.IMPORTANCE_LOW
        );
        quiet.setDescription("Silent messages during Quiet Hours or muted alerts");
        quiet.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        quiet.enableVibration(false);
        quiet.enableLights(false);
        nm.createNotificationChannel(quiet);

        NotificationChannel calls = new NotificationChannel(
                CHANNEL_CALLS_MISSED,
                "Missed Calls",
                NotificationManager.IMPORTANCE_HIGH
        );
        calls.setDescription("Missed voice or video call alerts");
        calls.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        calls.enableVibration(true);
        calls.enableLights(true);
        calls.setLightColor(Color.parseColor("#F43F5E"));
        nm.createNotificationChannel(calls);

        NotificationChannel ringingCalls = new NotificationChannel(
                CHANNEL_CALLS_RINGING,
                "Incoming Calls",
                NotificationManager.IMPORTANCE_HIGH
        );
        ringingCalls.setDescription("Full-screen ringing alerts for incoming voice and video calls");
        ringingCalls.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ringingCalls.enableVibration(true);
        ringingCalls.setVibrationPattern(new long[] { 0L, 600L, 400L, 600L, 400L });
        ringingCalls.enableLights(true);
        ringingCalls.setLightColor(Color.parseColor("#22C55E"));
        Uri ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
        if (ringtoneUri != null) {
            AudioAttributes attrs = new AudioAttributes.Builder()
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                    .build();
            ringingCalls.setSound(ringtoneUri, attrs);
        }
        try {
            ringingCalls.setBypassDnd(true);
        } catch (Exception ignored) {
            // Ignore if OEM blocks DND override
        }
        nm.createNotificationChannel(ringingCalls);
    }

    private static int getSmallIconResId(Context context) {
        int id = context.getResources().getIdentifier("ic_stat_gvone", "drawable", context.getPackageName());
        if (id != 0) return id;
        return context.getApplicationInfo().icon;
    }

    private static LinkedHashSet<String> loadSeenSet(SharedPreferences prefs) {
        LinkedHashSet<String> set = new LinkedHashSet<>();
        String csv = prefs.getString("seenMessageIdsCsv", "");
        if (csv != null && !csv.isEmpty()) {
            for (String id : csv.split(",")) {
                String clean = id.trim();
                if (!clean.isEmpty()) set.add(clean);
            }
        }
        return set;
    }

    private static String joinTrimmed(LinkedHashSet<String> set, int max) {
        int skip = Math.max(0, set.size() - max);
        StringBuilder sb = new StringBuilder();
        int idx = 0;
        for (String item : set) {
            if (idx++ < skip) continue;
            if (sb.length() > 0) sb.append(",");
            sb.append(item);
        }
        return sb.toString();
    }

    private static void putIfPresent(SharedPreferences.Editor ed, JSONObject obj, String key) {
        if (obj.has(key)) {
            ed.putString(key, obj.optString(key, ""));
        }
    }

    private static String trimTrailingSlash(String url) {
        String out = url != null ? url.trim() : "";
        while (out.endsWith("/")) out = out.substring(0, out.length() - 1);
        return out;
    }

    private static String trimLen(String s, int max) {
        return s.length() <= max ? s : s.substring(0, max);
    }

    private static String encode(String val) {
        try {
            return URLEncoder.encode(val, StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return Uri.encode(val);
        }
    }

    private static int stableNotifId(String seed) {
        int hash = 0;
        for (int i = 0; i < seed.length(); i++) {
            hash = hash * 31 + seed.charAt(i);
        }
        return (Math.abs(hash) % 1_900_000_000) + 1;
    }
}
