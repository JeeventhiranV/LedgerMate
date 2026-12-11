package com.jeeva.ledgermate;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Exact-Time Native Alarm Scheduler for LedgerMate.
 * Schedules:
 *   1. Daily 09:00 AM digest alarm (AlarmReceiver)
 *   2. Exact-time alarms per upcoming user reminder, credit card bill, EMI, subscription & trip
 *      even when the app is completely closed, swiped away, or in Doze mode.
 * Maintains a manifest of scheduled PendingIntent requestCodes so obsolete/completed/edited
 * reminders never trigger stale alarms.
 */
public final class NotificationScheduler {

    public static final String PREFS_NAME = BackgroundReminderWorker.PREFS_NAME;
    public static final String KEY_DUES_PAYLOAD = BackgroundReminderWorker.KEY_DUES_PAYLOAD;
    public static final String KEY_COMPLETED_IDS = "lm_native_completed_ids";
    public static final String KEY_SNOOZED_UNTIL = "lm_native_snoozed_until";
    public static final String KEY_ALARM_MANIFEST = "lm_scheduled_alarm_codes";
    public static final String KEY_PENDING_ACTIONS = "lm_pending_native_actions";
    public static final String KEY_LAST_SCHEDULE_COUNT = "lm_last_scheduled_count";
    public static final String KEY_LAST_SYNC_AT = "lm_last_sync_at";

    private static final int DAILY_ALARM_REQUEST_CODE = 9001;
    private static final int EXACT_REQ_BASE = 20000;
    private static final int MAX_EXACT_ALARMS = 64;
    private static final long HORIZON_MS = 30L * 24L * 60L * 60L * 1000L; // 30 days ahead

    private NotificationScheduler() {}

