import { mimeTypes, types } from "../src/core/formats.js";
import { readFileSync, writeFileSync } from "node:fs";
const path = "android/app/src/main/AndroidManifest.xml";
const xml = readFileSync(path, "utf8");
const data = (attribute, values) =>
  values
    .map(
      (v) => "                <data android:" + attribute + '="' + v + '" />',
    )
    .join("\n");
const mime = data("mimeType", [
  ...mimeTypes,
  "text/*",
  "application/octet-stream",
]);
const schemes = data("scheme", ["content", "file"]);
const filter = (action, body) => `            <intent-filter>
                <action android:name="android.intent.action.${action}" />
                <category android:name="android.intent.category.DEFAULT" />
${body}
            </intent-filter>`;
const filters = [
  filter("VIEW", schemes + "\n" + mime),
  filter(
    "VIEW",
    schemes +
      "\n" +
      data("host", ["*"]) +
      "\n" +
      data(
        "pathPattern",
        Object.keys(types).map((ext) => ".*\\\\." + ext),
      ),
  ),
  filter("SEND", mime),
];
const result =
  xml.slice(
    0,
    xml.indexOf(
      "            <intent-filter>",
      xml.indexOf("android.intent.action.MAIN"),
    ),
  ) +
  filters.join("\n") +
  "\n" +
  xml.slice(xml.indexOf("        </activity>"));
if (process.argv.includes("--check")) {
  if (result !== xml) throw Error("Ejecuta node scripts/intents.mjs");
} else writeFileSync(path, result);
