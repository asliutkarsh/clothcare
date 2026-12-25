package app.clothcare.wardrobe;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.io.File;
import java.util.Calendar;
import org.json.JSONObject;

/** Today's look on the home screen, with a button that says it was worn. */
public class LookWidget extends AppWidgetProvider {

    static final String WORE = "app.clothcare.wardrobe.WORE";
    static final String ROLL = "app.clothcare.wardrobe.ROLL";
    static final String OPEN = "app.clothcare.wardrobe.OPEN";

    @Override
    public void onReceive(Context context, Intent intent) {
        super.onReceive(context, intent);
        String action = intent.getAction();
        if (WORE.equals(action)) {
            String day = intent.getStringExtra("day");
            if (day != null) WidgetStore.tap(context, day);
            drawAll(context);
        } else if (ROLL.equals(action) || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action)) {
            drawAll(context);
        }
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context, manager.getAppWidgetOptions(id)));
        rollAtMidnight(context, ids.length > 0);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        manager.updateAppWidget(id, views(context, options));
    }

    @Override
    public void onDisabled(Context context) {
        rollAtMidnight(context, false);
    }

    static int[] ids(Context context) {
        return AppWidgetManager.getInstance(context).getAppWidgetIds(new ComponentName(context, LookWidget.class));
    }

    static void drawAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = ids(context);
        for (int id : ids) manager.updateAppWidget(id, views(context, manager.getAppWidgetOptions(id)));
        rollAtMidnight(context, ids.length > 0);
    }

    static RemoteViews views(Context context, Bundle options) {
        String day = WidgetStore.today();
        JSONObject about = WidgetStore.day(context, day);
        boolean tapped = WidgetStore.tapped(context, day), look = about != null && about.has("look");
        RemoteViews v = new RemoteViews(context.getPackageName(), R.layout.widget_look);
        v.setTextViewText(R.id.widget_kicker, tapped ? context.getString(R.string.widget_worn) : about == null ? context.getString(R.string.app_name) : about.optString("kicker"));
        v.setTextViewText(R.id.widget_title, about == null ? context.getString(R.string.widget_empty_title) : about.optString("title"));
        v.setTextViewText(R.id.widget_detail, about == null ? context.getString(R.string.widget_empty_text) : about.optString("detail"));

        // The height the launcher gives it, in dp. Two rows on most phones is a little over 110.
        int tall = options == null ? 0 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        v.setInt(R.id.widget_title, "setMaxLines", tall >= 160 ? 3 : 1);
        v.setInt(R.id.widget_detail, "setMaxLines", tall >= 200 ? 4 : tall >= 135 ? 2 : 1);

        // Made narrow, the words and the button need the room more.
        int wide = options == null ? 0 : options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        Bitmap picture = about == null || (wide > 0 && wide < 240) ? null : BitmapFactory.decodeFile(new File(WidgetStore.pictures(context), day + ".png").getPath());
        v.setViewVisibility(R.id.widget_picture, picture == null ? View.GONE : View.VISIBLE);
        if (picture != null) v.setImageViewBitmap(R.id.widget_picture, picture);

        v.setViewVisibility(R.id.widget_wear, look || tapped ? View.VISIBLE : View.GONE);
        v.setTextViewText(R.id.widget_wear, context.getString(tapped ? R.string.widget_undo : R.string.widget_wear));
        v.setInt(R.id.widget_wear, "setBackgroundResource", tapped ? R.drawable.widget_button_quiet : R.drawable.widget_button);
        v.setTextColor(R.id.widget_wear, context.getColor(tapped ? R.color.widget_ink : R.color.widget_on_accent));
        Intent wore = new Intent(context, LookWidget.class).setAction(WORE).putExtra("day", day);
        v.setOnClickPendingIntent(R.id.widget_wear, PendingIntent.getBroadcast(context, 1, wore, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));

        Intent open = new Intent(context, MainActivity.class).setAction(OPEN).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK).putExtra("to", about == null ? "/" : about.optString("to", "/"));
        v.setOnClickPendingIntent(R.id.widget, PendingIntent.getActivity(context, 2, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE));
        return v;
    }

    /** A new day needs a new look. It doesn't wake the phone for that, and a few minutes late is fine. */
    private static void rollAtMidnight(Context context, boolean on) {
        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        PendingIntent roll = PendingIntent.getBroadcast(context, 3, new Intent(context, LookWidget.class).setAction(ROLL), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        if (!on) {
            alarms.cancel(roll);
            return;
        }
        Calendar next = Calendar.getInstance();
        next.add(Calendar.DAY_OF_YEAR, 1);
        next.set(Calendar.HOUR_OF_DAY, 0);
        next.set(Calendar.MINUTE, 0);
        next.set(Calendar.SECOND, 20);
        alarms.set(AlarmManager.RTC, next.getTimeInMillis(), roll);
    }
}
