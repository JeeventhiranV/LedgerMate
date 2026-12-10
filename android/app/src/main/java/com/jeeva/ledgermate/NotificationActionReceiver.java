package com.jeeva.ledgermate;

import android.app.NotificationManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Handles offline Android notification shade quick-actions ("Mark Done", "Snooze 1h")
 * without launching the WebView, recording queued mutations so LedgerMate reconciles
 * them cleanly into IndexedDB & CloudSync the next time the app opens.
 */
public class NotificationActionReceiver extends BroadcastReceiver {

    public static final String ACTION_MARK_DONE = "com.jeeva.ledgermate.ACTION_MARK_DONE";
    public static final String ACTION_SNOZE_1H = "com.jeeva.ledgermate.ACTION_SNOZE_1H";

    public static final String EXTRA_NOTIF_ID = "extra_notif_id";
    public static final String EXTRA_REMINDER_ID = "extra_reminder_id";
    public static final String EXTRA_TAG = "extra_tag";
    public static final String EXTRA_TITLE = "extra_title";
    public static final String EXTRA_BODY = "extra_body";
    public static final String EXTRA_TARGET_URL = "extra_target_url";
    public static final String EXTRA_CATEGORY = "extra_category";

    private static final long ONE_HOUR_MS = 60L * 60L * 1000L;

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (action == null) return;

        int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, -1);
        String reminderId = intent.getStringExtra(EXTRA_REMINDER_ID);
        String tag = intent.getStringExtra(EXTRA_TAG);
        String category = intent.getStringExtra(EXTRA_CATEGORY);

        if (notifId >= 0) {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.cancel(notifId);
        }

        SharedPreferences prefs = context.getSharedPreferences(NotificationScheduler.PREFS_NAME, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();

        if (ACTION_MARK_DONE.equals(action)) {
            if (reminderId != null && !reminderId.isEmpty()) {
                JSONObject completed = NotificationScheduler.parseJsonObjectSafe(
                        prefs.getString(NotificationScheduler.KEY_COMPLETED_IDS, "{}")
                );
                try {
                    completed.put(reminderId, true);
                    prefs.edit().putString(NotificationScheduler.KEY_COMPLETED_IDS, completed.toString()).apply();
                } catch (Exception ignored) {}

                queuePendingWebMutation(prefs, "mark_done", reminderId, now);
                NotificationScheduler.rescheduleAll(context);
            }
        } else if (ACTION_SNOZE_1H.equals(action)) {
            String title = intent.getStringExtra(EXTRA_TITLE);
            String body = intent.getStringExtra(EXTRA_BODY);
            String targetUrl = intent.getStringExtra(EXTRA_TARGET_URL);
            NotificationScheduler.scheduleSnooze(
                    context,
                    reminderId,
                    title != null ? title : "LedgerMate Reminder",
                    body != null ? body : "Snoozed reminder is ready.",
                    targetUrl != null ? targetUrl : "./?route=notifications",
                    tag != null ? tag : "snooze",
                    category != null ? category : "reminder",
                    ONE_HOUR_MS
            );
            if (reminderId != null && !reminderId.isEmpty()) {
                queuePendingWebMutation(prefs, "snooze_1h", reminderId, now + ONE_HOUR_MS);
            }
        }
    }

    private static void queuePendingWebMutation(SharedPreferences prefs, String type, String reminderId, long timestamp) {
        try {
            String raw = prefs.getString(NotificationScheduler.KEY_PENDING_ACTIONS, "[]");
            JSONArray arr = new JSONArray(raw);
            JSONObject item = new JSONObject();
            item.put("type", type);
            item.put("id", reminderId);
            item.put("timestamp", timestamp);
            arr.put(item);
            prefs.edit().putString(NotificationScheduler.KEY_PENDING_ACTIONS, arr.toString()).apply();
        } catch (Exception ignored) {}
    }
}
