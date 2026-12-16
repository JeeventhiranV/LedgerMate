package com.jeeva.ledgermate;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.PowerManager;
import org.json.JSONObject;

/**
 * Fires at exact scheduled reminder timestamps even when the app is closed or in Doze.
 * Verifies the reminder wasn't completed or snoozed natively, dispatches the notification
 * with direct screen deep-link & quick actions, and advances recurring reminders.
 */
public class ExactAlarmReceiver extends BroadcastReceiver {

    public static final String EXTRA_TITLE = "lm_extra_title";
    public static final String EXTRA_BODY = "lm_extra_body";
    public static final String EXTRA_TAG = "lm_extra_tag";
    public static final String EXTRA_TARGET_URL = "lm_extra_target_url";
    public static final String EXTRA_REMINDER_ID = "lm_extra_reminder_id";
    public static final String EXTRA_CATEGORY = "lm_extra_category";
    public static final String EXTRA_PRIORITY = "lm_extra_priority";
    public static final String EXTRA_RECURRENCE = "lm_extra_recurrence";
    public static final String EXTRA_REQ_CODE = "lm_extra_req_code";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;

        PowerManager pm = (PowerManager) context.getSystemService(Context.POWER_SERVICE);
        PowerManager.WakeLock wakeLock = null;
        try {
            if (pm != null) {
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "LedgerMate::ExactAlarmWakeLock");
                wakeLock.acquire(15_000L);
            }

            String reminderId = intent.getStringExtra(EXTRA_REMINDER_ID);
            String title = intent.getStringExtra(EXTRA_TITLE);
            String body = intent.getStringExtra(EXTRA_BODY);
            String tag = intent.getStringExtra(EXTRA_TAG);
            String targetUrl = intent.getStringExtra(EXTRA_TARGET_URL);
            String category = intent.getStringExtra(EXTRA_CATEGORY);
            String priority = intent.getStringExtra(EXTRA_PRIORITY);
            String recurrence = intent.getStringExtra(EXTRA_RECURRENCE);

            SharedPreferences prefs = context.getSharedPreferences(NotificationScheduler.PREFS_NAME, Context.MODE_PRIVATE);
            if (reminderId != null && !reminderId.isEmpty()) {
                JSONObject completed = NotificationScheduler.parseJsonObjectSafe(
                        prefs.getString(NotificationScheduler.KEY_COMPLETED_IDS, "{}")
                );
                if (completed.optBoolean(reminderId, false)) {
                    return;
                }
                JSONObject snoozed = NotificationScheduler.parseJsonObjectSafe(
                        prefs.getString(NotificationScheduler.KEY_SNOOZED_UNTIL, "{}")
                );
                long snoozedUntil = snoozed.optLong(reminderId, 0L);
                if (snoozedUntil > System.currentTimeMillis()) {
                    return;
                }
            }

            NotificationHelper.dispatch(
                    context,
                    title != null ? title : "LedgerMate Reminder",
                    body != null ? body : "Scheduled alert is due now.",
                    tag != null ? tag : "exact-" + System.currentTimeMillis(),
                    targetUrl != null ? targetUrl : "./?route=notifications",
                    reminderId != null ? reminderId : "",
                    category != null ? category : "reminder",
                    priority != null ? priority : "high",
                    true
            );

            // Re-evaluate remaining upcoming exact alarms (advances recurring occurrences automatically)
            if (recurrence != null && !recurrence.isEmpty() && !"none".equalsIgnoreCase(recurrence)) {
                NotificationScheduler.rescheduleAll(context);
            }
        } finally {
            if (wakeLock != null && wakeLock.isHeld()) {
                try { wakeLock.release(); } catch (Exception ignored) {}
            }
        }
    }
}
