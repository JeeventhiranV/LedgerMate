package com.jeeva.ledgermate;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import java.util.concurrent.TimeUnit;

/**
 * Re-registers all background WorkManager sweeps, daily digest alarms, and exact-time
 * notification alarms after device reboot, app update, time/timezone change, or exact-alarm grant.
 */
public class BootReceiver extends BroadcastReceiver {

    private static final String PERIODIC_WORK_NAME = "LedgerMateBackgroundSync";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null) return;
        String action = intent != null ? intent.getAction() : null;
        if (action == null
                || Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action)
                || "android.intent.action.QUICKBOOT_POWERON".equals(action)
                || "android.app.action.SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED".equals(action)) {
            scheduleBackgroundWork(context);
        }
    }

    public static void scheduleBackgroundWork(Context context) {
        if (context == null) return;
        NotificationHelper.ensureChannels(context);

        PeriodicWorkRequest syncWork = new PeriodicWorkRequest.Builder(
                BackgroundReminderWorker.class,
                15, TimeUnit.MINUTES
        ).build();

        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                PERIODIC_WORK_NAME,
                ExistingPeriodicWorkPolicy.UPDATE,
                syncWork
        );

        NotificationScheduler.rescheduleAll(context);
    }

    public static void schedulePeriodicReminderWork(Context context) {
        scheduleBackgroundWork(context);
    }
}
