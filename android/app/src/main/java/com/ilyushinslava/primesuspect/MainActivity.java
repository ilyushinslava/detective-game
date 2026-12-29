package com.ilyushinslava.primesuspect;

import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.os.Bundle;
import android.view.Window;
import android.view.WindowManager;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final int OBSIDIAN_BG = Color.parseColor("#09090B");

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(TvUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        Window window = getWindow();
        if (window != null) {
            window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            window.setBackgroundDrawable(new ColorDrawable(OBSIDIAN_BG));
        }
        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().setBackgroundColor(OBSIDIAN_BG);
        }
    }
}
