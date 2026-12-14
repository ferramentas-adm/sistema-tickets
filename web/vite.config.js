import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
    plugins: [react()],
    // fs.allow: as telas importam o motor do chatbot de supabase/functions/_shared.
    server: { port: 5173, strictPort: true, fs: { allow: [".."] } },
});

