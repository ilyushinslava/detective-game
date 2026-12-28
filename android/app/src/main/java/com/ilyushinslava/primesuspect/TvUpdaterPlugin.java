package com.ilyushinslava.primesuspect;

import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.SystemClock;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URL;
import javax.net.ssl.HttpsURLConnection;

@CapacitorPlugin(name = "TvUpdater")
public class TvUpdaterPlugin extends Plugin {
    private static final String APK = "https://ilyushinslava.github.io/detective-game/downloads/prime-suspect-tv.apk";

    @PluginMethod
    public void install(PluginCall call) {
        Activity activity = getActivity();
        int expected = call.getInt("versionCode", 0);
        try {
            PackageManager pm = activity.getPackageManager();
            String id = activity.getPackageName();
            if (expected <= pm.getPackageInfo(id, 0).versionCode) {
                call.reject("Invalid version");
                return;
            }
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !pm.canRequestPackageInstalls()) {
                activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + id)));
                call.resolve(new JSObject().put("settings", true));
                return;
            }

            // Capacitor runs plugin methods off the UI thread. Keep its bridge free during I/O.
            new Thread(() -> {
                try {
                    File file = new File(activity.getCacheDir(), "tv-update.apk");
                    download(file);
                    PackageInfo info = pm.getPackageArchiveInfo(file.getPath(), 0);
                    if (info == null || !id.equals(info.packageName) || info.versionCode != expected) {
                        throw new IOException("Unexpected APK");
                    }
                    Uri uri = FileProvider.getUriForFile(activity, id + ".fileprovider", file);
                    activity.runOnUiThread(() -> {
                        try {
                            if (activity.isFinishing() || activity.isDestroyed() ||
                                    !activity.hasWindowFocus()) {
                                call.reject("App inactive");
                                return;
                            }
                            // Android verifies the signing key and asks the user to confirm.
                            activity.startActivity(new Intent(Intent.ACTION_VIEW)
                                    .setDataAndType(uri, "application/vnd.android.package-archive")
                                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
                            call.resolve(new JSObject().put("settings", false));
                        } catch (RuntimeException error) {
                            call.reject("Installer unavailable", error);
                        }
                    });
                } catch (Exception error) {
                    call.reject("Download failed", error);
                }
            }, "tv-update").start();
        } catch (Exception error) {
            call.reject("Update unavailable", error);
        }
    }

    private static void download(File file) throws IOException {
        HttpsURLConnection connection = (HttpsURLConnection) new URL(APK).openConnection();
        connection.setInstanceFollowRedirects(false);
        connection.setUseCaches(false);
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(20000);
        long deadline = SystemClock.elapsedRealtime() + 180000;
        try {
            if (connection.getResponseCode() != 200) throw new IOException("APK unavailable");
            try (InputStream input = connection.getInputStream();
                 FileOutputStream output = new FileOutputStream(file)) {
                byte[] buffer = new byte[32768];
                long total = 0;
                int count;
                while ((count = input.read(buffer)) != -1) {
                    total += count;
                    if (total > 100 * 1024 * 1024 || SystemClock.elapsedRealtime() > deadline) {
                        throw new IOException("Download limit exceeded");
                    }
                    output.write(buffer, 0, count);
                }
            }
        } finally {
            connection.disconnect();
        }
    }
}
