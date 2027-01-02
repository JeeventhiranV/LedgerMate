package com.jeeva.ledgermate;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.service.notification.StatusBarNotification;
import androidx.core.app.NotificationCompat;
import androidx.core.content.ContextCompat;
import java.util.ArrayList;
import java.util.List;

/**
 * Centralized Notification Builder, Channel Manager, and Shade Action Coordinator.
 * Supports:
 *   - Multi-channel priority routing (Urgent Bills, Timed Reminders, Budgets/Modules, Sync Info)
 *   - Deterministic PendingIntent requestCodes (survives updates without collisions)
 *   - Direct screen deep-link payloads (target_url -> MainActivity.onNewIntent / cold boot)
 *   - Offline Shade Quick Actions (Mark Done, Snooze 1h, Pay Now)
 *   - InboxStyle summary stacking when 2+ notifications are active
 */
public final class NotificationHelper {

    public static final String CHANNEL_URGENT = "ledgermate_urgent_bills";
    public static final String CHANNEL_REMINDERS = "ledgermate_reminders_channel";
    public static final String CHANNEL_ALERTS = "ledgermate_alerts_channel";
    public static final String CHANNEL_INFO = "ledgermate_updates_channel";

    private static final String GROUP_KEY_LEDGERMATE = "com.jeeva.ledgermate.REMINDERS";
    private static final int SUMMARY_NOTIFICATION_ID = 990001;
    private static final int ACCENT_COLOR = Color.parseColor("#6366F1");

    private NotificationHelper() {}

    public static void ensureChannels(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;

        List<NotificationChannel> channels = new ArrayList<>();

        NotificationChannel urgent = new NotificationChannel(
                CHANNEL_URGENT,
                "Urgent Bills & Credit Cards",
                NotificationManager.IMPORTANCE_HIGH
        );
        urgent.setDescription("Immediate alerts for overdue bills, credit card dues, and loan EMIs");
        urgent.enableVibration(true);
        urgent.enableLights(true);
        urgent.setLightColor(ACCENT_COLOR);
        urgent.setShowBadge(true);
        channels.add(urgent);

        NotificationChannel reminders = new NotificationChannel(
                CHANNEL_REMINDERS,
                "Timed & Daily Reminders",
                NotificationManager.IMPORTANCE_HIGH
        );
        reminders.setDescription("Exact-time user reminders, daily digests, and subscription renewals");
        reminders.enableVibration(true);
        reminders.setShowBadge(true);
        channels.add(reminders);

        NotificationChannel alerts = new NotificationChannel(
                CHANNEL_ALERTS,
                "Budgets, Vehicles & Trips",
                NotificationManager.IMPORTANCE_DEFAULT
        );
        alerts.setDescription("Budget threshold warnings, vehicle service/insurance, and trip alerts");
        alerts.setShowBadge(true);
        channels.add(alerts);

        NotificationChannel info = new NotificationChannel(
                CHANNEL_INFO,
                "App Updates & Sync",
                NotificationManager.IMPORTANCE_LOW
        );
        info.setDescription("Background sync and application status updates");
        info.setShowBadge(false);
        channels.add(info);

        nm.createNotificationChannels(channels);
    }

    public static int stableId(String tag) {
        if (tag == null || tag.isEmpty()) return 10001;
        int hash = tag.hashCode() & 0x7fffffff;
        // Reserve high range for summary notification
        if (hash < 1000) hash += 1000;
        if (hash >= 990000) hash = 1000 + (hash % 980000);
        return hash;
    }

    public static String resolveChannel(String routeUrl, String category, String priority) {
        String p = priority != null ? priority.toLowerCase() : "";
        String c = category != null ? category.toLowerCase() : "";
        String r = routeUrl != null ? routeUrl.toLowerCase() : "";

        if ("high".equals(p) || "urgent".equals(p)
                || r.contains("credit-cards") || r.contains("loans")
                || c.contains("credit") || c.contains("emi") || c.contains("overdue")) {
            return CHANNEL_URGENT;
        }
        if (r.contains("budgets") || r.contains("vehicles") || r.contains("trips")
                || c.contains("budget") || c.contains("vehicle") || c.contains("trip")) {
            return CHANNEL_ALERTS;
        }
        return CHANNEL_REMINDERS;
    }

