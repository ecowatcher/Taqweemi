package com.salem.hijricalendar;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;
import android.widget.RemoteViews;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONObject;

/** Home-screen widget: Hijri date, next prayer and a live countdown. Data comes from the app via WidgetPlugin. */
public class PrayerWidget extends AppWidgetProvider {
    static final String PREFS = "taqweemi_widget";
    static final String ACTION_TICK = "com.salem.hijricalendar.WIDGET_TICK";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager mgr, int[] ids) { refreshAll(ctx); }

    @Override
    public void onReceive(Context ctx, Intent intent) {
        super.onReceive(ctx, intent);
        if (ACTION_TICK.equals(intent.getAction())) refreshAll(ctx);
    }

    static void refreshAll(Context ctx) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(ctx);
        if (mgr == null) return;                      // devices without the widget service
        int[] ids = mgr.getAppWidgetIds(new ComponentName(ctx, PrayerWidget.class));
        if (ids == null || ids.length == 0) return;
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.prayer_widget);
        long now = System.currentTimeMillis();
        long nextAt = -1;
        try {
            JSONObject d = new JSONObject(ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("data", "{}"));
            JSONArray prayers = d.optJSONArray("prayers");
            JSONArray days = d.optJSONArray("days");
            JSONObject next = null;
            if (prayers != null) for (int i = 0; i < prayers.length(); i++) {
                JSONObject p = prayers.getJSONObject(i);
                if (p.getLong("at") > now) { next = p; break; }
            }
            String hijri = "";
            if (days != null && days.length() > 0) {
                // only today's entry: once the pushed days run out, show «تقويمي» rather than an old date
                for (int i = 0; i < days.length(); i++) {
                    JSONObject day = days.getJSONObject(i);
                    SimpleDateFormat f = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
                    f.setTimeZone(TimeZone.getTimeZone("UTC"));
                    String cityToday = f.format(new Date(now + (long) (day.optDouble("tz", 3) * 3600000L)));
                    if (cityToday.equals(day.optString("date"))) { hijri = day.optString("hijri"); break; }
                }
            }
            v.setTextViewText(R.id.w_hijri, hijri.isEmpty() ? "تقويمي" : hijri);
            v.setTextViewText(R.id.w_city, d.optString("city", ""));
            if (next != null) {
                nextAt = next.getLong("at");
                v.setTextViewText(R.id.w_next, next.optString("name") + "  " + next.optString("time"));
                v.setChronometer(R.id.w_count, SystemClock.elapsedRealtime() + (nextAt - now), null, true);
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) v.setChronometerCountDown(R.id.w_count, true);
            } else {
                v.setTextViewText(R.id.w_next, "افتح التطبيق لتحديث المواقيت");
                v.setChronometer(R.id.w_count, SystemClock.elapsedRealtime(), null, false);
            }
        } catch (Exception e) {
            v.setTextViewText(R.id.w_next, "افتح التطبيق لتحديث المواقيت");
        }
        Intent launch = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (launch != null) {
            v.setOnClickPendingIntent(R.id.w_root, PendingIntent.getActivity(ctx, 0, launch,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        }
        mgr.updateAppWidget(ids, v);
        if (nextAt > 0) scheduleTick(ctx, nextAt + 1000);
    }

    /** Wake the widget right after the next prayer so it moves on to the one after. */
    private static void scheduleTick(Context ctx, long when) {
        AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent i = new Intent(ctx, PrayerWidget.class).setAction(ACTION_TICK);
        PendingIntent pi = PendingIntent.getBroadcast(ctx, 1, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !am.canScheduleExactAlarms()) am.setAndAllowWhileIdle(AlarmManager.RTC, when, pi);
            else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) am.setExactAndAllowWhileIdle(AlarmManager.RTC, when, pi);
            else am.setExact(AlarmManager.RTC, when, pi);
        } catch (SecurityException e) {
            am.set(AlarmManager.RTC, when, pi);
        }
    }
}