    public static boolean canScheduleExactAlarms(Context context) {
        if (context == null) return false;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return am.canScheduleExactAlarms();
        }
        return true;
    }

    public static void scheduleExactTrigger(Context context, long triggerAtMillis, int requestCode, PendingIntent pi) {
        if (context == null || pi == null) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                if (am.canScheduleExactAlarms()) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
                } else {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
                }
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT) {
                am.setExact(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            }
        } catch (SecurityException se) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            } else {
                am.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
            }
        }
    }

    public static void scheduleDailyDigestAlarm(Context context) {
        if (context == null) return;
        Intent intent = new Intent(context, AlarmReceiver.class);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        PendingIntent pi = PendingIntent.getBroadcast(context, DAILY_ALARM_REQUEST_CODE, intent, flags);

        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, 9);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);

        if (cal.getTimeInMillis() <= System.currentTimeMillis() + 5000L) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }

        scheduleExactTrigger(context, cal.getTimeInMillis(), DAILY_ALARM_REQUEST_CODE, pi);
    }

    public static void rescheduleAll(Context context) {
        if (context == null) return;
        NotificationHelper.ensureChannels(context);
        scheduleDailyDigestAlarm(context);

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        cancelScheduledExactAlarms(context, prefs);

        String jsonStr = prefs.getString(KEY_DUES_PAYLOAD, null);
        if (jsonStr == null || jsonStr.isEmpty()) {
            prefs.edit().putInt(KEY_LAST_SCHEDULE_COUNT, 0).apply();
            return;
        }

        try {
            JSONObject payload = new JSONObject(jsonStr);
            JSONObject completedIds = parseJsonObjectSafe(prefs.getString(KEY_COMPLETED_IDS, "{}"));
            JSONObject snoozedUntil = parseJsonObjectSafe(prefs.getString(KEY_SNOOZED_UNTIL, "{}"));

            long now = System.currentTimeMillis();
            long horizonEnd = now + HORIZON_MS;
            JSONArray scheduledCodes = new JSONArray();
            int scheduledCount = 0;

            JSONArray reminders = payload.optJSONArray("reminders");
            if (reminders != null) {
                for (int i = 0; i < reminders.length() && scheduledCount < MAX_EXACT_ALARMS; i++) {
                    JSONObject rem = reminders.optJSONObject(i);
                    if (rem == null) continue;
                    if (rem.optBoolean("completed", false)) continue;

                    String remId = rem.optString("id", "");
                    if (!remId.isEmpty() && completedIds.optBoolean(remId, false)) continue;

                    String dueDate = rem.optString("dueDate", "");
                    if (dueDate.isEmpty()) continue;

                    String timeStr = rem.optString("time", "09:00");
                    if (timeStr.isEmpty()) timeStr = "09:00";

                    long dueMillis = parseLocalDateTime(dueDate, timeStr);
                    if (dueMillis <= 0L) continue;

                    int leadMin = rem.optInt("leadMinutes", 0);
                    long triggerMillis = dueMillis - (Math.max(0, leadMin) * 60_000L);

                    // Respect active snooze if later than calculated trigger
                    if (!remId.isEmpty() && snoozedUntil.has(remId)) {
                        long snoozeTs = snoozedUntil.optLong(remId, 0L);
                        if (snoozeTs > triggerMillis) triggerMillis = snoozeTs;
                    }

                    // If exact trigger already passed slightly (within 2 min) still allow immediate evaluation;
                    // if recurrence exists and occurrence is in the past, advance to next occurrence.
                    String recurrence = rem.optString("recurrence", "none");
                    if (triggerMillis < now - 120_000L && recurrence != null && !recurrence.isEmpty() && !"none".equalsIgnoreCase(recurrence)) {
                        triggerMillis = advanceRecurringTimestamp(triggerMillis, recurrence, now);
                    }

                    if (triggerMillis < now - 60_000L || triggerMillis > horizonEnd) continue;
                    if (triggerMillis < now + 1000L) triggerMillis = now + 2000L;

                    String title = rem.optString("title", "LedgerMate Reminder");
                    String note = rem.optString("note", "");
                    String uniqueKey = !remId.isEmpty() ? remId : (title + "|" + dueDate + "|" + timeStr);
                    String tag = rem.optString("tag", "");
                    if (tag.isEmpty()) {
                        tag = "rem-" + uniqueKey;
                    }

                    String category = rem.optString("category", "reminder");
                    String priority = rem.optString("priority", "high");
                    String routeUrl = rem.optString("route", "");
                    if (routeUrl.isEmpty()) {
                        routeUrl = resolveReminderRoute(rem);
                    }

                    int reqCode = EXACT_REQ_BASE + (Math.abs(uniqueKey.hashCode()) % 500000);
                    PendingIntent pi = buildExactAlarmPendingIntent(
                            context, reqCode, title,
                            buildReminderBody(title, note, dueDate, timeStr, leadMin),
                            tag, routeUrl, remId, category, priority, recurrence
                    );
                    scheduleExactTrigger(context, triggerMillis, reqCode, pi);
                    scheduledCodes.put(reqCode);
                    scheduledCount++;
                }
            }

            // Schedule any active snoozes for non-reminder items (cards, loans, etc.)
            JSONArray snoozeKeys = snoozedUntil.names();
            if (snoozeKeys != null) {
                for (int i = 0; i < snoozeKeys.length() && scheduledCount < MAX_EXACT_ALARMS; i++) {
                    String sKey = snoozeKeys.optString(i, "");
                    if (sKey.isEmpty() || completedIds.optBoolean(sKey, false)) continue;
                    long sTs = snoozedUntil.optLong(sKey, 0L);
                    if (sTs > now && sTs <= horizonEnd) {
                        int reqCode = EXACT_REQ_BASE + 510000 + (Math.abs(sKey.hashCode()) % 90000);
                        PendingIntent pi = buildExactAlarmPendingIntent(
                                context, reqCode,
                                "Snoozed LedgerMate Alert",
                                "Reminder snoozed earlier — tap to review.",
                                "snooze-" + sKey,
                                "./?route=notifications&id=" + sKey,
                                sKey, "snooze", "high", "none"
                        );
                        scheduleExactTrigger(context, sTs, reqCode, pi);
                        scheduledCodes.put(reqCode);
                        scheduledCount++;
                    }
                }
            }

            prefs.edit()
                    .putString(KEY_ALARM_MANIFEST, scheduledCodes.toString())
                    .putInt(KEY_LAST_SCHEDULE_COUNT, scheduledCount)
                    .putLong(KEY_LAST_SYNC_AT, now)
                    .apply();
            LedgerMateDuesWidget.refreshAllWidgets(context);
        } catch (Exception ignored) {}
    }

    public static PendingIntent buildExactAlarmPendingIntent(
            Context context,
            int requestCode,
            String title,
            String body,
            String tag,
            String targetUrl,
            String reminderId,
            String category,
            String priority,
            String recurrence
    ) {
        Intent intent = new Intent(context, ExactAlarmReceiver.class);
        intent.setAction("com.jeeva.ledgermate.EXACT_REMINDER_" + requestCode);
        intent.putExtra(ExactAlarmReceiver.EXTRA_TITLE, title);
        intent.putExtra(ExactAlarmReceiver.EXTRA_BODY, body);
        intent.putExtra(ExactAlarmReceiver.EXTRA_TAG, tag);
        intent.putExtra(ExactAlarmReceiver.EXTRA_TARGET_URL, targetUrl);
        intent.putExtra(ExactAlarmReceiver.EXTRA_REMINDER_ID, reminderId);
        intent.putExtra(ExactAlarmReceiver.EXTRA_CATEGORY, category);
        intent.putExtra(ExactAlarmReceiver.EXTRA_PRIORITY, priority);
        intent.putExtra(ExactAlarmReceiver.EXTRA_RECURRENCE, recurrence);
        intent.putExtra(ExactAlarmReceiver.EXTRA_REQ_CODE, requestCode);

        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getBroadcast(context, requestCode, intent, flags);
    }

    public static void scheduleSnooze(
            Context context,
            String reminderId,
            String title,
            String body,
            String targetUrl,
            String tag,
            String category,
            long delayMillis
    ) {
        if (context == null) return;
        long triggerAt = System.currentTimeMillis() + Math.max(60_000L, delayMillis);
        String key = (reminderId != null && !reminderId.isEmpty()) ? reminderId : tag;

        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        JSONObject snoozed = parseJsonObjectSafe(prefs.getString(KEY_SNOOZED_UNTIL, "{}"));
        try {
            snoozed.put(key, triggerAt);
            prefs.edit().putString(KEY_SNOOZED_UNTIL, snoozed.toString()).apply();
        } catch (Exception ignored) {}

        int reqCode = EXACT_REQ_BASE + 510000 + (Math.abs(key.hashCode()) % 90000);
        PendingIntent pi = buildExactAlarmPendingIntent(
                context, reqCode, title, body, "snooze-" + tag, targetUrl, reminderId, category, "high", "none"
        );
        scheduleExactTrigger(context, triggerAt, reqCode, pi);
    }

    private static void cancelScheduledExactAlarms(Context context, SharedPreferences prefs) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        String manifestStr = prefs.getString(KEY_ALARM_MANIFEST, "[]");
        try {
            JSONArray arr = new JSONArray(manifestStr);
            int flags = PendingIntent.FLAG_NO_CREATE;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                flags |= PendingIntent.FLAG_IMMUTABLE;
            }
            for (int i = 0; i < arr.length(); i++) {
                int reqCode = arr.optInt(i, -1);
                if (reqCode < 0) continue;
                Intent intent = new Intent(context, ExactAlarmReceiver.class);
                intent.setAction("com.jeeva.ledgermate.EXACT_REMINDER_" + reqCode);
                PendingIntent pi = PendingIntent.getBroadcast(context, reqCode, intent, flags);
                if (pi != null) {
                    am.cancel(pi);
                    pi.cancel();
                }
            }
        } catch (Exception ignored) {}
    }

    private static String resolveReminderRoute(JSONObject rem) {
        String cardId = rem.optString("cardId", "");
        if (!cardId.isEmpty()) return "./?route=credit-cards&id=" + cardId + "#page-credit-cards";
        String vehicleId = rem.optString("vehicleId", "");
        if (!vehicleId.isEmpty()) return "./?route=vehicles&id=" + vehicleId + "#page-vehicles";
        String remId = rem.optString("id", "");
        if (!remId.isEmpty()) return "./?route=notifications&id=" + remId;
        return "./?route=notifications";
    }

    private static String buildReminderBody(String title, String note, String dueDate, String timeStr, int leadMin) {
        StringBuilder sb = new StringBuilder();
        if (leadMin > 0) {
            if (leadMin >= 1440) sb.append("In 1 day");
            else if (leadMin >= 60) sb.append("In ").append(leadMin / 60).append(" hr");
            else sb.append("In ").append(leadMin).append(" min");
            sb.append(" • ");
        } else {
            sb.append("Scheduled for ").append(dueDate).append(" at ").append(timeStr);
        }
        if (note != null && !note.trim().isEmpty()) {
            sb.append(" — ").append(note.trim());
        }
        return sb.toString();
    }

    private static long parseLocalDateTime(String dateStr, String timeStr) {
        try {
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US);
            sdf.setLenient(false);
            Date parsed = sdf.parse(dateStr.trim() + " " + timeStr.trim());
            return parsed != null ? parsed.getTime() : 0L;
        } catch (Exception e) {
            return 0L;
        }
    }

    private static long advanceRecurringTimestamp(long baseMillis, String recurrence, long nowMillis) {
        Calendar cal = Calendar.getInstance();
        cal.setTimeInMillis(baseMillis);
        String r = recurrence.toLowerCase(Locale.US);
        int safety = 0;
        while (cal.getTimeInMillis() < nowMillis - 60_000L && safety++ < 400) {
            if ("daily".equals(r)) {
                cal.add(Calendar.DAY_OF_YEAR, 1);
            } else if ("weekly".equals(r)) {
                cal.add(Calendar.WEEK_OF_YEAR, 1);
            } else if ("monthly".equals(r)) {
                cal.add(Calendar.MONTH, 1);
            } else if ("yearly".equals(r)) {
                cal.add(Calendar.YEAR, 1);
            } else {
                break;
            }
        }
        return cal.getTimeInMillis();
    }

    static JSONObject parseJsonObjectSafe(String raw) {
        try {
            return (raw != null && !raw.trim().isEmpty()) ? new JSONObject(raw) : new JSONObject();
        } catch (Exception e) {
            return new JSONObject();
        }
    }
}
