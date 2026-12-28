package com.ilyushinslava.primesuspect;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(android.os.Bundle state) {
        registerPlugin(TvUpdaterPlugin.class);
        super.onCreate(state);
    }
}
