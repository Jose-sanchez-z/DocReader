package com.folio.reader;

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.PluginHandle;
import java.util.ArrayDeque;

public class MainActivity extends BridgeActivity {
    private final ArrayDeque<Uri> pending = new ArrayDeque<>();

    @Override public void onCreate(Bundle state) {
        registerPlugin(DocumentInbox.class);
        super.onCreate(state);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        accept(intent);
    }

    private void accept(Intent intent) {
        if (intent == null || !Intent.ACTION_VIEW.equals(intent.getAction())) return;
        Uri uri = intent.getData();
        if (uri == null) return;
        synchronized (pending) { pending.add(uri); }
        PluginHandle handle = getBridge().getPlugin("DocumentInbox");
        if (handle != null) ((DocumentInbox) handle.getInstance()).signal();
    }

    Uri takeDocument() {
        synchronized (pending) { return pending.poll(); }
    }
}
