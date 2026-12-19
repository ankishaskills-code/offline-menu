package app.tabletmenu.offline;

import android.app.admin.DeviceAdminReceiver;

/**
 * Lets the app become the tablet's "device owner" for full kiosk mode. Set once over USB:
 *   adb shell dpm set-device-owner app.tabletmenu.offline/.KioskAdminReceiver
 * Admin → Settings → Kiosk can remove it again (needed before uninstalling).
 */
public class KioskAdminReceiver extends DeviceAdminReceiver {}
