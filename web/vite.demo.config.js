// Build da DEMONSTRAÇÃO: um único HTML com tudo embutido (abre com dois cliques, sem servidor).
// Depois do build, scripts/inline-demo.mjs junta JS e CSS dentro do HTML.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    plugins: [react()],
    // Carimbo da versão na barra da demonstração (horário de Brasília).
    define: {
        __VERSAO_DEMO__: JSON.stringify(new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })),
    },
    base: "./",
    // web/public guarda o kit da landing (Taste Skill), que só o build das telas usa
    publicDir: false,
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

