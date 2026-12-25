package app.clothcare.wardrobe;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import android.webkit.MimeTypeMap;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;

/** Takes what other apps share with ClothCare: photos, or a link to something in a shop. */
@CapacitorPlugin(name = "ShareIn")
public class ShareInPlugin extends Plugin {

    private static final int MOST = 60;
    private static final long BIGGEST = 40L * 1024 * 1024;
    private JSObject waiting;

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        String action = intent.getAction();
        boolean many = Intent.ACTION_SEND_MULTIPLE.equals(action);
        if (!many && !Intent.ACTION_SEND.equals(action)) return;
        // Opening the app again from the recent ones brings the same share back.
        if ((intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        List<Uri> uris = new ArrayList<>();
        if (many) {
            List<Uri> list = IntentCompat.getParcelableArrayListExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (list != null) uris.addAll(list);
        } else {
            Uri one = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
            if (one != null) uris.add(one);
        }
        CharSequence text = intent.getCharSequenceExtra(Intent.EXTRA_TEXT);
        String title = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        if (title == null) title = intent.getStringExtra(Intent.EXTRA_TITLE);
        JSObject out = new JSObject();
        if (text != null) out.put("text", shorten(text.toString()));
        if (title != null) out.put("title", shorten(title));
        execute(() -> {
            out.put("files", copy(uris));
            waiting = out;
            notifyListeners("shared", new JSObject());
        });
    }

    /** Hands over what was shared last, once. */
    @PluginMethod
    public void take(PluginCall call) {
        JSObject out = waiting == null ? new JSObject() : waiting;
        waiting = null;
        call.resolve(out);
    }

    private static String shorten(String s) {
        return s.length() > 4000 ? s.substring(0, 4000) : s;
    }

    /** The other app only lends its files, so they are copied to where the page can read them. */
    private JSArray copy(List<Uri> uris) {
        JSArray out = new JSArray();
        File dir = new File(getContext().getCacheDir(), "shared");
        File[] old = dir.listFiles();
        if (old != null) for (File f : old) f.delete();
        dir.mkdirs();
        ContentResolver resolver = getContext().getContentResolver();
        for (Uri uri : uris) {
            if (out.length() >= MOST) break;
            // Never a path, and never one of our own files.
            String from = uri.getAuthority();
            if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme()) || from == null || from.contains(getContext().getPackageName())) continue;
            try {
                String type = resolver.getType(uri);
                if (type == null || !type.startsWith("image/")) continue;
                String end = MimeTypeMap.getSingleton().getExtensionFromMimeType(type);
                File to = new File(dir, UUID.randomUUID() + "." + (end == null ? "jpg" : end));
                if (!save(resolver, uri, to)) continue;
                JSObject file = new JSObject();
                file.put("path", to.getAbsolutePath());
                file.put("type", type);
                file.put("name", nameOf(resolver, uri));
                out.put(file);
            } catch (Exception e) {
                // One that can't be read doesn't hold back the others.
            }
        }
        return out;
    }

    private static boolean save(ContentResolver resolver, Uri uri, File to) throws IOException {
        long size = 0;
        try (InputStream in = resolver.openInputStream(uri); FileOutputStream file = new FileOutputStream(to)) {
            if (in == null) return false;
            byte[] some = new byte[64 * 1024];
            for (int n; (n = in.read(some)) > 0; ) {
                size += n;
                if (size > BIGGEST) break;
                file.write(some, 0, n);
            }
        }
        if (size > 0 && size <= BIGGEST) return true;
        to.delete();
        return false;
    }

    private static String nameOf(ContentResolver resolver, Uri uri) {
        try (Cursor c = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0);
        } catch (Exception e) {
            // The name only helps to guess what the piece is.
        }
        return "";
    }
}
