package com.salem.hijricalendar;

import android.app.DownloadManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;

/** Downloads a new APK with Android's DownloadManager and opens the system installer. */
@CapacitorPlugin(name = "Updater")
public class UpdaterPlugin extends Plugin {
    private static final String FILE_NAME = "taqweemi-update.apk";
    private static final String PREFIX = "https://github.com/ecowatcher/Taqweemi/releases/download/";

    private File apkFile() {
        return new File(getContext().getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS), FILE_NAME);
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !url.startsWith(PREFIX)) {
            call.reject("URL not allowed");
            return;
        }
        Context ctx = getContext();
        DownloadManager dm = (DownloadManager) ctx.getSystemService(Context.DOWNLOAD_SERVICE);
        // drop an earlier update download that may still sit in the queue and block this one
        SharedPreferences prefs = ctx.getSharedPreferences("updater", Context.MODE_PRIVATE);
        long old = prefs.getLong("id", -1L);
        if (old >= 0) dm.remove(old);
        File f = apkFile();
        if (f.exists()) f.delete();
        DownloadManager.Request req = new DownloadManager.Request(Uri.parse(url))
            .setTitle("تحديث التقويم الهجري")
            .setMimeType("application/vnd.android.package-archive")
            .setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED)
            .setAllowedOverMetered(true)
            .setAllowedOverRoaming(true)
            .setDestinationInExternalFilesDir(ctx, Environment.DIRECTORY_DOWNLOADS, FILE_NAME);
        long id = dm.enqueue(req);
        prefs.edit().putLong("id", id).apply();
        JSObject r = new JSObject();
        r.put("id", id);
        call.resolve(r);
    }

    @PluginMethod
    public void progress(PluginCall call) {
        long id = call.getLong("id", -1L);
        DownloadManager dm = (DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE);
        JSObject r = new JSObject();
        r.put("status", "unknown");
        try (Cursor c = dm.query(new DownloadManager.Query().setFilterById(id))) {
            if (c != null && c.moveToFirst()) {
                int st = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_STATUS));
                long done = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_BYTES_DOWNLOADED_SO_FAR));
                long total = c.getLong(c.getColumnIndexOrThrow(DownloadManager.COLUMN_TOTAL_SIZE_BYTES));
                int reason = c.getInt(c.getColumnIndexOrThrow(DownloadManager.COLUMN_REASON));
                String s = st == DownloadManager.STATUS_SUCCESSFUL ? "done"
                    : st == DownloadManager.STATUS_FAILED ? "failed"
                    : st == DownloadManager.STATUS_PAUSED ? "paused"
                    : st == DownloadManager.STATUS_PENDING ? "pending" : "running";
                r.put("status", s);
                r.put("reason", reason);
                r.put("done", done);
                r.put("total", total);
            }
        }
        call.resolve(r);
    }

    /** Cancels the download (used when it stalls, before falling back to the browser). */
    @PluginMethod
    public void cancel(PluginCall call) {
        long id = call.getLong("id", -1L);
        if (id >= 0) ((DownloadManager) getContext().getSystemService(Context.DOWNLOAD_SERVICE)).remove(id);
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
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        getContext().startActivity(i);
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
        Uri uri = FileProvider.getUriForFile(ctx, ctx.getPackageName() + ".fileprovider", f);
        Intent i = new Intent(Intent.ACTION_VIEW)
            .setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        ctx.startActivity(i);
        call.resolve();
    }
}
