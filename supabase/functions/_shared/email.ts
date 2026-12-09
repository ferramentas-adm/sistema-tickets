// Validação de e-mail: função pura, usada pela API (Deno) e pelos testes (Node).
// Não consulta DNS: confere só o formato, e devolve o e-mail normalizado para gravar.

export type ResultadoEmail = { ok: true; email: string } | { ok: false; motivo: string };

export function validarEmail(entrada: unknown): ResultadoEmail {
  if (typeof entrada !== "string" || !entrada.trim()) return { ok: false, motivo: "Informe o e-mail." };
  const email = entrada.trim().toLowerCase();
  // Uma parte local, um único @ e um domínio com pelo menos um ponto; nada de espaços.
  const partes = email.split("@");
  if (partes.length !== 2 || /\s/.test(email)) return { ok: false, motivo: "E-mail inválido." };
  const [local, dominio] = partes;
  // Limites do padrão (RFC 5321): parte local até 64, total até 254.
  if (local.length > 64 || email.length > 254) return { ok: false, motivo: "E-mail longo demais." };
  // Parte local só com o conjunto usado na prática: letras, números e . _ % + -
  // (sem aspas, vírgula, < > ou controle, que abrem espaço para injetar cabeçalho de e-mail).
  if (!/^[a-z0-9._%+-]+$/.test(local)) return { ok: false, motivo: "E-mail inválido." };
  if (!local || !dominio.includes(".")) return { ok: false, motivo: "E-mail inválido." };
  // Parte local: sem ponto no começo, no fim ou repetido.
  if (local.startsWith(".") || local.endsWith(".") || local.includes("..")) return { ok: false, motivo: "E-mail inválido." };
  // Domínio: rótulos de letras, números e hífen (sem hífen nas pontas); final com 2+ letras.
  const rotulos = dominio.split(".");
  const rotuloOk = (r: string) => /^[a-z0-9]([a-z0-9-]*[a-z0-9])?$/.test(r);
  if (!rotulos.every(rotuloOk) || !/^[a-z]{2,}$/.test(rotulos[rotulos.length - 1])) return { ok: false, motivo: "E-mail inválido." };
  return { ok: true, email };
}
