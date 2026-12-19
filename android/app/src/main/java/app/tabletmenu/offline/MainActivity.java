package app.tabletmenu.offline;

import android.os.Bundle;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(MenuFilesPlugin.class);
        registerPlugin(KioskPlugin.class);
        registerPlugin(LanPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        KioskPlugin.applyImmersive(this);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        // System bars come back after dialogs and swipes; hide them again
        if (hasFocus) KioskPlugin.applyImmersive(this);
    }
}
