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
        if (intent == null) return;
        Uri uri;
        if (Intent.ACTION_VIEW.equals(intent.getAction())) {
            uri = intent.getData();
        } else if (Intent.ACTION_SEND.equals(intent.getAction())) {
            Object stream = intent.getParcelableExtra(Intent.EXTRA_STREAM);
            uri = stream instanceof Uri ? (Uri) stream : null;
            if (uri == null && intent.getClipData() != null && intent.getClipData().getItemCount() > 0)
                uri = intent.getClipData().getItemAt(0).getUri();
        } else return;
        if (uri == null) return;
        synchronized (pending) { pending.add(uri); }
        PluginHandle handle = getBridge().getPlugin("DocumentInbox");
        if (handle != null) ((DocumentInbox) handle.getInstance()).signal();
    }

    Uri takeDocument() {
        synchronized (pending) { return pending.poll(); }
    }
}
