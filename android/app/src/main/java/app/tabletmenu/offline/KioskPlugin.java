package app.tabletmenu.offline;

import android.app.Activity;
import android.app.ActivityManager;
import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageManager;
import android.os.Build;
import android.view.Window;
import android.view.WindowManager;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Kiosk controls: full screen, app pinning / lock task, keeping the screen on, brightness
 * and starting on power-up. With device owner (set once over USB) the lock is complete and
 * silent; without it Android's own "screen pinning" is used.
 */
@CapacitorPlugin(name = "Kiosk")
public class KioskPlugin extends Plugin {
    static final String PREFS = "kiosk";
    static final String PREF_AUTOSTART = "autostart";
    static boolean immersive = true;

    // Android's file picker must stay usable in full kiosk (Backup & USB)
    private static final String[] ALLOWED_PACKAGES_EXTRA = { "com.android.documentsui", "com.google.android.documentsui" };

    private DevicePolicyManager dpm() {
        return (DevicePolicyManager) getContext().getSystemService(Context.DEVICE_POLICY_SERVICE);
    }

    private ComponentName admin() {
        return new ComponentName(getContext(), KioskAdminReceiver.class);
    }

    private boolean isOwner() {
        return dpm().isDeviceOwnerApp(getContext().getPackageName());
    }

    private String lockState() {
        ActivityManager am = (ActivityManager) getContext().getSystemService(Context.ACTIVITY_SERVICE);
        int s = am.getLockTaskModeState();
        return s == ActivityManager.LOCK_TASK_MODE_LOCKED ? "locked" : s == ActivityManager.LOCK_TASK_MODE_PINNED ? "pinned" : "none";
    }

    static void applyImmersive(Activity a) {
        if (a == null) return;
        Window w = a.getWindow();
        WindowInsetsControllerCompat c = WindowCompat.getInsetsController(w, w.getDecorView());
        if (immersive) {
            c.setSystemBarsBehavior(WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            c.hide(WindowInsetsCompat.Type.systemBars());
        } else {
            c.show(WindowInsetsCompat.Type.systemBars());
        }
    }

    private JSObject status() {
        JSObject r = new JSObject();
        r.put("native", true);
        r.put("deviceOwner", isOwner());
        r.put("lockTask", lockState());
        r.put("immersive", immersive);
        r.put("autostart", getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(PREF_AUTOSTART, false));
        r.put("sdk", Build.VERSION.SDK_INT);
        return r;
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(status());
    }

    @PluginMethod
    public void setImmersive(PluginCall call) {
        immersive = call.getBoolean("on", true);
        getActivity().runOnUiThread(() -> {
            applyImmersive(getActivity());
            call.resolve(status());
        });
    }

    @PluginMethod
    public void startLock(PluginCall call) {
        Activity a = getActivity();
        a.runOnUiThread(() -> {
            try {
                if (isOwner()) {
                    String pkg = getContext().getPackageName();
                    String[] pkgs = new String[ALLOWED_PACKAGES_EXTRA.length + 1];
                    pkgs[0] = pkg;
                    System.arraycopy(ALLOWED_PACKAGES_EXTRA, 0, pkgs, 1, ALLOWED_PACKAGES_EXTRA.length);
                    dpm().setLockTaskPackages(admin(), pkgs);
                    if (Build.VERSION.SDK_INT >= 28) dpm().setLockTaskFeatures(admin(), DevicePolicyManager.LOCK_TASK_FEATURE_NONE);
                    dpm().setKeyguardDisabled(admin(), true);
                }
                if (lockState().equals("none")) a.startLockTask();
                call.resolve(status());
            } catch (Exception e) {
                call.reject("Could not lock the app: " + e.getMessage());
            }
        });
    }

    @PluginMethod
    public void stopLock(PluginCall call) {
        Activity a = getActivity();
        a.runOnUiThread(() -> {
            try {
                if (!lockState().equals("none")) a.stopLockTask();
                if (isOwner()) dpm().setKeyguardDisabled(admin(), false);
            } catch (Exception ignored) {}
            call.resolve(status());
        });
    }

    @PluginMethod
    public void keepScreenOn(PluginCall call) {
        boolean on = call.getBoolean("on", true);
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    /** 0.01–1 for this app's window, or -1 to follow the tablet's own brightness. */
    @PluginMethod
    public void setBrightness(PluginCall call) {
        float v = call.getFloat("value", -1f);
        getActivity().runOnUiThread(() -> {
            WindowManager.LayoutParams lp = getActivity().getWindow().getAttributes();
            lp.screenBrightness = v < 0 ? WindowManager.LayoutParams.BRIGHTNESS_OVERRIDE_NONE : Math.max(0.01f, Math.min(1f, v));
            getActivity().getWindow().setAttributes(lp);
            call.resolve();
        });
    }

    /** Start on power-up: boot receiver, and (as device owner) make the menu the Home app. */
    @PluginMethod
    public void setAutostart(PluginCall call) {
        boolean on = call.getBoolean("on", false);
        getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(PREF_AUTOSTART, on).apply();
        ComponentName home = new ComponentName(getContext(), getContext().getPackageName() + ".HomeAlias");
        try {
            if (isOwner()) {
                getContext().getPackageManager().setComponentEnabledSetting(home,
                    on ? PackageManager.COMPONENT_ENABLED_STATE_ENABLED : PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
                if (on) {
                    IntentFilter f = new IntentFilter(Intent.ACTION_MAIN);
                    f.addCategory(Intent.CATEGORY_HOME);
                    f.addCategory(Intent.CATEGORY_DEFAULT);
                    dpm().addPersistentPreferredActivity(admin(), f, home);
                } else {
                    dpm().clearPackagePersistentPreferredActivities(admin(), getContext().getPackageName());
                }
            }
        } catch (Exception e) {
            call.reject("Could not change start-up: " + e.getMessage());
            return;
        }
        call.resolve(status());
    }

    /** Gives up device owner so the app can be uninstalled normally. */
    @PluginMethod
    public void clearDeviceOwner(PluginCall call) {
        Activity a = getActivity();
        a.runOnUiThread(() -> {
            try {
                if (!lockState().equals("none")) a.stopLockTask();
                if (isOwner()) {
                    dpm().setKeyguardDisabled(admin(), false);
                    dpm().clearPackagePersistentPreferredActivities(admin(), getContext().getPackageName());
                    dpm().setLockTaskPackages(admin(), new String[0]);
                    dpm().clearDeviceOwnerApp(getContext().getPackageName());
                }
                getContext().getPackageManager().setComponentEnabledSetting(new ComponentName(getContext(), getContext().getPackageName() + ".HomeAlias"),
                    PackageManager.COMPONENT_ENABLED_STATE_DISABLED, PackageManager.DONT_KILL_APP);
                call.resolve(status());
            } catch (Exception e) {
                call.reject("Could not remove device owner: " + e.getMessage());
            }
        });
    }
}
