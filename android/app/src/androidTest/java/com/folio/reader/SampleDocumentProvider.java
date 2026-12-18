package com.folio.reader;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.graphics.Paint;
import android.graphics.pdf.PdfDocument;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;

import java.io.File;
import java.io.FileNotFoundException;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;

/** A separate, test-only package serving generated, read-only documents. */
public class SampleDocumentProvider extends ContentProvider {
    private static final String TXT = "/1";
    private static final String CODE = "/3";
    private static final String PDF = "/2";

    @Override public boolean onCreate() { return true; }

    @Override public String getType(Uri uri) {
        if (TXT.equals(uri.getPath())) return "text/plain";
        if (CODE.equals(uri.getPath())) return "application/octet-stream";
        if (PDF.equals(uri.getPath())) return "application/pdf";
        throw new IllegalArgumentException("Unknown sample");
    }

    private String name(Uri uri) {
        if (CODE.equals(uri.getPath())) return "Muestra.kt";
        return getType(uri).equals("text/plain") ? "Apuntes.txt" : "Lectura.pdf";
    }

    @Override public Cursor query(Uri uri, String[] projection, String selection,
                                  String[] selectionArgs, String order) {
        MatrixCursor result = new MatrixCursor(new String[]{OpenableColumns.DISPLAY_NAME});
        result.addRow(new Object[]{name(uri)});
        return result;
    }

    @Override public ParcelFileDescriptor openFile(Uri uri, String mode) throws FileNotFoundException {
        if (!"r".equals(mode)) throw new FileNotFoundException("Read only");
        File file = new File(getContext().getCacheDir(), name(uri));
        try (FileOutputStream out = new FileOutputStream(file)) {
            if (CODE.equals(uri.getPath())) {
                out.write("val ejemploFolio = 42".getBytes(StandardCharsets.UTF_8));
            } else if (TXT.equals(uri.getPath())) {
                out.write("Muestra de texto sin red".getBytes(StandardCharsets.UTF_8));
            } else {
                PdfDocument doc = new PdfDocument();
                try {
                    PdfDocument.Page page = doc.startPage(new PdfDocument.PageInfo.Builder(320, 420, 1).create());
                    page.getCanvas().drawText("Muestra de PDF sin red", 20, 60, new Paint());
                    doc.finishPage(page);
                    doc.writeTo(out);
                } finally {
                    doc.close();
                }
            }
        } catch (IOException e) {
            throw new FileNotFoundException(e.getMessage());
        }
        return ParcelFileDescriptor.open(file, ParcelFileDescriptor.MODE_READ_ONLY);
    }

    @Override public Uri insert(Uri uri, ContentValues values) { throw new UnsupportedOperationException(); }
    @Override public int update(Uri uri, ContentValues values, String s, String[] args) { throw new UnsupportedOperationException(); }
    @Override public int delete(Uri uri, String s, String[] args) { throw new UnsupportedOperationException(); }
}
