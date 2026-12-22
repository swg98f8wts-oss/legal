import fs from "node:fs";
import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

function copyRussianDictionaryPlugin() {
  return {
    name: "copy-russian-dictionary",
    buildStart() {
      const srcDir = path.resolve(__dirname, "node_modules/dictionary-ru");
      const dstDir = path.resolve(__dirname, "public/dictionaries");
      if (!fs.existsSync(path.join(srcDir, "index.dic"))) return;
      fs.mkdirSync(dstDir, { recursive: true });
      for (const ext of ["aff", "dic"] as const) {
        const dst = path.join(dstDir, `ru.${ext}`);
        if (!fs.existsSync(dst)) {
          fs.copyFileSync(path.join(srcDir, `index.${ext}`), dst);
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [copyRussianDictionaryPlugin(), react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ["**/src-tauri/**"],
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
  },
});
