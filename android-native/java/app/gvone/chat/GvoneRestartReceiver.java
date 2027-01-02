package app.gvone.chat;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Wakeup receiver scheduled by AlarmManager so incoming messages continue to
 * arrive in the Android notification panel even after the user swipes Gvone
 * away from Recents or when Android restricts restarting a foreground service.
 */
public class GvoneRestartReceiver extends BroadcastReceiver {
    private static final String TAG = "GvoneBgNotify";
    public static final String ACTION_CHECK_MESSAGES = "app.gvone.chat.action.CHECK_MESSAGES";
    private static final int ALARM_REQUEST_CODE = 900002;
    private static final long REPEAT_INTERVAL_MS = 45_000L;
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    public static void scheduleNext(Context context, long delayMs) {
        if (context == null || !GvoneBackgroundService.shouldRun(context)) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent intent = new Intent(context, GvoneRestartReceiver.class);
        intent.setAction(ACTION_CHECK_MESSAGES);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getBroadcast(context, ALARM_REQUEST_CODE, intent, flags);
        long triggerAt = SystemClock.elapsedRealtime() + Math.max(1500L, delayMs);

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
            } else {
                am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi);
            }
        } catch (Exception e) {
            Log.w(TAG, "Unable to schedule wakeup alarm: " + e.getMessage());
        }
    }

    public static void cancel(Context context) {
        if (context == null) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        try {
            Intent intent = new Intent(context, GvoneRestartReceiver.class);
            intent.setAction(ACTION_CHECK_MESSAGES);
            int flags = PendingIntent.FLAG_NO_CREATE;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            PendingIntent pi = PendingIntent.getBroadcast(context, ALARM_REQUEST_CODE, intent, flags);
            if (pi != null) {
                am.cancel(pi);
                pi.cancel();
            }
        } catch (Exception ignored) {
            // Ignore
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null) return;
        final Context appCtx = context.getApplicationContext();
        if (!GvoneBackgroundService.shouldRun(appCtx)) {
            cancel(appCtx);
            return;
        }

        // Always reschedule first so the chain never stops even if this check times out
        scheduleNext(appCtx, REPEAT_INTERVAL_MS);

        if (GvoneBackgroundService.isAppInForeground()) {
            return;
        }

        // Best-effort restart of the foreground service (Android 12+ may restrict it silently)
        if (!GvoneBackgroundService.isRunning()) {
            GvoneBackgroundService.startIfAllowed(appCtx);
        }

        // Directly poll Appwrite in goAsync() so notifications still post even if FGS is blocked
        final PendingResult pendingResult = goAsync();
        EXECUTOR.execute(() -> {
            try {
                GvoneBackgroundService.pollOnceBlocking(appCtx);
            } catch (Exception e) {
                Log.w(TAG, "Receiver poll failed: " + e.getMessage());
            } finally {
                try {
                    pendingResult.finish();
                } catch (Exception ignored) {
                    // Ignore
                }
            }
        });
    }
}
