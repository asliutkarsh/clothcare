package app.clothcare.wardrobe;

import android.content.Context;
import android.content.SharedPreferences;
import java.io.File;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** What the home screen widget shows, and what was tapped on it. The app writes the days and reads the taps. */
final class WidgetStore {

    private WidgetStore() {}

    private static SharedPreferences box(Context context) {
        return context.getSharedPreferences("widget", Context.MODE_PRIVATE);
    }

    static String today() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    static File pictures(Context context) {
        File dir = new File(context.getFilesDir(), "widget");
        dir.mkdirs();
        return dir;
    }

    static synchronized void saveDays(Context context, JSONArray days) {
        box(context).edit().putString("days", days.toString()).commit();
    }

    /** What the app last said about a day, or nothing when it hasn't been opened for a while. */
    static synchronized JSONObject day(Context context, String day) {
        JSONArray all = read(context, "days");
        for (int i = 0; i < all.length(); i++) {
            JSONObject one = all.optJSONObject(i);
            if (one != null && day.equals(one.optString("day"))) return one;
        }
        return null;
    }

    static synchronized JSONArray taps(Context context) {
        return read(context, "taps");
    }

    static synchronized boolean tapped(Context context, String day) {
        JSONArray all = read(context, "taps");
        for (int i = 0; i < all.length(); i++) if (day.equals(all.optJSONObject(i).optString("day"))) return true;
        return false;
    }

    /** Notes that the look of a day was worn, or takes that back while the app hasn't logged it yet. */
    static synchronized void tap(Context context, String day) {
        JSONArray all = read(context, "taps"), next = new JSONArray();
        for (int i = 0; i < all.length(); i++) if (!day.equals(all.optJSONObject(i).optString("day"))) next.put(all.opt(i));
        if (next.length() == all.length()) {
            JSONObject about = day(context, day), look = about == null ? null : about.optJSONObject("look");
            if (look == null) return;
            try {
                next.put(new JSONObject().put("id", UUID.randomUUID().toString()).put("day", day).put("look", look));
            } catch (JSONException e) {
                return;
            }
        }
        box(context).edit().putString("taps", next.toString()).commit();
    }

    /** The app has logged these. */
    static synchronized void forget(Context context, Set<String> ids) {
        JSONArray all = read(context, "taps"), next = new JSONArray();
        for (int i = 0; i < all.length(); i++) if (!ids.contains(all.optJSONObject(i).optString("id"))) next.put(all.opt(i));
        box(context).edit().putString("taps", next.toString()).commit();
    }

    private static JSONArray read(Context context, String key) {
        try {
            JSONArray all = new JSONArray(box(context).getString(key, "[]")), rows = new JSONArray();
            for (int i = 0; i < all.length(); i++) if (all.opt(i) instanceof JSONObject) rows.put(all.opt(i));
            return rows;
        } catch (JSONException e) {
            return new JSONArray();
        }
    }
}