    public static boolean hasPostPermission(Context context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            return ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS)
                    == PackageManager.PERMISSION_GRANTED;
        }
        return true;
    }

    public static void dispatch(
            Context context,
            String title,
            String body,
            String tag,
            String targetUrl
    ) {
        dispatch(context, title, body, tag, targetUrl, "", "", "normal", true);
    }

    public static void dispatch(
            Context context,
            String title,
            String body,
            String tag,
            String targetUrl,
            String reminderId,
            String category,
            String priority,
            boolean enableQuickActions
    ) {
        if (context == null || !hasPostPermission(context)) return;

        ensureChannels(context);
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        String safeTitle = (title != null && !title.trim().isEmpty()) ? title.trim() : "LedgerMate Reminder";
        String safeBody = body != null ? body : "";
        String safeTag = (tag != null && !tag.trim().isEmpty()) ? tag.trim() : safeTitle;
        String resolvedUrl = (targetUrl != null && !targetUrl.trim().isEmpty()) ? targetUrl.trim() : "./";

        int notifId = stableId(safeTag);
        int baseReqCode = (notifId % 600000) * 10;

        int piFlags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            piFlags |= PendingIntent.FLAG_IMMUTABLE;
        }

        // 1. Primary tap PendingIntent -> opens MainActivity at exact target_url
        Intent contentIntent = new Intent(context, MainActivity.class);
        contentIntent.setAction("com.jeeva.ledgermate.OPEN_DEEP_LINK_" + notifId);
        contentIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        contentIntent.putExtra("target_url", resolvedUrl);
        contentIntent.putExtra("notif_tag", safeTag);
        PendingIntent contentPendingIntent = PendingIntent.getActivity(context, baseReqCode, contentIntent, piFlags);

        String channelId = resolveChannel(resolvedUrl, category, priority);
        int compatPriority = CHANNEL_URGENT.equals(channelId) || CHANNEL_REMINDERS.equals(channelId)
                ? NotificationCompat.PRIORITY_HIGH
                : NotificationCompat.PRIORITY_DEFAULT;

        android.app.Notification publicVersion = new NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_stat_ledgermate)
                .setColor(ACCENT_COLOR)
                .setContentTitle("LedgerMate")
                .setContentText("New reminder or bill due")
                .setAutoCancel(true)
                .build();

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, channelId)
                .setSmallIcon(R.drawable.ic_stat_ledgermate)
                .setColor(ACCENT_COLOR)
                .setContentTitle(safeTitle)
                .setContentText(safeBody)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(safeBody))
                .setPriority(compatPriority)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                .setPublicVersion(publicVersion)
                .setAutoCancel(true)
                .setGroup(GROUP_KEY_LEDGERMATE)
                .setContentIntent(contentPendingIntent);

        if (enableQuickActions) {
            // Action A: Pay Now (if card/loan) OR Mark Done (if reminder)
            boolean isPaymentScreen = resolvedUrl.contains("credit-cards") || resolvedUrl.contains("loans");
            if (isPaymentScreen) {
                String payUrl = resolvedUrl.contains("act=")
                        ? resolvedUrl
                        : (resolvedUrl.contains("?") ? resolvedUrl + "&act=pay" : resolvedUrl + "?act=pay");
                Intent payIntent = new Intent(context, MainActivity.class);
                payIntent.setAction("com.jeeva.ledgermate.PAY_DEEP_LINK_" + notifId);
                payIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
                payIntent.putExtra("target_url", payUrl);
                PendingIntent payPi = PendingIntent.getActivity(context, baseReqCode + 1, payIntent, piFlags);
                builder.addAction(0, "Pay Now", payPi);
            } else if (reminderId != null && !reminderId.isEmpty()) {
                Intent doneIntent = new Intent(context, NotificationActionReceiver.class);
                doneIntent.setAction(NotificationActionReceiver.ACTION_MARK_DONE);
                doneIntent.putExtra(NotificationActionReceiver.EXTRA_NOTIF_ID, notifId);
                doneIntent.putExtra(NotificationActionReceiver.EXTRA_REMINDER_ID, reminderId);
                doneIntent.putExtra(NotificationActionReceiver.EXTRA_TAG, safeTag);
                doneIntent.putExtra(NotificationActionReceiver.EXTRA_CATEGORY, category);
                PendingIntent donePi = PendingIntent.getBroadcast(context, baseReqCode + 1, doneIntent, piFlags);
                builder.addAction(0, "Mark Done", donePi);
            }

            // Action B: Snooze 1 Hour
            Intent snoozeIntent = new Intent(context, NotificationActionReceiver.class);
            snoozeIntent.setAction(NotificationActionReceiver.ACTION_SNOZE_1H);
            snoozeIntent.putExtra(NotificationActionReceiver.EXTRA_NOTIF_ID, notifId);
            snoozeIntent.putExtra(NotificationActionReceiver.EXTRA_REMINDER_ID, reminderId != null ? reminderId : "");
            snoozeIntent.putExtra(NotificationActionReceiver.EXTRA_TITLE, safeTitle);
            snoozeIntent.putExtra(NotificationActionReceiver.EXTRA_BODY, safeBody);
            snoozeIntent.putExtra(NotificationActionReceiver.EXTRA_TARGET_URL, resolvedUrl);
            snoozeIntent.putExtra(NotificationActionReceiver.EXTRA_TAG, safeTag);
            snoozeIntent.putExtra(NotificationActionReceiver.EXTRA_CATEGORY, category != null ? category : "");
            PendingIntent snoozePi = PendingIntent.getBroadcast(context, baseReqCode + 2, snoozeIntent, piFlags);
            builder.addAction(0, "Snooze 1h", snoozePi);
        }

        nm.notify(notifId, builder.build());
        updateSummaryIfNeeded(context, nm, piFlags);
    }

    private static void updateSummaryIfNeeded(Context context, NotificationManager nm, int piFlags) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) return;
        try {
            StatusBarNotification[] active = nm.getActiveNotifications();
            if (active == null) return;

            List<String> lines = new ArrayList<>();
            for (StatusBarNotification sbn : active) {
                if (sbn.getId() == SUMMARY_NOTIFICATION_ID) continue;
                if (sbn.getNotification() != null && GROUP_KEY_LEDGERMATE.equals(sbn.getNotification().getGroup())) {
                    CharSequence t = sbn.getNotification().extras != null
                            ? sbn.getNotification().extras.getCharSequence("android.title")
                            : null;
                    if (t != null) lines.add(t.toString());
                }
            }

            if (lines.size() < 2) {
                nm.cancel(SUMMARY_NOTIFICATION_ID);
                return;
            }

            NotificationCompat.InboxStyle inbox = new NotificationCompat.InboxStyle()
                    .setBigContentTitle(lines.size() + " LedgerMate Alerts")
                    .setSummaryText("Tap to review reminders & dues");
            int limit = Math.min(lines.size(), 5);
            for (int i = 0; i < limit; i++) {
                inbox.addLine(lines.get(i));
            }

            Intent summaryTap = new Intent(context, MainActivity.class);
            summaryTap.setAction("com.jeeva.ledgermate.OPEN_NOTIF_SUMMARY");
            summaryTap.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            summaryTap.putExtra("target_url", "./?route=notifications");
            PendingIntent summaryPi = PendingIntent.getActivity(context, SUMMARY_NOTIFICATION_ID, summaryTap, piFlags);

            NotificationCompat.Builder summary = new NotificationCompat.Builder(context, CHANNEL_REMINDERS)
                    .setSmallIcon(R.drawable.ic_stat_ledgermate)
                    .setColor(ACCENT_COLOR)
                    .setContentTitle("LedgerMate")
                    .setContentText(lines.size() + " reminders and dues pending")
                    .setStyle(inbox)
                    .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
                    .setGroup(GROUP_KEY_LEDGERMATE)
                    .setGroupSummary(true)
                    .setAutoCancel(true)
                    .setContentIntent(summaryPi);

            nm.notify(SUMMARY_NOTIFICATION_ID, summary.build());
        } catch (Throwable ignored) {
            // Avoid failing notification delivery if OEM restricts StatusBarNotification query
        }
    }
}
