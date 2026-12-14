# 0017 – Cache global de CNPJ sem conta_id

- Data: 2026-12-13
- Status: Aceita

> Divergência do planejado: a decisão 0018 (13/12/2026) fechou `POST /cnpj/consultar`. Ele exige sessão da plataforma ou de equipe com `clientes.editar`, com limite de 30 consultas em 15 minutos por gestor ou por conta. O risco de "proxy gratuito" abaixo deixou de existir para anônimos.

## Contexto

O cadastro com CNPJ (etapa 1) consulta a Receita Federal pela BrasilAPI. Os mesmos CNPJs aparecem em muitas contas: a mesma empresa cliente pode ser atendida por mais de uma empresa assinante. Sem cache, cada cadastro e cada tela de ficha chamaria a BrasilAPI de novo. O serviço é gratuito, público e sem contrato, então repetir consultas gasta o limite dele e deixa o sistema lento.

O princípio 3 do sistema diz que toda tabela tem `conta_id` e toda consulta é filtrada por ele. Um cache por conta guardaria a mesma resposta pública várias vezes e não evitaria a maior parte das consultas.

O usuário aprovou a exceção em 13/12/2026.

## Decisão

Criar a tabela global `tickets.cnpj_consultas` (`cnpj`, `dados`, `fonte`, `consultado_em`), **sem `conta_id`**. É a única exceção ao princípio 3.

Regras que fazem a exceção ser segura:

- O dado é público: vem da Receita Federal e é igual para qualquer conta.
- A tabela tem RLS ligada, sem política e sem grant. Nenhum papel, nem `tickets_api`, lê ou grava direto.
- O acesso é só por funções `security definer`: `cnpj_cache_ler` e `cnpj_cache_gravar` (liberadas para `tickets_api`) e `cnpj_cache_limpar` (só o `pg_cron`).
- O cache vale 30 dias. Quem confere a idade na leitura é o servidor (`servidor/cnpj.js`): dado com 30 dias ou mais é consultado de novo. O job `tickets-limpar-cache-cnpj` roda todo dia às `17 4 * * *` e apaga a consulta com mais de 30 dias cujo CNPJ não está em nenhuma conta nem empresa cliente. É a proteção de LGPD das consultas feitas pela rota pública. Consulta de CNPJ que já virou cadastro continua no cache.
- Nada que identifique a conta que consultou é gravado na tabela.

Regra de LGPD para o que é gravado, no cache e nas fichas:

- Os sócios nunca são gravados.
- Em MEI e empresário individual, o CPF vem mascarado. Não se grava telefone, e-mail nem endereço além de município, UF e CEP.
- Os campos que entram são uma lista fixa (`camposDaReceita`, em `compartilhado/cnpj.js`). O que a BrasilAPI mandar fora dela é descartado.

As tabelas `contas` e `empresas_clientes` continuam com `conta_id` e RLS. O CNPJ delas é único por conta (`empresas_clientes_cnpj_unico`), não entre contas.

## Consequências

- Menos chamadas à BrasilAPI. A segunda conta que usa o mesmo CNPJ não consulta de novo, até o cache vencer.
- O princípio 3 passa a ter uma exceção documentada. Qualquer outra tabela sem `conta_id` precisa de uma nova decisão.
- `cnpj_pendentes` e `cnpj_aplicar` (rotina de preenchimento) também leem e gravam em todas as contas, porque rodam sem conta. Só o `tickets_api` executa, e só a rota interna `POST /interno/cnpj/revalidar`, protegida por `TICKETS_CRON_SEGREDO`, as chama.
- Risco aceito: a rota pública `POST /cnpj/consultar` funciona como um proxy gratuito da BrasilAPI. A defesa é o limite de 20 consultas em 15 minutos por IP, contado na memória do processo (não vale entre instâncias nem sobrevive a reinício). A resposta só traz o resumo, sem endereço completo.
- `consultar()` só usa o dado do cache se a `fonte` gravada for igual ao provedor atual. Dado do provedor falso (`CNPJ_PROVEDOR=falso`) não sai como se fosse da BrasilAPI. Ele ainda ocupa o cache global por 30 dias; evite usar `falso` em banco de homologação ou produção.
- O cache fica no banco compartilhado; o nome da empresa (razão social) de um CNPJ pode ser visto por qualquer conta que digite esse CNPJ no cadastro. É dado público da Receita.
