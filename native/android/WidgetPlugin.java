package com.salem.hijricalendar;

import android.content.Context;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Receives the next prayers and Hijri labels from the web app and refreshes the home-screen widget. */
@CapacitorPlugin(name = "Widget")
public class WidgetPlugin extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        String data = call.getString("data");
        if (data == null) { call.reject("no data"); return; }
        // an uncaught exception in a plugin method crashes the whole app (Capacitor rethrows it)
        try {
            Context ctx = getContext();
            ctx.getSharedPreferences(PrayerWidget.PREFS, Context.MODE_PRIVATE).edit().putString("data", data).apply();
            PrayerWidget.refreshAll(ctx);
        } catch (Exception e) {
            call.reject("Widget update failed: " + e.getMessage());
            return;
        }
        call.resolve();
    }
}
