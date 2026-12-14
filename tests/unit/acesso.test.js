// Login autônomo: hierarquia, convites, prazos, senha, empresa nova do painel e limitador. Rodar: npm run test:unit
import { test } from "node:test";
import assert from "node:assert/strict";
import {
    criarLimitador, expiraEm, expirado, gerarTokenConvite, linkConvite, motivoErroAuth, nivelPapel, papeisConvidaveis,
    podeConvidar, podeDesvincular, podeGerirClientes, rotuloPapel, slugDaEmpresa, tokenConviteValido,
    validarEmpresaNova, validarSenha, vinculosDoTipo,
} from "../../compartilhado/acesso.js";

test("hierarquia: Dono > demais; token da conta acima de todos; não há Administrador", () => {
    assert.equal(nivelPapel("Dono"), 2);
    for (const p of ["Administrador", "Gestor", "Supervisor", "Atendente", "Papel da conta", null])
        assert.equal(nivelPapel(p), 1, String(p));
    assert.equal(nivelPapel(null, true), 3);
});

test("Dono convida qualquer papel abaixo; nunca outro Dono", () => {
    assert.equal(podeConvidar("Dono", "Atendente"), true);
    assert.equal(podeConvidar("Dono", "Gestor"), true);
    assert.equal(podeConvidar("Dono", "Supervisor"), true);
    assert.equal(podeConvidar("Dono", "Dono"), false);
});

test("Colaborador, Gestor e Supervisor não convidam ninguém", () => {
    for (const ator of ["Atendente", "Gestor", "Supervisor"])
        assert.equal(podeConvidar(ator, "Atendente"), false, ator);
});

test("token da conta convida qualquer papel, menos Dono", () => {
    assert.equal(podeConvidar(null, "Gestor", true), true);
    assert.equal(podeConvidar(null, "Dono", true), false);
});

test("papeisConvidaveis filtra a lista pelo papel de quem convida", () => {
    const papeis = ["Dono", "Gestor", "Supervisor", "Atendente"].map((nome) => ({ nome }));
    assert.deepEqual(papeisConvidaveis("Dono", papeis).map((p) => p.nome), ["Gestor", "Supervisor", "Atendente"]);
    assert.deepEqual(papeisConvidaveis("Gestor", papeis), []);
    assert.deepEqual(papeisConvidaveis("Atendente", papeis), []);
});

test("desvincular: só o Dono, para baixo; Dono protegido; ninguém desvincula a si mesmo", () => {
    assert.equal(podeDesvincular("Dono", "Atendente"), true);
    assert.equal(podeDesvincular("Dono", "Gestor"), true);
    assert.equal(podeDesvincular("Dono", "Dono"), false);
    assert.equal(podeDesvincular(null, "Dono", { sistema: true }), false);
    assert.equal(podeDesvincular(null, "Gestor", { sistema: true }), true);
    assert.equal(podeDesvincular("Dono", "Atendente", { mesmoUsuario: true }), false);
    assert.equal(podeDesvincular("Gestor", "Atendente"), false);
});

test("convidar clientes: só Dono e token da conta", () => {
    assert.equal(podeGerirClientes("Dono"), true);
    assert.equal(podeGerirClientes("Gestor"), false);
    assert.equal(podeGerirClientes("Administrador"), false);
    assert.equal(podeGerirClientes(null, true), true);
});

test("rótulo: Dono aparece como Operador e Atendente como Colaborador", () => {
    assert.equal(rotuloPapel("Atendente"), "Colaborador");
    assert.equal(rotuloPapel("Dono"), "Operador");
    assert.equal(rotuloPapel(null), "Sem papel");
});

test("vinculosDoTipo separa equipe de cliente", () => {
    const v = [{ perfil: "cliente" }, { perfil: "gestor" }, { perfil: "atendente" }];
    assert.equal(vinculosDoTipo(v, "cliente").length, 1);
    assert.equal(vinculosDoTipo(v, "empresa").length, 2);
});

test("token do convite: 43 caracteres base64url, igual ao Buffer do Node", () => {
    const bytes = new Uint8Array(32).map((_, i) => (i * 37 + 11) & 255);
    const t = gerarTokenConvite(bytes);
    assert.equal(t, Buffer.from(bytes).toString("base64url"));
    assert.equal(tokenConviteValido(t), true);
    assert.equal(tokenConviteValido("curto"), false);
    assert.equal(tokenConviteValido(`${t.slice(0, 42)}+`), false);
    assert.throws(() => gerarTokenConvite(new Uint8Array(16)));
    assert.equal(linkConvite("http://localhost:5173", t), `http://localhost:5173/?convite=${t}`);
});

test("prazos: convite de 7 dias", () => {
    const agora = new Date("2026-12-12T12:00:00Z");
    assert.equal(expiraEm(agora, 7).toISOString(), "2026-12-19T12:00:00.000Z");
    assert.equal(expirado("2026-12-12T11:59:59Z", agora), true);
    assert.equal(expirado("2026-12-12T12:00:00Z", agora), true);
    assert.equal(expirado("2026-12-12T12:00:01Z", agora), false);
});

