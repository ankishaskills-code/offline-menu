package app.tabletmenu.offline;

import android.app.Activity;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Copies a menu package or backup from the app's private storage to a place the owner
 * chooses with Android's own file picker: Downloads (visible from a PC over USB) or a
 * USB pendrive. No storage permission is needed and nothing goes over the network.
 */
@CapacitorPlugin(name = "MenuFiles")
public class MenuFilesPlugin extends Plugin {

    private File privateFile(String path) throws Exception {
        File base = getContext().getFilesDir().getCanonicalFile();
        File f = new File(base, path).getCanonicalFile();
        if (!f.getPath().startsWith(base.getPath() + File.separator)) throw new SecurityException("Path outside app storage");
        if (!f.isFile()) throw new java.io.FileNotFoundException("File not found: " + path);
        return f;
    }

    @PluginMethod
    public void saveAs(PluginCall call) {
        String path = call.getString("path");
        String fileName = call.getString("fileName", "menu.zip");
        try {
            privateFile(path);
        } catch (Exception e) {
            call.reject(e.getMessage());
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/zip");
        intent.putExtra(Intent.EXTRA_TITLE, fileName);
        startActivityForResult(call, intent, "saveAsResult");
    }

    @ActivityCallback
    private void saveAsResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        if (result.getResultCode() != Activity.RESULT_OK || result.getData() == null || result.getData().getData() == null) {
            JSObject r = new JSObject();
            r.put("saved", false);
            call.resolve(r);
            return;
        }
        Uri target = result.getData().getData();
        String path = call.getString("path");
        new Thread(() -> {
            try (InputStream in = new FileInputStream(privateFile(path)); OutputStream out = getContext().getContentResolver().openOutputStream(target, "w")) {
                if (out == null) throw new java.io.IOException("Cannot write to the chosen place");
                byte[] buf = new byte[256 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                out.flush();
                JSObject r = new JSObject();
                r.put("saved", true);
                r.put("name", displayName(target));
                call.resolve(r);
            } catch (Exception e) {
                call.reject("Could not save the file: " + e.getMessage());
            }
        }).start();
    }

    private String displayName(Uri uri) {
        try (Cursor c = getContext().getContentResolver().query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
            if (c != null && c.moveToFirst()) return c.getString(0);
        } catch (Exception ignored) {}
        return uri.getLastPathSegment();
    }
}
