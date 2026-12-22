// Endereço da API usado pelas páginas. Com `npm run web:dev`, as telas (:5173) chamam a API local (:3000).
// No build publicado, as telas saem do mesmo servidor da API (servidor/main.js), então o caminho é relativo.
// VITE_API_URL vale mais que os dois: use só se a API ficar em outro endereço.
export const API = import.meta.env.VITE_API_URL
    || (import.meta.env.DEV ? "http://127.0.0.1:3000/api/v1" : "/api/v1");
