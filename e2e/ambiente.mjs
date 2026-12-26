// Endereços e segredos dos testes de tela. Tudo é local e de mentira: nenhum valor vem de servidor/.env.
// Cada processo do Playwright tem o seu sistema (banco, caixa de entrada e servidor), em portas próprias.
const PARTE = Number(process.env.TEST_PARALLEL_INDEX ?? 0) * 10;
export const PORTA_API = 3210 + PARTE, PORTA_BANCO = 55433 + PARTE, PORTA_CAIXA = 4710 + PARTE;
export const URL_SITE = `http://127.0.0.1:${PORTA_API}`;
export const URL_CAIXA = `http://127.0.0.1:${PORTA_CAIXA}`;
export const URL_BANCO = `postgres://postgres:x@127.0.0.1:${PORTA_BANCO}/postgres?sslmode=disable`;
export const SEGREDO_CRON = "cron_local_teste_0123456789abcdef0123";
export const SEGREDO_WEBHOOK = `whsec_${Buffer.from("segredo-de-teste-do-webhook").toString("base64")}`;
export const SEGREDO_SESSAO = "sessao_local_teste_0123456789abcdef0123456789";
export const DOMINIO_ENTRADA = "entrada.exemplo.com";
// Os ajudantes de tests/api leem estas duas: aqui eles só podem falar com o sistema de teste, nunca com a homologação.
process.env.API_URL = `${URL_SITE}/api/v1`;
delete process.env.TESTE_DB_URL;