test("senha: 8 a 72, com letras, números e um caractere especial", () => {
    assert.equal(validarSenha("abc1234!").ok, true);
    assert.equal(validarSenha("Senha forte 2026#").ok, true);
    assert.equal(validarSenha("abc12345").ok, false);
    assert.equal(validarSenha("Senha forte 2026").ok, false);
    assert.equal(validarSenha("abcdefg!").ok, false);
    assert.equal(validarSenha("1234567!").ok, false);
    assert.equal(validarSenha("abc123").ok, false);
    assert.equal(validarSenha("abcdefgh").ok, false);
    assert.equal(validarSenha("12345678").ok, false);
    assert.equal(validarSenha("a1".repeat(37)).ok, false);
    assert.equal(validarSenha(undefined).ok, false);
});

test("empresa nova do painel: CNPJ e Dono obrigatórios; nome opcional (vem da Receita)", () => {
    const ok = validarEmpresaNova({ cnpj: "11.222.333/0001-81", nome: "  Padaria   X ", dono_nome: "Ana Souza", dono_email: " Ana@Exemplo.com " });
    assert.deepEqual(ok, { ok: true, dados: { cnpj: "11222333000181", nome: "Padaria X", dono_nome: "Ana Souza", dono_email: "ana@exemplo.com" } });
    const semNome = validarEmpresaNova({ cnpj: "12ABC34501DE35", dono_nome: "Ana", dono_email: "ana@exemplo.com" });
    assert.equal(semNome.ok, true);
    assert.equal("nome" in semNome.dados, false);
    const ruim = validarEmpresaNova({ cnpj: "11.222.333/0001-82", nome: "X", dono_nome: "", dono_email: "x" });
    assert.equal(ruim.ok, false);
    assert.deepEqual(ruim.erros.map((e) => e.campo), ["cnpj", "nome", "dono_nome", "dono_email"]);
    assert.deepEqual(validarEmpresaNova({}).erros.map((e) => e.campo), ["cnpj", "dono_nome", "dono_email"]);
});

test("slug da empresa: sem acento, minúsculo, com sufixo", () => {
    assert.equal(slugDaEmpresa("Padaria São João & Filhos", "a1b2"), "padaria-sao-joao-filhos-a1b2");
    assert.equal(slugDaEmpresa("!!!", "x9"), "empresa-x9");
    assert.match(slugDaEmpresa("x".repeat(80), "abc"), /^x{40}-abc$/);
    assert.match(slugDaEmpresa("Ação", "f00d"), /^[a-z0-9]+(-[a-z0-9]+)*$/);
});

test("limitador: permite até o limite na janela e libera depois", () => {
    const l = criarLimitador({ limite: 3, janelaMs: 60_000 });
    for (let i = 0; i < 3; i++)
        assert.equal(l.consumir("ip1", 1000).ok, true);
    const r = l.consumir("ip1", 1000);
    assert.equal(r.ok, false);
    assert.equal(r.esperaSeg, 60);
    assert.equal(l.consumir("ip2", 1000).ok, true, "outro IP tem contagem própria");
    assert.equal(l.consumir("ip1", 61_001).ok, true, "nova janela");
});

test("limitador não cresce sem limite de chaves", () => {
    const l = criarLimitador({ limite: 1, janelaMs: 60_000, maxChaves: 10 });
    for (let i = 0; i < 100; i++)
        l.consumir(`ip${i}`, 0);
    assert.equal(l.consumir("ip99", 0).ok, false, "a chave mais recente continua contada");
});

test("motivoErroAuth reconhece os formatos do Supabase Auth", () => {
    assert.equal(motivoErroAuth(400, { error_code: "invalid_credentials", msg: "Invalid login credentials" }), "credenciais_invalidas");
    assert.equal(motivoErroAuth(400, { error: "invalid_grant", error_description: "Invalid login credentials" }), "credenciais_invalidas");
    assert.equal(motivoErroAuth(400, { error_code: "email_not_confirmed" }), "email_nao_confirmado");
    assert.equal(motivoErroAuth(400, { error_description: "Email not confirmed" }), "email_nao_confirmado");
    assert.equal(motivoErroAuth(422, { code: "weak_password", msg: "Password should be at least 6 characters" }), "senha_fraca");
    assert.equal(motivoErroAuth(422, { error_code: "email_exists" }), "identidade_existente");
    assert.equal(motivoErroAuth(422, { msg: "A user with this email address has already been registered" }), "identidade_existente");
    assert.equal(motivoErroAuth(429, { error_code: "over_email_send_rate_limit" }), "limite");
    assert.equal(motivoErroAuth(401, { msg: "invalid JWT" }), "token_invalido");
    assert.equal(motivoErroAuth(500, null), "outro");
});

test("perfilDoPapel: administração vira gestor; o resto, atendente", async () => {
    const { perfilDoPapel } = await import("../../compartilhado/acesso.js");
    assert.equal(perfilDoPapel(["chamados.atender", "admin.equipe"]), "gestor");
    assert.equal(perfilDoPapel(["chamados.atender", "chat.atender"]), "atendente");
    assert.equal(perfilDoPapel(undefined), "atendente");
});
