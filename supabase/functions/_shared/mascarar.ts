// Proteção de credenciais (escopo 7.7): mascara segredos antes de gravar texto.
// Código puro, sem dependências, para rodar no Deno (API) e no Node (testes unitários).

export const AVISO_SEGREDO = "Não envie senhas ou chaves por aqui.";

const PADROES: Array<[RegExp, (...m: string[]) => string]> = [
  // Chaves no formato sk-... (ex.: sk-ant-api03-...)
  [/\b(sk-(?:ant-)?)[A-Za-z0-9_-]{8,}/g, (_m, prefixo) => `${prefixo}****`],
  // "senha: valor", "password=valor", "token: valor", "api key: valor"
  [
    /\b(senha|password|passwd|pwd|token|api[ _-]?key|chave)(\s*[:=]\s*)\S+/gi,
    (_m, rotulo, separador) => `${rotulo}${separador}****`,
  ],
  // Sequências longas de letras e números (32+), como tokens e JWT.
  [
    /\b(?=[A-Za-z0-9_]*[A-Za-z])(?=[A-Za-z0-9_]*\d)[A-Za-z0-9_]{32,}\b/g,
    (m) => `${m.slice(0, 4)}****`,
  ],
];

export function mascararSegredos(texto: string): { texto: string; mascarado: boolean } {
  let resultado = texto;
  for (const [regex, troca] of PADROES) {
    resultado = resultado.replace(regex, troca as (substring: string, ...args: string[]) => string);
  }
  return { texto: resultado, mascarado: resultado !== texto };
}
