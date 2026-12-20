package com.jeeva.ledgermate;

import android.app.Notification;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.provider.Settings;
import android.service.notification.NotificationListenerService;
import android.service.notification.StatusBarNotification;
import org.json.JSONArray;
import org.json.JSONObject;

import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Opt-in 100% on-device Bank & UPI transaction notification listener.
 * Zero notification contents leave the device; extracted drafts wait locally
 * in SharedPreferences until the user reviews and confirms them inside LedgerMate.
 */
public class UpiNotificationListener extends NotificationListenerService {

    public static final String PREFS_NAME = "LedgerMateUpiCapturePrefs";
    public static final String KEY_ENABLED = "lm_upi_autocapture_enabled";
    public static final String KEY_DRAFTS = "lm_upi_captured_drafts";
    private static final String KEY_LAST_SIG = "lm_upi_last_sig";
    private static final String KEY_LAST_TS = "lm_upi_last_ts";

    private static final Pattern INR_PATTERN = Pattern.compile(
            "(?:Rs\\.?|INR|₹)\\s*([\\d,]+(?:\\.\\d{1,2})?)",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern DEBIT_PATTERN = Pattern.compile(
            "\\b(debited|paid|sent|spent|withdrawn|purchase|txn\\s+of|debited\\s+by)\\b",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern CREDIT_PATTERN = Pattern.compile(
            "\\b(credited|received|deposited|refund|cashback|salary)\\b",
            Pattern.CASE_INSENSITIVE
    );
    private static final Pattern MERCHANT_PATTERN = Pattern.compile(
            "(?:to|at|towards|vpa|from|by)\\s+([A-Za-z0-9@._\\- ]{3,36})",
            Pattern.CASE_INSENSITIVE
    );

    public static boolean isCaptureEnabled(Context context) {
        if (context == null) return false;
        return context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .getBoolean(KEY_ENABLED, false);
    }

    public static void setCaptureEnabled(Context context, boolean enabled) {
        if (context == null) return;
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_ENABLED, enabled)
                .apply();
    }

    public static boolean isNotificationAccessGranted(Context context) {
        if (context == null) return false;
        try {
            String flat = Settings.Secure.getString(context.getContentResolver(), "enabled_notification_listeners");
            if (flat == null || flat.isEmpty()) return false;
            ComponentName cn = new ComponentName(context, UpiNotificationListener.class);
            return flat.contains(cn.flattenToString()) || flat.contains(context.getPackageName() + "/.UpiNotificationListener");
        } catch (Throwable t) {
            return false;
        }
    }

    public static synchronized String consumeCapturedDrafts(Context context) {
        if (context == null) return "[]";
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_DRAFTS, "[]");
        prefs.edit().remove(KEY_DRAFTS).apply();
        return raw != null && !raw.isEmpty() ? raw : "[]";
    }

    @Override
    public void onNotificationPosted(StatusBarNotification sbn) {
        if (sbn == null) return;
        if (!isCaptureEnabled(this)) return;

        String pkg = sbn.getPackageName();
        if (getPackageName().equals(pkg)) return;

        Notification n = sbn.getNotification();
        if (n == null || n.extras == null) return;

        Bundle extras = n.extras;
        CharSequence titleCs = extras.getCharSequence(Notification.EXTRA_TITLE);
        CharSequence textCs = extras.getCharSequence(Notification.EXTRA_BIG_TEXT);
        if (textCs == null || textCs.length() == 0) {
            textCs = extras.getCharSequence(Notification.EXTRA_TEXT);
        }

        String title = titleCs != null ? titleCs.toString().trim() : "";
        String body = textCs != null ? textCs.toString().trim() : "";
        String combined = (title + " " + body).trim();
        if (combined.length() < 8) return;

        boolean isDebit = DEBIT_PATTERN.matcher(combined).find();
        boolean isCredit = CREDIT_PATTERN.matcher(combined).find();
        if (!isDebit && !isCredit) return;

        Matcher mAmt = INR_PATTERN.matcher(combined);
        if (!mAmt.find()) return;
        double amount = 0;
        try {
            amount = Double.parseDouble(mAmt.group(1).replace(",", ""));
        } catch (NumberFormatException ignored) {}
        if (amount <= 0 || amount > 10000000) return;

        String type = isDebit && !isCredit ? "out" : (isCredit && !isDebit ? "in" : "out");
        String note = title;
        Matcher mMerch = MERCHANT_PATTERN.matcher(combined);
        if (mMerch.find()) {
            String candidate = mMerch.group(1).trim().replaceAll("\\s+", " ");
            if (candidate.length() >= 3) note = candidate;
        }
        if (note.isEmpty()) note = "UPI / Bank Alert";

        long now = System.currentTimeMillis();
        String sig = String.format(Locale.US, "%s|%.2f|%s", type, amount, note.toLowerCase(Locale.US));

        synchronized (UpiNotificationListener.class) {
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            String lastSig = prefs.getString(KEY_LAST_SIG, "");
            long lastTs = prefs.getLong(KEY_LAST_TS, 0L);
            if (sig.equals(lastSig) && (now - lastTs) < 90000L) {
                return;
            }

            try {
                JSONArray arr = new JSONArray(prefs.getString(KEY_DRAFTS, "[]"));
                JSONObject item = new JSONObject();
                item.put("id", "upi_" + now);
                item.put("type", type);
                item.put("amount", Math.round(amount * 100.0) / 100.0);
                item.put("note", note.length() > 64 ? note.substring(0, 64) : note);
                item.put("sourceApp", pkg != null ? pkg : "");
                item.put("capturedAt", now);
                arr.put(item);

                // Keep only most recent 25 drafts locally
                if (arr.length() > 25) {
                    JSONArray trimmed = new JSONArray();
                    for (int i = arr.length() - 25; i < arr.length(); i++) {
                        trimmed.put(arr.get(i));
                    }
                    arr = trimmed;
                }

                prefs.edit()
                        .putString(KEY_DRAFTS, arr.toString())
                        .putString(KEY_LAST_SIG, sig)
                        .putLong(KEY_LAST_TS, now)
                        .apply();
            } catch (Exception ignored) {}
        }
    }
}
