import { createServer } from "vite";

// These tests use the source modules via SSR. Avoid scanning unrelated
// Xcode archives and web builds for browser entry points.
export function testServer() {
  return createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    appType: "custom",
    optimizeDeps: { noDiscovery: true },
  });
}
