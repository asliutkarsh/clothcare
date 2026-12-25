package app.clothcare.wardrobe;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import androidx.core.content.pm.PackageInfoCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Fetches a new version of the app and hands it to Android's installer. The address is fixed here, so a page can't point it
 * somewhere else, and Android only accepts an update that is signed with the same key.
 */
@CapacitorPlugin(name = "AppUpdate")
public class AppUpdatePlugin extends Plugin {

    private static final String FROM = "https://clothcare.pages.dev/ClothCare.apk";
    private static final String APK = "application/vnd.android.package-archive";
    private static final long BIGGEST = 100L * 1024 * 1024;
    private volatile boolean busy;
    private volatile boolean stop;

    /** Tests fetch it from somewhere else. */
    String from() {
        return FROM;
    }

    @Override
    public void load() {
        // What was installed, or left lying around, isn't needed any more.
        execute(() -> {
            if (newer(file()) == null) file().delete();
        });
    }

    /** Whether Android lets this app open the installer. */
    @PluginMethod
    public void state(PluginCall call) {
        JSObject out = new JSObject();
        out.put("allowed", allowed());
        call.resolve(out);
    }

    /** Asks for Android's permission if it's missing, then downloads the new version and checks it. */
    @PluginMethod
    public void get(PluginCall call) {
        if (!call.getString("sha256", "").matches("[0-9a-f]{64}")) {
            call.reject("No checksum was given.", "CHANGED");
            return;
        }
        if (allowed()) {
            fetch(call);
            return;
        }
        try {
            startActivityForResult(call, new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName())), "answered");
        } catch (ActivityNotFoundException e) {
            call.reject("This phone has no such setting.", "NOT_ALLOWED");
        }
    }

    @ActivityCallback
    void answered(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (allowed()) fetch(call);
        else call.reject("Installing isn't allowed.", "NOT_ALLOWED");
    }

    /** Gives up on a download that is under way. */
    @PluginMethod
    public void stop(PluginCall call) {
        stop = true;
        call.resolve();
    }

    /** Opens Android's installer, which asks before it changes anything. */
    @PluginMethod
    public void open(PluginCall call) {
        File file = file();
        if (newer(file) == null) {
            call.reject("There is nothing to install.", "GONE");
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", file);
        try {
            getActivity().startActivity(new Intent(Intent.ACTION_VIEW).setDataAndType(uri, APK).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION));
            call.resolve();
        } catch (ActivityNotFoundException | SecurityException e) {
            call.reject("The installer didn't open.", "NOT_ALLOWED", e);
        }
    }

    private boolean allowed() {
        // Before Android 8 the installer asks for it by itself.
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls();
    }

    private File file() {
        return new File(new File(getContext().getCacheDir(), "update"), "ClothCare.apk");
    }

    private void fetch(PluginCall call) {
        if (busy) {
            call.reject("It's already on its way.", "BUSY");
            return;
        }
        busy = true;
        stop = false;
        // A thread of its own: the others wait in line for theirs, and this can take a while.
        new Thread(() -> {
            File file = file();
            String problem;
            Exception why = null;
            try {
                problem = download(file, call.getString("sha256"));
                if (problem == null && newer(file) == null) problem = "NOT_NEWER";
            } catch (Exception e) {
                problem = "LOST";
                why = e;
            }
            if (problem != null) file.delete();
            busy = false;
            if (problem == null) call.resolve();
            else call.reject("The update didn't work out.", problem, why);
        }).start();
    }

    /** Returns what went wrong, or null. */
    private String download(File file, String sha256) throws Exception {
        file.getParentFile().mkdirs();
        HttpURLConnection line = (HttpURLConnection) new URL(from()).openConnection();
        line.setConnectTimeout(20_000);
        line.setReadTimeout(30_000);
        line.setInstanceFollowRedirects(false);
        line.setUseCaches(false);
        MessageDigest sum = MessageDigest.getInstance("SHA-256");
        try {
            if (line.getResponseCode() != 200) throw new IOException("Status " + line.getResponseCode());
            long all = line.getContentLengthLong(), done = 0;
            int told = -1;
            try (InputStream in = line.getInputStream(); OutputStream out = new FileOutputStream(file)) {
                byte[] some = new byte[32 * 1024];
                for (int n; (n = in.read(some)) > 0; ) {
                    if (stop) return "STOPPED";
                    done += n;
                    if (done > BIGGEST) return "CHANGED";
                    out.write(some, 0, n);
                    sum.update(some, 0, n);
                    int part = all > 0 ? (int) ((done * 100) / all) : 0;
                    if (part != told) {
                        told = part;
                        JSObject news = new JSObject();
                        news.put("percent", part);
                        notifyListeners("progress", news);
                    }
                }
            }
        } finally {
            line.disconnect();
        }
        StringBuilder hex = new StringBuilder();
        for (byte b : sum.digest()) hex.append(String.format("%02x", b));
        return stop ? "STOPPED" : hex.toString().equals(sha256) ? null : "CHANGED";
    }

    /** What's in the file, if it is this app in a later version. */
    private PackageInfo newer(File file) {
        if (!file.exists()) return null;
        PackageManager all = getContext().getPackageManager();
        try {
            PackageInfo there = all.getPackageArchiveInfo(file.getPath(), 0), here = all.getPackageInfo(getContext().getPackageName(), 0);
            return there != null && here.packageName.equals(there.packageName) && PackageInfoCompat.getLongVersionCode(there) > PackageInfoCompat.getLongVersionCode(here) ? there : null;
        } catch (PackageManager.NameNotFoundException e) {
            return null;
        }
    }
}
