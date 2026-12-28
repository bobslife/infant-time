import { build } from "vite";
import { cp, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

// App Intents use the app's WebKit session. The remote shell needs only
// the action bundle and a Capacitor entry point, independent of the web UI.
await build({
  configFile: false,
  envDir: "../..",
  publicDir: false,
  build: {
    emptyOutDir: true,
    lib: {
      entry: fileURLToPath(import.meta.resolve("@infant-time/widget/widgetAction")),
      name: "WidgetActions",
      formats: ["iife"],
      fileName: () => "widget-actions.js",
    },
  },
});
if (process.env.CAP_SERVER_URL === "") {
  // Local WebView testing explicitly opts into an existing web build.
  await cp("../web/dist", "dist", { recursive: true });
} else {
  await writeFile("dist/index.html", '<!doctype html><meta charset="utf-8"><title>앙팡타임</title>');
}
