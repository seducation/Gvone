package app.gvone.chat;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import android.util.Log;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Backup JobScheduler service that survives task swipe-away, process kills,
 * and device reboots independently of AlarmManager. Reschedules itself and
 * polls Appwrite directly so incoming chat alerts continue arriving.
 */
public class GvoneSyncJobService extends JobService {
    private static final String TAG = "GvoneBgNotify";
    private static final int JOB_ID = 900003;
    private static final long DEFAULT_MIN_LATENCY_MS = 25_000L;
    private static final long DEFAULT_MAX_DEADLINE_MS = 75_000L;
    private static final ExecutorService EXECUTOR = Executors.newSingleThreadExecutor();

    public static void schedule(Context context, long minLatencyMs) {
        if (context == null || !GvoneBackgroundService.shouldRun(context)) return;
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) return;
        try {
            JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler == null) return;

            long minDelay = Math.max(10_000L, minLatencyMs);
            long maxDelay = Math.max(minDelay + 30_000L, DEFAULT_MAX_DEADLINE_MS);

            ComponentName component = new ComponentName(context, GvoneSyncJobService.class);
            JobInfo.Builder builder = new JobInfo.Builder(JOB_ID, component)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setMinimumLatency(minDelay)
                    .setOverrideDeadline(maxDelay)
                    .setPersisted(true);

            scheduler.schedule(builder.build());
        } catch (Exception e) {
            Log.w(TAG, "Unable to schedule sync job: " + e.getMessage());
        }
    }

    public static void cancel(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP) return;
        try {
            JobScheduler scheduler = (JobScheduler) context.getSystemService(Context.JOB_SCHEDULER_SERVICE);
            if (scheduler != null) {
                scheduler.cancel(JOB_ID);
            }
        } catch (Exception ignored) {
            // Ignore
        }
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        final Context appCtx = getApplicationContext();
        if (!GvoneBackgroundService.shouldRun(appCtx)) {
            cancel(appCtx);
            return false;
        }

        // Always keep both wakeup chains alive when backgrounded
        if (!GvoneBackgroundService.isAppInForeground()) {
            schedule(appCtx, DEFAULT_MIN_LATENCY_MS);
            GvoneRestartReceiver.scheduleNext(appCtx, 25_000L);
            if (!GvoneBackgroundService.isRunning()) {
                GvoneBackgroundService.startIfAllowed(appCtx);
            }
        }

        if (GvoneBackgroundService.isAppInForeground()) {
            return false;
        }

        EXECUTOR.execute(() -> {
            try {
                GvoneBackgroundService.pollOnceBlocking(appCtx);
            } catch (Exception e) {
                Log.w(TAG, "Sync job poll failed: " + e.getMessage());
            } finally {
                try {
                    jobFinished(params, false);
                } catch (Exception ignored) {
                    // Ignore
                }
            }
        });
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        // Reschedule if the system stopped us while still enabled in background
        if (!GvoneBackgroundService.isAppInForeground() && GvoneBackgroundService.shouldRun(this)) {
            schedule(this, 15_000L);
            return true;
        }
        return false;
    }
}
