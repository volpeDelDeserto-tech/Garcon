package it.garcon.app;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "GarconUpdates")
public class GarconUpdatesPlugin extends Plugin {
    private static final Pattern APK_URL = Pattern.compile(
        "^https://github\\.com/volpeDelDeserto-tech/Garcon/releases/download/v(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})\\.(0|[1-9][0-9]{0,8})/Garcon\\.apk$");

    @PluginMethod
    public void openDownload(PluginCall call) {
        String url = call.getString("url");
        if (url == null || !APK_URL.matcher(url).matches()) {
            call.reject("Indirizzo aggiornamento non valido.");
            return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                getActivity().startActivity(intent);
                call.resolve();
            } catch (ActivityNotFoundException | SecurityException ex) {
                call.reject("Nessun browser disponibile per il download.");
            }
        });
    }
}
