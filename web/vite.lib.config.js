// Build como biblioteca, para o Silva Connect importar <SuporteTickets>.
// Gera web/dist-lib/suporte-tickets.js (ES module) e o CSS. React fica de fora: usa o da plataforma.
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    plugins: [react()],
    // web/public guarda o kit da landing (Taste Skill), que só o build das telas usa
    publicDir: false,
    build: {
        outDir: "dist-lib",
        emptyOutDir: true,
        lib: { entry: "src/index.js", formats: ["es"], fileName: () => "suporte-tickets.js" },
        rollupOptions: { external: ["react", "react-dom", "react/jsx-runtime"] },
    },
});

