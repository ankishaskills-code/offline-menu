package app.tabletmenu.offline;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Opens the menu after the tablet is switched on, when "Start on power-up" is on. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction()) && !"android.intent.action.LOCKED_BOOT_COMPLETED".equals(intent.getAction())) return;
        if (!context.getSharedPreferences(KioskPlugin.PREFS, Context.MODE_PRIVATE).getBoolean(KioskPlugin.PREF_AUTOSTART, false)) return;
        Intent launch = new Intent(context, MainActivity.class);
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            context.startActivity(launch);
        } catch (Exception ignored) {
            // Android 10+ may block this unless the app is device owner or the Home app
        }
    }
}
