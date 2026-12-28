import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { version } from "./package.json";

export default defineConfig(() => {
  return {
    envDir: "../..",
    envPrefix: ["VITE_", "NEXT_PUBLIC_"],
    plugins: [
      react(),
      {
        name: "web-version",
        generateBundle() {
          this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version }) });
        },
      },
    ],
    optimizeDeps: { entries: ["index.html", "tests/*.html"] },
    server: {
      host: "127.0.0.1",
      port: 3000,
      strictPort: true,
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes("node_modules")) {
              return undefined;
            }

            if (id.includes("@supabase")) {
              return "vendor-supabase";
            }

            if (id.includes("@capacitor")) {
              return "vendor-capacitor";
            }

            return "vendor";
          },
        },
      },
    },
  };
});
