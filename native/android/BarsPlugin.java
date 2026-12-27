package com.salem.hijricalendar;

import android.graphics.Color;
import android.os.Build;
import android.view.Window;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Paints the status and navigation bars in the web theme's background colour, with icons that stay readable.
 * Android 15+ draws the page behind the bars (edge-to-edge), so there only the window background and the icon
 * colour change; older versions also get the bar colours. The web layer calls Bars.setColors({ color, dark }).
 */
@CapacitorPlugin(name = "Bars")
public class BarsPlugin extends Plugin {

    @SuppressWarnings("deprecation")   // setStatusBarColor/setNavigationBarColor: used only below Android 15
    @PluginMethod
    public void setColors(PluginCall call) {
        final String color = call.getString("color", "#0B3B3C");
        final boolean dark = Boolean.TRUE.equals(call.getBoolean("dark", true));
        getBridge().executeOnMainThread(() -> {
            try {
                int c = Color.parseColor(color);                  // #RRGGBB or #AARRGGBB
                Window w = getActivity().getWindow();
                w.getDecorView().setBackgroundColor(c);
                if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
                    w.setStatusBarColor(c);
                    // dark nav-bar icons need Android 8; before that a light bar would hide the white buttons
                    if (dark || Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) w.setNavigationBarColor(c);
                }
                WindowInsetsControllerCompat ic = WindowCompat.getInsetsController(w, w.getDecorView());
                ic.setAppearanceLightStatusBars(!dark);
                ic.setAppearanceLightNavigationBars(!dark);
            } catch (Exception e) {
                call.reject("Bars: " + e.getMessage());
                return;
            }
            call.resolve();
        });
    }
}
