package com.jeeva.ledgermate;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.widget.RemoteViews;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Native Android Home Screen Widget displaying upcoming Credit Card bills,
 * Loan EMIs, and Timed Reminders offline from SharedPreferences, with
 * 1-tap deep-link launch into the exact screen.
 */
public class LedgerMateDuesWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (context == null || appWidgetManager == null || appWidgetIds == null) return;
        for (int appWidgetId : appWidgetIds) {
            updateWidgetInstance(context, appWidgetManager, appWidgetId);
        }
    }

    public static void refreshAllWidgets(Context context) {
        if (context == null) return;
        try {
            AppWidgetManager mgr = AppWidgetManager.getInstance(context);
            if (mgr == null) return;
            ComponentName cn = new ComponentName(context, LedgerMateDuesWidget.class);
            int[] ids = mgr.getAppWidgetIds(cn);
            if (ids != null && ids.length > 0) {
                for (int id : ids) {
                    updateWidgetInstance(context, mgr, id);
                }
            }
        } catch (Throwable ignored) {}
    }

    private static void updateWidgetInstance(Context context, AppWidgetManager mgr, int appWidgetId) {
        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_ledgermate_dues);
        SharedPreferences prefs = context.getSharedPreferences(NotificationScheduler.PREFS_NAME, Context.MODE_PRIVATE);
        String jsonStr = prefs.getString(NotificationScheduler.KEY_DUES_PAYLOAD, null);

        String line1 = "All dues clear 🎉";
        String line2 = "No upcoming cards, EMIs or bills";
        String line3 = "Tap + to add an expense quickly";
        String line1Route = "./?route=notifications";
        String line2Route = "./?route=credit-cards#page-credit-cards";
        int totalPending = 0;

        if (jsonStr != null && !jsonStr.isEmpty()) {
            try {
                JSONObject payload = new JSONObject(jsonStr);
                JSONArray cards = payload.optJSONArray("creditCards");
                JSONArray cycles = payload.optJSONArray("cardCycles");
                JSONArray loans = payload.optJSONArray("loans");
                JSONArray emis = payload.optJSONArray("emiLoans");
                JSONArray rems = payload.optJSONArray("reminders");

                int cardCount = cards != null ? cards.length() : 0;
                int loanCount = (loans != null ? loans.length() : 0) + (emis != null ? emis.length() : 0);
                int remCount = rems != null ? rems.length() : 0;
                totalPending = cardCount + loanCount + remCount;

                if (cards != null && cards.length() > 0) {
                    JSONObject c = cards.optJSONObject(0);
                    if (c != null) {
                        double bal = c.optDouble("balance", c.optDouble("current_due", 0));
                        line1 = "💳 " + c.optString("name", "Card") + ": ₹" + Math.round(bal) + " (" + c.optString("dueDate", "Due") + ")";
                        line1Route = "./?route=credit-cards&id=" + c.optString("id", "") + "#page-credit-cards";
                    }
                } else if (cycles != null && cycles.length() > 0) {
                    JSONObject nextStmt = null;
                    int minStmtDays = 9999;
                    for (int ci = 0; ci < cycles.length(); ci++) {
                        JSONObject cy = cycles.optJSONObject(ci);
                        if (cy == null || cy.optString("nextStatementDate", "").isEmpty()) continue;
                        int sd = cy.optInt("daysUntilStatement", 999);
                        if (sd < minStmtDays) {
                            minStmtDays = sd;
                            nextStmt = cy;
                        }
                    }
                    if (nextStmt != null && minStmtDays <= 7) {
                        line1 = "📄 " + nextStmt.optString("name", "Card") + " Statement: " + nextStmt.optString("nextStatementDate", "");
                        line1Route = "./?route=credit-cards&id=" + nextStmt.optString("id", "") + "&act=stmt#page-credit-cards";
                    } else if (rems != null && rems.length() > 0) {
                        JSONObject r = rems.optJSONObject(0);
                        if (r != null) {
                            line1 = "⏰ " + r.optString("title", "Reminder") + " (" + r.optString("dueDate", "") + ")";
                            line1Route = r.optString("route", "./?route=notifications");
                        }
                    }
                } else if (rems != null && rems.length() > 0) {
                    JSONObject r = rems.optJSONObject(0);
                    if (r != null) {
                        line1 = "⏰ " + r.optString("title", "Reminder") + " (" + r.optString("dueDate", "") + ")";
                        line1Route = r.optString("route", "./?route=notifications");
                    }
                }

                if (emis != null && emis.length() > 0) {
                    JSONObject e = emis.optJSONObject(0);
                    if (e != null) {
                        line2 = "🏦 EMI: " + e.optString("name", "Loan") + " ₹" + Math.round(e.optDouble("emiAmount", 0)) + " (" + e.optString("nextDueDate", "") + ")";
                        line2Route = "./?route=loans&tab=emi#page-loans";
                    }
                } else if (loans != null && loans.length() > 0) {
                    JSONObject l = loans.optJSONObject(0);
                    if (l != null) {
                        line2 = "🤝 Loan: " + l.optString("person", "Contact") + " ₹" + Math.round(l.optDouble("remaining", 0)) + " (" + l.optString("dueDate", "") + ")";
                        line2Route = "./?route=loans#page-loans";
                    }
                } else if (remCount > 0) {
                    line2 = "🔔 " + remCount + " active reminder(s) armed offline";
                    line2Route = "./?route=notifications";
                }

                line3 = "Cards: " + cardCount + " · Loans: " + loanCount + " · Reminders: " + remCount;
            } catch (Exception ignored) {}
        }

        views.setTextViewText(R.id.widgetBadgeCount, totalPending + " pending");
        views.setTextViewText(R.id.widgetLine1, line1);
        views.setTextViewText(R.id.widgetLine2, line2);
        views.setTextViewText(R.id.widgetLine3, line3);

        views.setOnClickPendingIntent(R.id.widgetRoot, makeRouteIntent(context, 7101, line1Route));
        views.setOnClickPendingIntent(R.id.widgetLine1, makeRouteIntent(context, 7102, line1Route));
        views.setOnClickPendingIntent(R.id.widgetLine2, makeRouteIntent(context, 7103, line2Route));
        views.setOnClickPendingIntent(R.id.widgetQuickAddBtn, makeRouteIntent(context, 7104, "./?route=dashboard&act=quick-add"));

        mgr.updateAppWidget(appWidgetId, views);
    }

    private static PendingIntent makeRouteIntent(Context context, int reqCode, String routeUrl) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction("com.jeeva.ledgermate.WIDGET_TAP_" + reqCode);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        intent.putExtra("target_url", routeUrl);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(context, reqCode, intent, flags);
    }
}
