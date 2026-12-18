# Folio 2

Lector local para Android, con Vue 3, Capacitor 7 y WebView. Los motores, las fuentes, los estilos y los Workers se distribuyen en el APK. La lectura no requiere un servidor de conversión ni acceso a una CDN.

## Desarrollo

Se recomienda Node 22, JDK 21, Android SDK 35 y Build Tools 34.0.0. Define `ANDROID_HOME` para la compilación nativa.

```sh
npm ci
npm test
npm run dev
```

Para generar una APK de desarrollo y las pruebas instrumentadas desde la raíz del proyecto, ejecuta

```sh
npm run android
cd android
./gradlew :app:assembleDebug :app:assembleDebugAndroidTest
```

El APK local queda en `android/app/build/outputs/apk/debug/app-debug.apk`. La clave de depuración puede cambiar entre equipos. Utiliza únicamente las versiones firmadas con la clave de distribución para instalaciones que deban conservarse.

## Lectura

| Visor | Funciones |
| --- | --- |
| DOCX | docx-preview, páginas y vista continua, márgenes, tablas, imágenes, encabezados y pies. Se miden bloques si faltan saltos de página. |
| PPTX | SVG y OOXML, proporciones originales, patrones y diseños, formas, imágenes, estilos de texto, tablas, miniaturas y notas. Desliza horizontalmente para pasar de diapositiva con zoom al 100 %. |
| XLSX, XLS, CSV, TSV | SheetJS en un Worker, hojas, celdas combinadas, tamaños de fila y columna, formatos y cuadrícula virtual. Toca una celda y después Copiar. CSV y TSV incluyen vista de código. |
| PDF | PDF.js con fuentes y CMaps locales, búsqueda, selección, índice, miniaturas, desplazamiento continuo, recorte opcional y atenuación nocturna. |
| EPUB | Lectura de capítulos y recursos del contenedor, CSS interno, portada disponible en el índice, temas y paginación. Usa EPUB.js para anclas CFI. |
| MD y Markdown | Vista previa GFM con KaTeX, bloques resaltados, Mermaid y código original. |
| Código y datos | CodeMirror 6 de solo lectura, tema claro u oscuro, búsqueda, ir a línea, plegado según lenguaje, numeración y ajuste de líneas. |

El registro de extensiones y MIME está en [formats.js](src/core/formats.js). Incluye SQL, JSON, XML, YAML, YML, TOML, INI, ENV, Java, Kotlin, Python, JS, TS, Vue, JSX, TSX, HTML, CSS, SCSS, C, C++, C#, PHP, Go, Rust, SH, BAT, Gradle, Properties, LOG y TXT. Después de cambiarlo ejecuta `node scripts/intents.mjs`. La prueba `npm test` comprueba que el manifiesto se mantenga sincronizado.

Los adjuntos se reciben por `ACTION_VIEW` y `ACTION_SEND`. La aparición en el selector depende del MIME, la URI, los permisos y la aplicación de origen. El botón Atrás cierra primero los paneles y las vistas auxiliares, vuelve a la biblioteca y finalmente minimiza Folio. La pantalla permanece activa durante la lectura.

### Datos y límites

Se conserva la base IndexedDB `Folio`, con almacenes `files` y `documents` e identificación SHA-256. Los campos nuevos de posición se leen con valores predeterminados. Las citas antiguas basadas en offsets pueden necesitar reajuste si cambió la composición del documento. El modo privado no guarda el archivo, progreso ni citas. Los archivos .env se abren automáticamente en privado. La copia explícita al portapapeles y el envío a otras aplicaciones quedan fuera de esa protección.

- Los visores no ejecutan macros ni SQL. Los documentos EPUB y Word se muestran en marcos aislados sin ejecución de scripts. Las fuentes sustitutas y sus licencias se incluyen en `public/fonts`.
- Office se reconstruye a partir del contenido disponible. Pueden variar saltos automáticos, tablas largas, objetos flotantes, fuentes ausentes, dibujos complejos, gráficos, estilos heredados y SmartArt. No se reproducen animaciones, objetos OLE ni transiciones. Los libros de cálculo utilizan resultados de fórmulas almacenados. La interpretación de estilos es más completa en XLSX que en XLS.
- EPUB sin DRM. El CSS y los recursos externos se restringen al contenido seguro y local. El PDF requiere una capa de texto para buscar o seleccionar. El recorte visual es reversible y no modifica el original.
- Se rechazan archivos de más de 128 MiB y archivos ZIP con más de 15 000 entradas, más de 256 MiB declarados en total o partes individuales de más de 96 MiB. ZIP64 y archivos cifrados no se admiten. El límite no garantiza memoria suficiente en todos los teléfonos. Para código de más de cinco millones de caracteres se omite la gramática. Las búsquedas se limitan a 100 resultados.

## Distribución y firma

El workflow [Folio Android](.github/workflows/build-apk.yml) valida el proyecto en cada push. Para distribuir, ejecuta **Run workflow** desde **main**, con la opción de release activada. El trabajo publica como artefacto únicamente la APK de distribución una vez verificada la firma.

Configura estos cuatro secretos de GitHub Actions en el repositorio. No los incluyas en el código ni en los registros.

| Secreto | Valor |
| --- | --- |
| KEYSTORE_BASE64 | Keystore de distribución codificado en Base64 |
| KEYSTORE_PASSWORD | Contraseña del almacén |
| KEY_ALIAS | Alias de la clave privada |
| KEY_PASSWORD | Contraseña de la clave |

El script [release.sh](scripts/release.sh) utiliza un almacén temporal con permisos restringidos, lo elimina al terminar y compara la huella SHA-256 del certificado de la APK con la del alias. Guarda una copia segura de la clave original y comprueba que la huella coincida con la de las instalaciones existentes antes de la primera distribución. Para una compilación local firmada, define los cuatro secretos de forma segura en el entorno y un entero positivo `FOLIO_BUILD`, y ejecuta `bash scripts/release.sh` después de `npm run android`.

Se conserva `com.folio.reader`. Para la ejecución N del workflow se genera `versionCode = 2000000 + N` y `versionName = 2.0.N`. Inicia una ejecución nueva para cada versión. Reintentar la misma ejecución reutiliza su número. Si se cambia de workflow, ajusta la base para superar la última versión distribuida.

**Una clave distinta puede impedir actualizar la instalación anterior.** Las APK debug de runners anteriores pueden tener certificados distintos. En Google Play, la clave de subida también puede diferir de la de firma de la aplicación. Una desinstalación borra los datos locales. No desinstales una versión con datos importantes sin recuperar antes lo que necesites conservar.

## Validación

Tras `npm run build`, inicia `node_modules/.bin/vite preview --host 127.0.0.1 --strictPort` y ejecuta en otra terminal

```sh
python -m pip install -r tests/requirements.txt
python -m playwright install chromium
python tests/viewers.py
```

Se pueden indicar `CHROMIUM` y `FOLIO_URL` para usar un navegador instalado y otro puerto local. Las pruebas generan documentos sintéticos, bloquean peticiones externas y comprueban contenido, estilos, navegación, reapertura y privacidad. Las pruebas no establecen equivalencia visual exacta con Microsoft Office.

En un dispositivo o emulador con modo avión activado, ejecuta `./gradlew :app:connectedDebugAndroidTest` dentro de `android/`. El workflow de [pruebas Android](.github/workflows/test-android.yml) comprueba apertura inicial, código compartido, PDF y botón Atrás. Antes de publicar, comprueba en un teléfono los gestos de zoom, la rotación, los selectores externos y la actualización con dos APK consecutivas firmadas con la misma clave y un documento fijado.
