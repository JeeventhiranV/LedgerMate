package com.jeeva.ledgermate;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.widget.RemoteViews;

/**
 * Compact Home Screen Quick-Add & Study Launcher Widget (2x1).
 */
public class LedgerMateQuickAddWidget extends AppWidgetProvider {

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        if (context == null || appWidgetManager == null || appWidgetIds == null) return;
        for (int appWidgetId : appWidgetIds) {
            RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.widget_quick_add);
            views.setOnClickPendingIntent(R.id.qaAddExpenseBtn, makeRouteIntent(context, 7201, "./?route=dashboard&act=quick-add"));
            views.setOnClickPendingIntent(R.id.qaStudyBtn, makeRouteIntent(context, 7202, "./study/"));
            appWidgetManager.updateAppWidget(appWidgetId, views);
        }
    }

    private static PendingIntent makeRouteIntent(Context context, int reqCode, String routeUrl) {
        Intent intent = new Intent(context, MainActivity.class);
        intent.setAction("com.jeeva.ledgermate.QA_WIDGET_" + reqCode);
        intent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        intent.putExtra("target_url", routeUrl);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            flags |= PendingIntent.FLAG_IMMUTABLE;
        }
        return PendingIntent.getActivity(context, reqCode, intent, flags);
    }
}
