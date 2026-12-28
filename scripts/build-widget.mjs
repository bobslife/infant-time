import { build } from "vite";

// A self-contained entry for App Intents. It runs in the app's own WebKit
// storage context, so credentials never need to enter the shared App Group.
await build({
  configFile: false,
  publicDir: false,
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    emptyOutDir: false,
    lib: { entry: "src/lib/widget/widgetAction.ts", name: "WidgetActions",
      formats: ["iife"], fileName: () => "widget-actions.js" },
  },
});
