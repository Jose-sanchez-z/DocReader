# Folio

Lector Android de documentos locales, desarrollado con Vue 3 y Capacitor. Permite abrir archivos desde el selector o desde **Abrir con Folio**, consultar el índice, buscar, guardar citas y reanudar la lectura.

## Desarrollo

Con Node 20.19 o posterior, ejecuta `npm ci` y `npm run dev` para trabajar sobre la interfaz. Para generar el APK instala el JDK 21 y el SDK de Android 35, configura `ANDROID_HOME` y ejecuta:

```sh
npm run android
cd android
./gradlew assembleDebug
```

El APK de depuración se genera en `android/app/build/outputs/apk/debug/app-debug.apk`. GitHub Actions ejecuta el mismo flujo en cada push y publica el artefacto **Folio-APK**.

## Lectura

Los visores en `src/readers/` procesan PDF, DOCX, XLSX, XLS, CSV, PPTX, EPUB, Markdown, TXT, JSON, SQL, XML y LOG en el dispositivo. PowerPoint se presenta como tarjetas con texto, imágenes y notas. En PDF, la selección y la búsqueda requieren una capa de texto. El visor EPUB admite libros sin DRM.

La biblioteca utiliza IndexedDB para guardar una copia de los archivos y su progreso. El modo privado mantiene la sesión en memoria. Los marcadores y resaltados se almacenan por separado del original. Compartir un fragmento o una página abre el selector de Android.

## Verificación en Android

1. Instala el APK y activa el modo avión. Abre un PDF desde Archivos con Folio cerrado y abre un segundo documento con Folio en ejecución.
2. Guarda un marcador, cambia de página, vuelve a la biblioteca y reabre el documento. Comprueba la posición y las citas.
3. Activa el modo privado y abre un archivo nuevo. Regresa a la biblioteca y reinicia la aplicación para verificar que el archivo no aparece en Recientes.
4. Abre un panel y pulsa Atrás. La primera pulsación cierra el panel, la siguiente vuelve a la biblioteca y la última minimiza Folio.

La acción **Prueba de apertura en Android** comprueba el contenido de un TXT abierto por intent y de un PDF recibido por la misma actividad. Ejecuta ambas lecturas en modo avión y verifica las tres pulsaciones de Atrás. Para repetirla en un emulador local, activa el modo avión y ejecuta `./gradlew :app:connectedDebugAndroidTest` desde `android/` después de `npm run android`.
