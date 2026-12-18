package com.folio.reader;

import android.app.Instrumentation;
import android.content.Intent;
import android.net.Uri;
import android.os.SystemClock;
import android.provider.Settings;
import android.view.KeyEvent;

import androidx.lifecycle.Lifecycle;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.platform.app.InstrumentationRegistry;

import org.junit.Test;
import org.junit.runner.RunWith;

import java.util.concurrent.ArrayBlockingQueue;
import java.util.concurrent.TimeUnit;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.fail;

@RunWith(AndroidJUnit4.class)
public class OpenDocumentTest {
    private final Instrumentation instrumentation = InstrumentationRegistry.getInstrumentation();

    private Intent view(String documentId, String mime) {
        return new Intent(Intent.ACTION_VIEW)
                .setPackage("com.folio.reader")
                .setDataAndType(Uri.parse("content://com.folio.reader.test.samples/" + documentId), mime)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
    }

    private void await(MainActivity activity, String step, String expression) throws InterruptedException {
        long deadline = SystemClock.elapsedRealtime() + 60000;
        while (SystemClock.elapsedRealtime() < deadline) {
            ArrayBlockingQueue<String> result = new ArrayBlockingQueue<>(1);
            instrumentation.runOnMainSync(() -> activity.getBridge().getWebView()
                    .evaluateJavascript(expression, result::offer));
            if ("true".equals(result.poll(2, TimeUnit.SECONDS))) return;
            SystemClock.sleep(200);
        }
        fail(step);
    }

    @Test public void externalDocumentsAndBackStackInAirplaneMode() throws Exception {
        assertEquals("La prueba requiere modo avión", 1, Settings.Global.getInt(
                instrumentation.getTargetContext().getContentResolver(), Settings.Global.AIRPLANE_MODE_ON, 0));
        MainActivity reader = (MainActivity) instrumentation.startActivitySync(view("1", "text/plain"));
        try {
            await(reader, "TXT inicial", "document.querySelector('.reader-title')?.textContent.includes('Apuntes.txt')"
                    + " && document.querySelector('article')?.textContent.includes('Muestra de texto sin red')");

            Intent send = new Intent(Intent.ACTION_SEND)
                    .setPackage("com.folio.reader")
                    .setType("application/octet-stream")
                    .putExtra(Intent.EXTRA_STREAM, Uri.parse("content://com.folio.reader.test.samples/3"))
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            instrumentation.getTargetContext().startActivity(send);
            await(reader, "Código compartido con MIME genérico",
                    "document.querySelector('.reader-title')?.textContent.includes('Muestra.kt')"
                    + " && document.querySelector('.cm-content')?.textContent.includes('ejemploFolio')");

            instrumentation.getTargetContext().startActivity(view("2", "application/pdf"));
            await(reader, "PDF en la actividad existente", "document.querySelector('.reader-title')?.textContent.includes('Lectura.pdf')"
                    + " && document.querySelector('.textLayer')?.textContent.includes('Muestra de PDF sin red')");

            instrumentation.runOnMainSync(() -> reader.getBridge().getWebView().evaluateJavascript(
                    "document.querySelector('button[aria-label=\"Índice y marcadores\"]').click()", null));
            await(reader, "Panel de índice", "!!document.querySelector('.drawer')");
            instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            await(reader, "Atrás cierra solo el panel", "!document.querySelector('.drawer') && !!document.querySelector('.reader')");
            instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            await(reader, "Atrás regresa a la biblioteca", "!!document.querySelector('.library') && !document.querySelector('.reader')");
            instrumentation.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            long deadline = SystemClock.elapsedRealtime() + 15000;
            while (SystemClock.elapsedRealtime() < deadline) {
                if (reader.getLifecycle().getCurrentState() == Lifecycle.State.CREATED && !reader.isFinishing()) return;
                SystemClock.sleep(100);
            }
            fail("Atrás debe dejar la actividad en segundo plano");
        } finally {
            instrumentation.runOnMainSync(reader::finish);
        }
    }
}
