import { fileURLToPath } from "node:url";
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import { version } from "./package.json";

const envDir = fileURLToPath(new URL("../..", import.meta.url));

function getSupabaseOrigin(url: string | undefined): string | undefined {
  if (!url) {
    return undefined;
  }

  try {
    const { origin, protocol } = new URL(url);
    return protocol === "https:" || protocol === "http:" ? origin : undefined;
  } catch {
    return undefined;
  }
}

export default defineConfig(({ mode }) => {
  const { VITE_SUPABASE_URL } = loadEnv(mode, envDir, "VITE_SUPABASE_URL");
  const supabaseOrigin = getSupabaseOrigin(VITE_SUPABASE_URL);

  return {
    envDir,
    envPrefix: ["VITE_", "NEXT_PUBLIC_"],
    plugins: [
      react(),
      {
        name: "supabase-preconnect",
        transformIndexHtml() {
          return supabaseOrigin ? [{
            tag: "link",
            attrs: { rel: "preconnect", href: supabaseOrigin, crossorigin: "anonymous" },
            injectTo: "head-prepend",
          }] : [];
        },
      },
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
