import { Capacitor, registerPlugin } from "@capacitor/core";
import { App } from "@capacitor/app";
import { KeepAwake } from "@capacitor-community/keep-awake";
import { Share } from "@capacitor/share";
const inbox = registerPlugin("DocumentInbox");
export const native = Capacitor.isNativePlatform();
let lock;
export async function awake(on) {
  if (native)
    try {
      await (on ? KeepAwake.keepAwake() : KeepAwake.allowSleep());
      return;
    } catch {}
  if (on && !document.hidden)
    lock = await navigator.wakeLock?.request("screen").catch(() => null);
  else await lock?.release().catch(() => {});
}
export const minimize = () => native && App.minimizeApp();
export async function connect(open, back, report) {
  if (!native) return;
  await App.addListener("backButton", back);
  let draining = false,
    again = false;
  async function drain() {
    if (draining) {
      again = true;
      return;
    }
    draining = true;
    try {
      do {
        again = false;
        for (;;) {
          let doc;
          try {
            doc = await inbox.next();
          } catch (e) {
            report(e.message);
            if (e.code === "UNAVAILABLE" || e.code === "UNIMPLEMENTED") return;
            continue;
          }
          if (!doc.name) break;
          try {
            const chunks = [];
            for (;;) {
              const { data } = await inbox.chunk();
              if (data === undefined) break;
              chunks.push(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)));
            }
            await open(new File(chunks, doc.name, { type: doc.mime || "" }));
          } catch (e) {
            report(e.message);
          }
        }
      } while (again);
    } finally {
      draining = false;
    }
  }
  await inbox.addListener("available", drain);
  await drain();
}
export async function share(text, canvas) {
  if (text) {
    await Share.share({ text });
    return;
  }
  if (!canvas) throw new Error("Esta página no contiene texto.");
  const { Filesystem, Directory } = await import("@capacitor/filesystem");
  const path = "folio-share/page-" + crypto.randomUUID() + ".png";
  const { uri } = await Filesystem.writeFile({
    directory: Directory.Cache,
    path,
    recursive: true,
    data: canvas.toDataURL().split(",")[1],
  });
  await Share.share({ files: [uri] });
}
