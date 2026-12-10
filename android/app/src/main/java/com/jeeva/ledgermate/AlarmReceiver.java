package com.jeeva.ledgermate;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.PowerManager;

/**
 * Daily 09:00 AM digest alarm receiver + self-rescheduling fallback.
 * Evaluates all due reminders, cards, EMIs, budgets, subscriptions, vehicles & trips
 * even when the app is closed, then schedules the next daily digest and exact alarms.
 */
public class AlarmReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null) return;

        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wakeLock = null;
        try {
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "LedgerMate::DailyDigestWakeLock");
                wakeLock.acquire(20_000L);
            }
            BackgroundReminderWorker.evaluateAndTriggerAlerts(context);
            NotificationScheduler.rescheduleAll(context);
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                try { wakeLock.release(); } catch (Exception ignored) {}
            }
        }
    }

    public static void scheduleDailyAlarm(Context context) {
        NotificationScheduler.scheduleDailyDigestAlarm(context);
    }

    public static void scheduleDailyReminderAlarm(Context context) {
        scheduleDailyAlarm(context);
    }
}
