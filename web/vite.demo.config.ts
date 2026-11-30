// Build da DEMONSTRAÇÃO: um único HTML com tudo embutido (abre com dois cliques, sem servidor).
// Depois do build, scripts/inline-demo.mjs junta JS e CSS dentro do HTML.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  base: "./",
  server: { port: 5175, fs: { allow: [".."] } },
  build: {
    outDir: "dist-demo",
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    modulePreload: false,
    rollupOptions: { input: "demo.html", output: { inlineDynamicImports: true } },
  },
});
