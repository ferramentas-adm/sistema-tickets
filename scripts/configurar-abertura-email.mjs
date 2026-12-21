// Liga a abertura de chamado por e-mail numa conta (decisão 0028): cria a categoria (o assunto do chamado), se ainda
// não existir, com a prioridade padrão e a de cliente top, cadastra o endereço que abre chamados nela e, se pedido,
// liga a consulta de cliente top no Helum para a conta.
//
// Sem --aplicar, só mostra o que faria. Nada é apagado: --desativar desliga o endereço.
//
// Uso (banco do SUPABASE_DB_URL do servidor/.env, ou outro em DB_URL):
//   node --env-file=servidor/.env scripts/configurar-abertura-email.mjs --conta grupo-silva \
//     --endereco cancelamento@<id>.resend.app --categoria Cancelamento [--helum sim|nao] [--aplicar]
//   node --env-file=servidor/.env scripts/configurar-abertura-email.mjs --conta grupo-silva --endereco <e-mail> --desativar --aplicar
// Padrões da categoria nova: prioridade Urgente, Crítica para cliente top, nível Básico (N1).
import postgres from "postgres";

const PRIORIDADES = ["baixa", "normal", "alta", "urgente", "critica"];

function argumentos(lista) {
    const a = {};
    for (let i = 0; i < lista.length; i++) {
        const nome = lista[i].replace(/^--/, "");
        if (["aplicar", "desativar"].includes(nome))
            a[nome] = true;
        else
            a[nome] = lista[++i];
    }
    return a;
}

const a = argumentos(process.argv.slice(2));
const url = process.env.DB_URL || process.env.SUPABASE_DB_URL;
const endereco = String(a.endereco ?? "").trim().toLowerCase();
const categoria = String(a.categoria ?? "Cancelamento").trim();
const padrao = a.prioridade ?? "urgente";
const top = a["prioridade-top"] ?? "critica";
const helum = a.helum === undefined ? undefined : a.helum === "sim";
if (!url || !a.conta || !/^[^@\s]+@[^@\s]+$/.test(endereco) || !PRIORIDADES.includes(padrao) || !PRIORIDADES.includes(top)
    || (a.helum !== undefined && !["sim", "nao"].includes(a.helum))) {
    console.error("Uso: --conta <slug> --endereco <e-mail> [--categoria Cancelamento] [--prioridade urgente] [--prioridade-top critica] [--helum sim|nao] [--desativar] [--aplicar]");
    console.error("O banco vem de DB_URL ou SUPABASE_DB_URL.");
    process.exit(1);
}

const sql = postgres(url, { prepare: false, max: 1, onnotice: () => {} });
const passos = [];
try {
    await sql.begin(async (tx) => {
        const [conta] = await tx`select id, nome from tickets.contas where slug = ${a.conta}`;
        if (!conta)
            throw new Error(`Conta ${a.conta} não encontrada.`);
        const [atual] = await tx`select e.*, c.nome as categoria_nome from tickets.enderecos_abertura e
      join tickets.categorias c on c.id = e.categoria_id where e.endereco = ${endereco}`;
        if (atual && atual.conta_id !== conta.id)
            throw new Error(`O endereço ${endereco} já abre chamados em outra conta.`);

        if (a.desativar) {
            if (!atual)
                throw new Error(`O endereço ${endereco} não está cadastrado.`);
            await tx`update tickets.enderecos_abertura set ativo = false where id = ${atual.id}`;
            passos.push(`Desliga o endereço ${endereco}.`);
        }
        else {
            let [cat] = await tx`select id, nome, ativa, prioridade_padrao, prioridade_cliente_top from tickets.categorias where conta_id = ${conta.id} and lower(nome) = lower(${categoria})`;
            // Categoria desativada não abre chamado (tickets.endereco_de_abertura): o endereço ficaria mudo.
            if (cat && !cat.ativa) {
                await tx`update tickets.categorias set ativa = true where id = ${cat.id}`;
                passos.push(`Reativa a categoria ${cat.nome}, que estava desativada.`);
            }
            if (!cat) {
                const [fila] = await tx`select id from tickets.filas where conta_id = ${conta.id} and nivel = 'N1' and ativa order by criado_em, nome limit 1`;
                if (!fila)
                    throw new Error("A conta não tem fila ativa do nível Básico (N1).");
                [cat] = await tx`insert into tickets.categorias (conta_id, nome, nivel_padrao, fila_padrao_id, prioridade_padrao, prioridade_cliente_top, ordem)
          values (${conta.id}, ${categoria}, 'N1', ${fila.id}, ${padrao}, ${top},
                  (select coalesce(max(ordem), 0) + 1 from tickets.categorias where conta_id = ${conta.id}))
          returning id, nome`;
                passos.push(`Cria a categoria ${categoria} (prioridade ${padrao}; cliente top: ${top}; nível Básico).`);
            }
            else if (cat.prioridade_padrao === null && cat.prioridade_cliente_top === null) {
                await tx`update tickets.categorias set prioridade_padrao = ${padrao}, prioridade_cliente_top = ${top} where id = ${cat.id}`;
                passos.push(`Dá à categoria ${cat.nome} a prioridade ${padrao} (cliente top: ${top}).`);
            }
            else {
                passos.push(`Mantém a categoria ${cat.nome} como está (prioridade ${cat.prioridade_padrao ?? "normal"}; cliente top: ${cat.prioridade_cliente_top ?? "a mesma"}).`);
            }
            await tx`insert into tickets.enderecos_abertura (conta_id, endereco, categoria_id) values (${conta.id}, ${endereco}, ${cat.id})
        on conflict (endereco) do update set categoria_id = excluded.categoria_id, ativo = true`;
            passos.push(`${atual ? "Atualiza" : "Cadastra"} o endereço ${endereco}, que abre chamados em ${cat.nome}.`);
        }
        if (helum !== undefined) {
            await tx`insert into tickets.configuracoes_conta (conta_id, helum_ativo) values (${conta.id}, ${helum})
        on conflict (conta_id) do update set helum_ativo = excluded.helum_ativo`;
            passos.push(helum ? "Liga a consulta de cliente top no Helum para a conta." : "Desliga a consulta ao Helum para a conta.");
        }
        console.log(`Conta: ${conta.nome}`);
        for (const p of passos)
            console.log(`- ${p}`);
        if (!a.aplicar)
            throw Object.assign(new Error("simulacao"), { simulacao: true });
    });
    console.log("Aplicado.");
}
catch (e) {
    if (e.simulacao)
        console.log("Nada foi gravado: rode de novo com --aplicar.");
    else {
        console.error(e.message);
        process.exitCode = 1;
    }
}
finally {
    await sql.end();
}
