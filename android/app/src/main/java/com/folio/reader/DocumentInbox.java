package com.folio.reader;

import android.content.ContentResolver;
import android.content.pm.ProviderInfo;
import android.database.Cursor;
import android.net.Uri;
import android.os.Environment;
import android.provider.OpenableColumns;
import android.util.Base64;
import com.getcapacitor.*;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.*;

@CapacitorPlugin(name = "DocumentInbox")
public class DocumentInbox extends Plugin {
    private InputStream stream;
    private static final long MAX_BYTES = 128L * 1024 * 1024;
    private long transferred;
    private final byte[] buffer = new byte[196608];
    void signal() { notifyListeners("available", new JSObject()); }

    @PluginMethod public void next(PluginCall call) {
        closeStream();
        Uri uri = ((MainActivity)getActivity()).takeDocument();
        JSObject result = new JSObject();
        if (uri == null) { call.resolve(result); return; }
        try {
            ContentResolver resolver = getContext().getContentResolver();
            String name = uri.getLastPathSegment();
            if ("content".equals(uri.getScheme())) {
                ProviderInfo provider = getContext().getPackageManager().resolveContentProvider(uri.getAuthority(),0);
                if (provider != null && provider.applicationInfo.uid == getContext().getApplicationInfo().uid)
                    throw new IOException("Private provider");
                if ((getContext().getPackageName()+".fileprovider").equals(uri.getAuthority())) throw new IOException("Private provider");
                try (Cursor c = resolver.query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)) {
                    if (c != null && c.moveToFirst() && !c.isNull(0)) name = c.getString(0);
                }
                result.put("mime",resolver.getType(uri));
            } else if ("file".equals(uri.getScheme())) {
                String path = new File(uri.getPath()).getCanonicalPath();
                String shared = Environment.getExternalStorageDirectory().getCanonicalPath()+File.separator;
                if (!path.startsWith(shared) || path.startsWith(shared+"Android/")) throw new IOException("Private file");
                uri = Uri.fromFile(new File(path));
            } else throw new IOException("Unsupported scheme");
            transferred = 0;
            stream = resolver.openInputStream(uri);
            if (stream == null) throw new IOException("Empty stream");
            result.put("name",name == null ? "Documento" : name);
            call.resolve(result);
        } catch (Exception e) { closeStream(); call.reject("No se pudo leer el archivo con el permiso recibido."); }
    }
    @PluginMethod public void chunk(PluginCall call) {
        try {
            int count = stream.read(buffer);
            if (count > 0 && (transferred += count) > MAX_BYTES) {
                closeStream();
                call.reject("Archivo demasiado grande para el visor (128 MB).");
                return;
            }
            JSObject result = new JSObject();
            if (count < 0) closeStream();
            else result.put("data",Base64.encodeToString(buffer,0,count,Base64.NO_WRAP));
            call.resolve(result);
        } catch (Exception e) { closeStream(); call.reject("Se interrumpió la lectura."); }
    }
    private void closeStream() {
        if (stream != null) try { stream.close(); } catch (IOException ignored) {}
        stream = null;
    }
    @Override protected void handleOnDestroy() { closeStream(); }
}
