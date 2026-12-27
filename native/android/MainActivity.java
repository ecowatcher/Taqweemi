package com.salem.hijricalendar;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(PowerPlugin.class);
        registerPlugin(UpdaterPlugin.class);
        registerPlugin(WidgetPlugin.class);
        registerPlugin(BarsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
