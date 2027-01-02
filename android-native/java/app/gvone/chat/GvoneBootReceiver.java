package app.gvone.chat;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Restarts the lightweight background message alert service after device
 * reboot or app update when notifications are enabled and signed in.
 */
public class GvoneBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            if (GvoneBackgroundService.shouldRun(context)) {
                GvoneBackgroundService.setAppForeground(false);
                GvoneRestartReceiver.scheduleNext(context, 10_000L);
                GvoneSyncJobService.schedule(context, 15_000L);
                GvoneBackgroundService.startIfAllowed(context);
            }
        }
    }
}
