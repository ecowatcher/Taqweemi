package com.salem.hijricalendar;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.RandomAccessFile;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Downloads a new APK inside the app and opens the system installer.
 * The download runs on the app's own connection (the one that already reached GitHub to find the update),
 * not Android's DownloadManager, which on some phones queued the file and never fetched it.
 */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {
    private static final String FILE_NAME = "taqweemi-update.apk";
    private static final String PREFIX = "https://github.com/ecowatcher/Taqweemi/releases/download/";

    private static volatile String status = "idle";   // idle | running | done | failed
    private static volatile long done = 0, total = -1;
    private static volatile String error = "";
    private static volatile boolean cancelled = false;
    private static Thread worker;

    private File apkFile() {
        File dir = getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS);
        if (dir != null && !dir.exists()) dir.mkdirs();
        return new File(dir, FILE_NAME);
    }

    @PluginMethod
    public void download(PluginCall call) {
        final String url = call.getString("url");
        if (url == null || !url.startsWith(PREFIX)) {
            call.reject("URL not allowed");
            return;
        }
        synchronized (UpdaterPlugin.class) {
            if (worker != null && worker.isAlive()) cancelled = true;
            status = "running"; done = 0; total = -1; error = ""; cancelled = false;
            final File out = apkFile();
            worker = new Thread(() -> fetch(url, out), "taqweemi-update");
            worker.start();
        }
        JSObject r = new JSObject();
        r.put("id", 1);
        call.resolve(r);
    }

    private static void fetch(String url, File out) {
        HttpURLConnection c = null;
        File part = new File(out.getPath() + ".part");
        try {
            String next = url;
            for (int hop = 0; hop < 6; hop++) {             // github.com → release-assets host; follow by hand to be sure
                c = (HttpURLConnection) new URL(next).openConnection();
                c.setInstanceFollowRedirects(false);
                c.setConnectTimeout(15000);
                c.setReadTimeout(30000);
                c.setRequestProperty("Accept", "application/octet-stream");
                int code = c.getResponseCode();
                if (code >= 300 && code < 400) {
                    String loc = c.getHeaderField("Location");
                    c.disconnect(); c = null;
                    if (loc == null || !loc.startsWith("https://")) throw new Exception("bad redirect");
                    next = loc;
                    continue;
                }
                if (code != 200) throw new Exception("HTTP " + code);
                break;
            }
            if (c == null) throw new Exception("too many redirects");
            total = c.getContentLengthLong();
            if (part.exists()) part.delete();
            try (InputStream in = c.getInputStream(); FileOutputStream fo = new FileOutputStream(part)) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (cancelled) throw new Exception("cancelled");
                    fo.write(buf, 0, n);
                    done += n;
                }
            }
            if (total > 0 && done != total) throw new Exception("incomplete " + done + "/" + total);
            try (RandomAccessFile f = new RandomAccessFile(part, "r")) {    // an APK is a zip: starts with "PK"
                if (f.length() < 4 || f.read() != 'P' || f.read() != 'K') throw new Exception("not an APK");
            }
            if (out.exists()) out.delete();
            if (!part.renameTo(out)) throw new Exception("rename failed");
            status = "done";
        } catch (Exception e) {
            error = String.valueOf(e.getMessage());
            status = "failed";
            part.delete();
        } finally {
            if (c != null) c.disconnect();
        }
    }

    @PluginMethod
    public void progress(PluginCall call) {
        JSObject r = new JSObject();
        r.put("status", status);
        r.put("done", done);
        r.put("total", total);
        r.put("error", error);
        call.resolve(r);
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        cancelled = true;
        call.resolve();
    }

    /** Opens the release APK link in the phone's browser, which downloads it with its own download manager. */
    @PluginMethod
    public void openInBrowser(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith(PREFIX)) {
            call.reject("URL not allowed");
            return;
        }
        // an uncaught exception in a plugin method crashes the whole app (Capacitor rethrows it)
        try {
            Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(i);
        } catch (Exception e) {
            call.reject("No browser: " + e.getMessage());
            return;
        }
        call.resolve();
    }

    @PluginMethod
    public void install(PluginCall call) {
        Context ctx = getContext();
        File f = apkFile();
        if (!f.exists()) {
            call.reject("APK not downloaded");
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            ctx.startActivity(i);
        } catch (Exception e) {
            call.reject("Install failed: " + e.getMessage());
            return;
        }
        call.resolve();
    }
}
