package com.jeeva.ledgermate;

import android.content.Context;
import android.content.SharedPreferences;
import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.net.URLEncoder;
import java.text.SimpleDateFormat;
import java.util.Calendar;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Periodic WorkManager fallback + Daily Digest evaluator.
 * Evaluates user reminders, credit cards, personal & EMI loans, budgets,
 * subscriptions, vehicle alerts, and trips natively from offline SharedPreferences
 * when the WebView is closed. Routes every notification straight to its target screen.
 */
public class BackgroundReminderWorker extends Worker {

    public static final String PREFS_NAME = "ledgermate_reminders_store";
    public static final String KEY_DUES_PAYLOAD = "active_dues_payload";
    private static final String KEY_ALERT_HISTORY = "lm_alert_history_v2";
    private static final long DEDUPE_RETENTION_MS = 30L * 24L * 60L * 60L * 1000L;

    public BackgroundReminderWorker(@NonNull Context context, @NonNull WorkerParameters workerParams) {
        super(context, workerParams);
    }

    @NonNull
    @Override
    public Result doWork() {
        evaluateAndTriggerAlerts(getApplicationContext());
        return Result.success();
    }

    public static void evaluateAndTriggerAlerts(Context context) {
        if (context == null || !NotificationHelper.hasPostPermission(context)) return;

        NotificationHelper.ensureChannels(context);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
        String jsonStr = prefs.getString(KEY_DUES_PAYLOAD, null);
        if (jsonStr == null || jsonStr.isEmpty()) return;

        try {
            JSONObject payload = new JSONObject(jsonStr);
            JSONObject completedIds = NotificationScheduler.parseJsonObjectSafe(
                    prefs.getString(NotificationScheduler.KEY_COMPLETED_IDS, "{}")
            );
            JSONObject snoozedUntil = NotificationScheduler.parseJsonObjectSafe(
                    prefs.getString(NotificationScheduler.KEY_SNOOZED_UNTIL, "{}")
            );
            JSONObject alertHistory = NotificationScheduler.parseJsonObjectSafe(
                    prefs.getString(KEY_ALERT_HISTORY, "{}")
            );

            long nowMs = System.currentTimeMillis();
            pruneOldAlertHistory(alertHistory, nowMs);

            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
            String todayStr = sdf.format(new Date(nowMs));
            long todayMidnight = sdf.parse(todayStr).getTime();

            // 1. User Reminders (respect exact scheduled time so morning sweep never spoils afternoon alerts)
            JSONArray reminders = payload.optJSONArray("reminders");
            if (reminders != null) {
                for (int i = 0; i < reminders.length(); i++) {
                    JSONObject rem = reminders.optJSONObject(i);
                    if (rem == null || rem.optBoolean("completed", false)) continue;

                    String remId = rem.optString("id", "");
                    if (!remId.isEmpty() && completedIds.optBoolean(remId, false)) continue;
                    if (!remId.isEmpty() && isSnoozed(snoozedUntil, remId, nowMs)) continue;

                    String dueDate = rem.optString("dueDate", "");
                    if (dueDate.isEmpty()) continue;

                    String timeStr = rem.optString("time", "09:00");
                    if (timeStr.isEmpty()) timeStr = "09:00";

                    int leadMin = rem.optInt("leadMinutes", 0);
                    long scheduledAt = parseDateTimeMs(dueDate, timeStr) - (Math.max(0, leadMin) * 60_000L);
                    if (scheduledAt <= 0L) continue;

                    // Do not fire before scheduled exact time; ExactAlarmReceiver will handle it on time
                    if (nowMs < scheduledAt) continue;

                    // Only auto-notify for today or recent missed (within 7 days) unless recurring
                    long diffDays = TimeUnit.MILLISECONDS.toDays(sdf.parse(dueDate).getTime() - todayMidnight);
                    if (diffDays < -7) continue;

                    String title = rem.optString("title", "LedgerMate Reminder");
                    String note = rem.optString("note", "");
                    String category = rem.optString("category", "reminder");
                    String priority = rem.optString("priority", "high");
                    String dedupeKey = "rem_" + (!remId.isEmpty() ? remId : title) + "_" + dueDate + "_" + timeStr;

                    if (canTrigger(alertHistory, dedupeKey, todayStr)) {
                        String body = note.isEmpty()
                                ? "Due " + (diffDays == 0 ? "today at " + timeStr : dueDate + " (" + Math.abs(diffDays) + "d ago)")
                                : note;
                        String targetUrl = rem.optString("route", "");
                        if (targetUrl.isEmpty()) {
                            String cardId = rem.optString("cardId", "");
                            String vehicleId = rem.optString("vehicleId", "");
                            if (!cardId.isEmpty()) {
                                targetUrl = "./?route=credit-cards&id=" + enc(cardId) + "#page-credit-cards";
                            } else if (!vehicleId.isEmpty()) {
                                targetUrl = "./?route=vehicles&id=" + enc(vehicleId) + "#page-vehicles";
                            } else if (!remId.isEmpty()) {
                                targetUrl = "./?route=notifications&id=" + enc(remId);
                            } else {
                                targetUrl = "./?route=notifications";
                            }
                        }

                        NotificationHelper.dispatch(
                                context,
                                "Reminder: " + title,
                                body,
                                dedupeKey,
                                targetUrl,
                                remId,
                                category,
                                priority,
                                true
                        );
                        markTriggered(alertHistory, dedupeKey, todayStr, nowMs);
                    }
                }
            }

            // Restrict automated passive digest alerts (cards, loans, budgets, vehicles, trips) to >= 08:00 AM
            int currentHour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY);
            if (currentHour >= 8) {

                // 2. Credit Cards Bill Due ([-7, 3] days) & Statement Generation / CIBIL Alerts
                JSONArray cards = payload.optJSONArray("creditCards");
                if (cards != null) {
                    for (int i = 0; i < cards.length(); i++) {
                        JSONObject card = cards.optJSONObject(i);
                        if (card == null) continue;
                        double balance = card.optDouble("balance", 0);
                        String dueDate = card.optString("dueDate", "");
                        if (balance <= 0 || dueDate.isEmpty()) continue;

                        long diffDays = TimeUnit.MILLISECONDS.toDays(sdf.parse(dueDate).getTime() - todayMidnight);
                        if (diffDays <= 3 && diffDays >= -7) {
                            String id = card.optString("id", card.optString("name", "card" + i));
                            String remId = card.optString("reminderId", "rem_cc_" + id);
                            if (completedIds.optBoolean(remId, false) || completedIds.optBoolean(id, false)) continue;
                            if (isSnoozed(snoozedUntil, remId, nowMs) || isSnoozed(snoozedUntil, id, nowMs)) continue;
                            String name = card.optString("name", "Credit Card");
                            boolean autopay = card.optBoolean("autopay", false);
                            String dedupeKey = "cc_" + id + "_" + dueDate + "_" + todayStr;
                            if (canTrigger(alertHistory, dedupeKey, todayStr)) {
                                String when = diffDays < 0 ? Math.abs(diffDays) + "d overdue!" : (diffDays == 0 ? "DUE TODAY!" : "Due in " + diffDays + "d");
                                String msg = name + " bill of ₹" + Math.round(balance) + " — " + when + (autopay ? " (Auto-Pay enabled)" : "");
                                NotificationHelper.dispatch(
                                        context,
                                        autopay ? "Credit Card Auto-Pay Check" : "Credit Card Payment",
                                        msg,
                                        dedupeKey,
                                        "./?route=credit-cards&id=" + enc(id) + "&act=pay#page-credit-cards",
                                        remId,
                                        "credit",
                                        "high",
                                        true
                                );
                                markTriggered(alertHistory, dedupeKey, todayStr, nowMs);
                            }
                        }
                    }
                }

                // 2b. Credit Card Statement Dates & Pre-Statement Utilization Warnings
                JSONArray cycles = payload.optJSONArray("cardCycles");
                if (cycles != null) {
                    for (int i = 0; i < cycles.length(); i++) {
                        JSONObject cyc = cycles.optJSONObject(i);
                        if (cyc == null) continue;
                        String id = cyc.optString("id", "card" + i);
                        String name = cyc.optString("name", "Credit Card");
                        String stmtDate = cyc.optString("nextStatementDate", "");
                        if (stmtDate.isEmpty() || cyc.optBoolean("statementClosedToday", false)) continue;

                        long stmtDiff = TimeUnit.MILLISECONDS.toDays(sdf.parse(stmtDate).getTime() - todayMidnight);
                        int utilPct = cyc.optInt("utilizationPct", 0);
                        int utilThresh = cyc.optInt("utilThresholdPct", 30);

                        if (cyc.optBoolean("statementAlert", true) && (stmtDiff == 0 || stmtDiff == 1)) {
                            String stmtRemId = cyc.optString("stmtReminderId", "rem_cc_stmt_" + id);
                            if (!completedIds.optBoolean(stmtRemId, false) && !isSnoozed(snoozedUntil, stmtRemId, nowMs)) {
                                String dedupeKey = "cc_stmt_" + id + "_" + stmtDate + "_" + todayStr;
                                if (canTrigger(alertHistory, dedupeKey, todayStr)) {
                                    double unbilled = cyc.optDouble("unbilledSpend", 0);
                                    String msg = stmtDiff == 0
                                            ? name + " statement generates TODAY!" + (unbilled > 0 ? " (₹" + Math.round(unbilled) + " unbilled)" : " Verify & log bill.")
                                            : name + " statement closes tomorrow (" + stmtDate + ").";
                                    NotificationHelper.dispatch(
                                            context,
                                            "Card Statement Date",
                                            msg,
                                            dedupeKey,
                                            "./?route=credit-cards&id=" + enc(id) + "&act=stmt#page-credit-cards",
                                            stmtRemId,
                                            "credit",
                                            "medium",
                                            true
                                    );
                                    markTriggered(alertHistory, dedupeKey, todayStr, nowMs);
                                }
                            }
                        } else if (cyc.optBoolean("preStatementUtilAlert", true) && stmtDiff == 2 && utilPct >= utilThresh) {
                            String dedupeKey = "cc_cibil_" + id + "_" + stmtDate + "_" + todayStr;
                            if (canTrigger(alertHistory, dedupeKey, todayStr)) {
                                String msg = name + " utilization is " + utilPct + "% (target <" + utilThresh + "%). Pay down before " + stmtDate + " statement cut-off!";
                                NotificationHelper.dispatch(
                                        context,
                                        "CIBIL Utilization Alert",
                                        msg,
                                        dedupeKey,
                                        "./?route=credit-cards&id=" + enc(id) + "&act=pay#page-credit-cards",
                                        "rem_cc_cibil_" + id,
                                        "credit",
                                        "high",
                                        true
                                );
                                markTriggered(alertHistory, dedupeKey, todayStr, nowMs);
                            }
                        }
                    }
                }

                // 3a. Personal Loans ([-7, 3] days)
                JSONArray loans = payload.optJSONArray("loans");
                if (loans != null) {
                    for (int i = 0; i < loans.length(); i++) {
                        JSONObject loan = loans.optJSONObject(i);
                        if (loan == null || "settled".equalsIgnoreCase(loan.optString("status", ""))) continue;
                        String dueDate = loan.optString("dueDate", "");
                        if (dueDate.isEmpty()) continue;

                        long diffDays = TimeUnit.MILLISECONDS.toDays(sdf.parse(dueDate).getTime() - todayMidnight);
                        if (diffDays <= 3 && diffDays >= -7) {
                            String id = loan.optString("id", "loan" + i);
                            if (isSnoozed(snoozedUntil, id, nowMs)) continue;
                            String person = loan.optString("person", "Contact");
                            double remAmt = loan.optDouble("remaining", 0);
                            String dedupeKey = "loan_" + id + "_" + dueDate + "_" + todayStr;
                            if (canTrigger(alertHistory, dedupeKey, todayStr)) {
                                String when = diffDays < 0 ? Math.abs(diffDays) + "d overdue!" : (diffDays == 0 ? "DUE TODAY!" : "Due in " + diffDays + "d");
                                String msg = "Settlement with " + person + " (₹" + Math.round(remAmt) + ") — " + when;
                                NotificationHelper.dispatch(
                                        context,
                                        "Loan Settlement Due",
                                        msg,
                                        dedupeKey,
                                        "./?route=loans&id=" + enc(id) + "&tab=personal#page-loans",
                                        id,
                                        "loan",
                                        "high",
                                        true
                                );
                                markTriggered(alertHistory, dedupeKey, todayStr, nowMs);
                            }
                        }
                    }
                }

                // 3b. Bank / EMI Loans
                JSONArray emis = payload.optJSONArray("emiLoans");
                if (emis != null) {
                    for (int i = 0; i < emis.length(); i++) {
                        JSONObject emi = emis.optJSONObject(i);
                        if (emi == null) continue;
                        String dueDate = emi.optString("nextDueDate", emi.optString("dueDate", ""));
                        if (dueDate.isEmpty()) continue;

                        long diffDays = TimeUnit.MILLISECONDS.toDays(sdf.parse(dueDate).getTime() - todayMidnight);
                        if (diffDays <= 3 && diffDays >= -7) {
                            String id = emi.optString("id", "emi" + i);
                            if (isSnoozed(snoozedUntil, id, nowMs)) continue;
                            String name = emi.optString("name", emi.optString("lender", "EMI Loan"));
                            double amt = emi.optDouble("emiAmount", emi.optDouble("emi", 0));
                            String dedupeKey = "emi_" + id + "_" + dueDate + "_" + todayStr;
                            if (canTrigger(alertHistory, dedupeKey, todayStr)) {
                                String when = diffDays < 0 ? Math.abs(diffDays) + "d overdue!" : (diffDays == 0 ? "DUE TODAY!" : "Due in " + diffDays + "d");
                                String msg = name + " EMI (₹" + Math.round(amt) + ") — " + when;
                                NotificationHelper.dispatch(
                                        context,
                                        "EMI Installment Due",
                                        msg,
                                        dedupeKey,
                                        "./?route=loans&id=" + enc(id) + "&tab=emi#page-loans",
                                        id,
                                        "emi",
                                        "high",
                                        true
                                );
                                markTriggered(alertHistory, dedupeKey, todayStr, nowMs);
                            }
                        }
                    }
                }

                // 4. Budget Threshold Alerts (85% warning, 100% exceeded)
                JSONArray budgets = payload.optJSONArray("budgets");
                if (budgets != null) {
                    for (int i = 0; i < budgets.length(); i++) {
                        JSONObject b = budgets.optJSONObject(i);
                        if (b == null) continue;
                        String category = b.optString("category", "General");
                        double limit = b.optDouble("limit", 0);
                        double spent = b.optDouble("spent", 0);
                        if (limit <= 0) continue;

                        int pct = (int) Math.round((spent / limit) * 100.0);
                        if (pct >= 85) {
                            String level = pct >= 100 ? "exceeded" : "warn";
                            String dedupeKey = "budget_" + todayStr.substring(0, 7) + "_" + category + "_" + level;
                            if (canTrigger(alertHistory, dedupeKey, todayStr.substring(0, 7))) {
                                String title = pct >= 100 ? "Budget Exceeded: " + category : "Budget Warning: " + category;
                                String msg = category + " spending is at " + pct + "% (₹" + Math.round(spent) + " / ₹" + Math.round(limit) + ")";
                                NotificationHelper.dispatch(
                                        context,
                                        title,
                                        msg,
                                        dedupeKey,
                                        "./?route=budgets&category=" + enc(category),
                                        "",
                                        "budget",
                                        pct >= 100 ? "high" : "normal",
                                        false
                                );
                                markTriggered(alertHistory, dedupeKey, todayStr.substring(0, 7), nowMs);
                            }
                        }
                    }
                }

                // 5. Subscriptions ([0, 3] days)
                JSONArray subs = payload.optJSONArray("subscriptions");
                if (subs != null) {
                    for (int i = 0; i < subs.length(); i++) {
                        JSONObject sub = subs.optJSONObject(i);
                        if (sub == null) continue;
                        String nextDate = sub.optString("nextBillingDate", sub.optString("dueDate", ""));
                        if (nextDate.isEmpty()) continue;

                        long diffDays = TimeUnit.MILLISECONDS.toDays(sdf.parse(nextDate).getTime() - todayMidnight);
                        if (diffDays <= 3 && diffDays >= 0) {
                            String id = sub.optString("id", "sub" + i);
                            String name = sub.optString("name", "Subscription");
                            double amt = sub.optDouble("amount", 0);
                            String dedupeKey = "sub_" + id + "_" + nextDate + "_" + todayStr;
                            if (canTrigger(alertHistory, dedupeKey, todayStr)) {
                                String when = diffDays == 0 ? "renews TODAY" : "renews in " + diffDays + "d";
                                NotificationHelper.dispatch(
                                        context,
                                        "Subscription Renewal: " + name,
                                        name + " (₹" + Math.round(amt) + ") " + when,
                                        dedupeKey,
                                        "./?route=subscriptions&id=" + enc(id) + "#page-subscriptions",
                                        id,
                                        "subscription",
                                        diffDays == 0 ? "high" : "normal",
                                        true
                                );
                                markTriggered(alertHistory, dedupeKey, todayStr, nowMs);
                            }
                        }
                    }
                }

                // 6. Vehicles (Service / Insurance / PUC alerts)
                JSONArray vehicles = payload.optJSONArray("vehicles");
                if (vehicles != null) {
                    for (int i = 0; i < vehicles.length(); i++) {
                        JSONObject v = vehicles.optJSONObject(i);
                        if (v == null) continue;
                        String id = v.optString("id", "veh" + i);
                        String vName = v.optString("name", "Vehicle");
                        String alertTitle = v.optString("alertTitle", "");
                        String dueDate = v.optString("dueDate", "");
                        if (dueDate.isEmpty() || alertTitle.isEmpty()) continue;

                        long diffDays = TimeUnit.MILLISECONDS.toDays(sdf.parse(dueDate).getTime() - todayMidnight);
                        if (diffDays <= 7 && diffDays >= -7) {
                            String dedupeKey = "veh_" + id + "_" + dueDate + "_" + todayStr;
                            if (canTrigger(alertHistory, dedupeKey, todayStr)) {
                                String when = diffDays < 0 ? Math.abs(diffDays) + "d overdue" : (diffDays == 0 ? "due TODAY" : "due in " + diffDays + "d");
                                NotificationHelper.dispatch(
                                        context,
                                        "Vehicle Alert: " + vName,
                                        alertTitle + " — " + when,
                                        dedupeKey,
                                        "./?route=vehicles&id=" + enc(id) + "#page-vehicles",
                                        id,
                                        "vehicle",
                                        diffDays <= 1 ? "high" : "normal",
                                        true
                                );
                                markTriggered(alertHistory, dedupeKey, todayStr, nowMs);
                            }
                        }
                    }
                }

                // 7. Trips ([0, 2] days)
                JSONArray trips = payload.optJSONArray("trips");
                if (trips != null) {
                    for (int i = 0; i < trips.length(); i++) {
                        JSONObject tr = trips.optJSONObject(i);
                        if (tr == null) continue;
                        String id = tr.optString("id", "trip" + i);
                        String name = tr.optString("name", "Upcoming Trip");
                        String startDate = tr.optString("startDate", "");
                        if (startDate.isEmpty()) continue;

                        long diffDays = TimeUnit.MILLISECONDS.toDays(sdf.parse(startDate).getTime() - todayMidnight);
                        if (diffDays <= 2 && diffDays >= 0) {
                            String dedupeKey = "trip_" + id + "_" + startDate + "_" + todayStr;
                            if (canTrigger(alertHistory, dedupeKey, todayStr)) {
                                String when = diffDays == 0 ? "starts TODAY!" : "starts in " + diffDays + "d";
                                NotificationHelper.dispatch(
                                        context,
                                        "Trip Reminder: " + name,
                                        name + " " + when + " Review itinerary & expenses.",
                                        dedupeKey,
                                        "./?route=trips&id=" + enc(id) + "#page-trips",
                                        id,
                                        "trip",
                                        "normal",
                                        false
                                );
                                markTriggered(alertHistory, dedupeKey, todayStr, nowMs);
                            }
                        }
                    }
                }
            }

            prefs.edit().putString(KEY_ALERT_HISTORY, alertHistory.toString()).apply();
        } catch (Exception ignored) {}
    }

    private static boolean isSnoozed(JSONObject snoozedUntil, String id, long nowMs) {
        if (snoozedUntil == null || id == null || id.isEmpty()) return false;
        long ts = snoozedUntil.optLong(id, 0L);
        return ts > nowMs;
    }

    private static boolean canTrigger(JSONObject history, String key, String bucket) {
        JSONObject entry = history.optJSONObject(key);
        if (entry == null) return true;
        return !bucket.equals(entry.optString("bucket", ""));
    }

    private static void markTriggered(JSONObject history, String key, String bucket, long nowMs) {
        try {
            JSONObject obj = new JSONObject();
            obj.put("bucket", bucket);
            obj.put("ts", nowMs);
            history.put(key, obj);
        } catch (Exception ignored) {}
    }

    private static void pruneOldAlertHistory(JSONObject history, long nowMs) {
        if (history == null) return;
        Iterator<String> it = history.keys();
        while (it.hasNext()) {
            String k = it.next();
            JSONObject obj = history.optJSONObject(k);
            long ts = obj != null ? obj.optLong("ts", 0L) : 0L;
            if (ts <= 0L || (nowMs - ts) > DEDUPE_RETENTION_MS) {
                it.remove();
            }
        }
    }

    private static long parseDateTimeMs(String dateStr, String timeStr) {
        try {
            SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US);
            sdf.setLenient(false);
            Date d = sdf.parse(dateStr.trim() + " " + timeStr.trim());
            return d != null ? d.getTime() : 0L;
        } catch (Exception e) {
            return 0L;
        }
    }

    private static String enc(String val) {
        try {
            return URLEncoder.encode(val != null ? val : "", "UTF-8");
        } catch (Exception e) {
            return val != null ? val : "";
        }
    }
}
