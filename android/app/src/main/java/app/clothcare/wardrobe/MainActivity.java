package app.clothcare.wardrobe;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(ShareInPlugin.class);
        registerPlugin(HomeWidgetPlugin.class);
        registerPlugin(AppUpdatePlugin.class);
        super.onCreate(savedInstanceState);
        // Matches the page, so opening the app in the dark doesn't flash white.
        getBridge().getWebView().setBackgroundColor(getColor(R.color.ground));
    }
}
