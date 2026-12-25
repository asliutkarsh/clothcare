package app.clothcare.wardrobe;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Intent;
import android.os.Build;
import android.util.Base64;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;

/** Keeps the home screen widget up to date, and tells the app what was tapped on it. */
@CapacitorPlugin(name = "HomeWidget")
public class HomeWidgetPlugin extends Plugin {

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (!LookWidget.OPEN.equals(intent.getAction()) || (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return;
        JSObject out = new JSObject();
        out.put("to", intent.getStringExtra("to"));
        notifyListeners("open", out, true);
    }

    /** How many widgets there are, whether one can be added from here, and what was tapped since. */
    @PluginMethod
    public void state(PluginCall call) {
        JSObject out = new JSObject();
        out.put("widgets", LookWidget.ids(getContext()).length);
        out.put("canAdd", Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && AppWidgetManager.getInstance(getContext()).isRequestPinAppWidgetSupported());
        out.put("taps", WidgetStore.taps(getContext()));
        call.resolve(out);
    }

    /** Takes the coming days. A day may bring a picture, as a PNG in base64. */
    @PluginMethod
    public void show(PluginCall call) {
        JSArray days = call.getArray("days");
        if (days == null) {
            call.reject("No days were given.");
            return;
        }
        execute(() -> {
            JSONArray keep = new JSONArray();
            Set<String> pictures = new HashSet<>();
            File dir = WidgetStore.pictures(getContext());
            for (int i = 0; i < days.length(); i++) {
                JSONObject day = days.optJSONObject(i);
                if (day == null || !day.optString("day").matches("\\d{4}-\\d{2}-\\d{2}")) continue;
                Object picture = day.remove("picture");
                if (picture instanceof String) {
                    String name = day.optString("day") + ".png";
                    try (FileOutputStream file = new FileOutputStream(new File(dir, name))) {
                        file.write(Base64.decode((String) picture, Base64.DEFAULT));
                        pictures.add(name);
                    } catch (Exception e) {
                        // The words still say what the look is.
                    }
                }
                keep.put(day);
            }
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) if (!pictures.contains(f.getName())) f.delete();
            WidgetStore.saveDays(getContext(), keep);
            LookWidget.drawAll(getContext());
            call.resolve();
        });
    }

    /** These taps are in the log now. */
    @PluginMethod
    public void done(PluginCall call) {
        JSArray ids = call.getArray("ids", new JSArray());
        Set<String> gone = new HashSet<>();
        for (int i = 0; i < ids.length(); i++) gone.add(ids.optString(i));
        WidgetStore.forget(getContext(), gone);
        LookWidget.drawAll(getContext());
        call.resolve();
    }

    /** Asks the home screen to add the widget. Android shows its own question. */
    @PluginMethod
    public void add(PluginCall call) {
        boolean asked = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            && AppWidgetManager.getInstance(getContext()).requestPinAppWidget(new ComponentName(getContext(), LookWidget.class), null, null);
        if (asked) call.resolve();
        else call.reject("Your home screen can’t add it from here. Hold an empty spot on it, choose Widgets, then ClothCare.");
    }
}
