// Testes de tela (npm run test:e2e). O sistema sobe sozinho, num banco temporário: veja e2e/servidor.mjs.
import { freemem } from "node:os";
import { defineConfig } from "@playwright/test";
import { URL_SITE } from "./e2e/ambiente.mjs";

// Cada processo de teste tem o seu sistema, que ocupa mais de 1 GB com o navegador: o segundo só sobe se sobrar memória.
const SISTEMAS = Number(process.env.E2E_SISTEMAS) || (freemem() > 3e9 ? 2 : 1);
const porta = (i) => 3210 + i * 10;

export default defineConfig({
  testDir: "e2e",
  testIgnore: "example.spec.js", // exemplo do instalador: só abre o site do Playwright
  workers: SISTEMAS,
  fullyParallel: false, // dentro de um arquivo, um teste por vez: eles dividem o banco e a caixa de entrada
  timeout: 45_000,
  expect: { timeout: 10_000 }, // o PC de 8 GB às vezes demora
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: URL_SITE,
    actionTimeout: 10_000,
    channel: "msedge", // o Edge do Windows: não precisa baixar navegador
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
  webServer: Array.from({ length: SISTEMAS }, (_, i) => ({
    command: "node e2e/servidor.mjs", env: { TEST_PARALLEL_INDEX: String(i) }, url: `http://127.0.0.1:${porta(i)}`, timeout: 90_000, reuseExistingServer: false,
  })),
});
