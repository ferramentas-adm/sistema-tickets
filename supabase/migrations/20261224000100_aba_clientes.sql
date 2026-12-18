-- Aba Clientes (pedido do usuário em 18/12/2026).
-- 1. "Informações do time" em empresas_clientes: contrato, como falar com o cliente e anotações. O cliente nunca vê.
-- 2. Histórico da empresa (troca de PM e itens do checklist): a API só insere e lê.
-- 3. Checklist de entrada: só os itens que a pessoa marca; os outros a API calcula na hora.
-- 4. Aviso no sino com texto pronto (a mensagem de boas-vindas).
-- Uma PM por empresa: a regra fica na API (servidor/rotas/cargos.js); a PM continua vindo da carteira e do cargo.

-- ---------------------------------------------------------------- informações do time

alter table tickets.empresas_clientes
  add column produto                text check (produto in ('terceirizacao_comercial', 'terceirizacao_marketing')),
  add column funcao_contratada      text check (funcao_contratada in ('sdr', 'closer', 'vendedor')),
  add column contrato_inicio_em     date,
  add column contrato_renovacao_em  date,
  add column whatsapp_comercial     text check (char_length(whatsapp_comercial) <= 40),
  add column link_grupo_projeto     text check (char_length(link_grupo_projeto) <= 500),
  add column canal_preferido        text check (canal_preferido in ('whatsapp', 'email', 'ligacao', 'reuniao')),
  add column horario_preferido      text check (char_length(horario_preferido) <= 120),
  add column cadencia_contato_dias  integer not null default 7 check (cadencia_contato_dias between 1 and 90),
  add column proxima_reuniao_em     timestamptz,
  add column anotacoes_internas     text check (char_length(anotacoes_internas) <= 5000),
  add column boas_vindas_enviadas_em timestamptz,
  add constraint empresas_clientes_contrato_datas check (contrato_renovacao_em >= contrato_inicio_em);
comment on column tickets.empresas_clientes.anotacoes_internas is 'Anotações do time sobre o cliente. Nunca vão para o perfil cliente.';
comment on column tickets.empresas_clientes.cadencia_contato_dias is 'De quantos em quantos dias o time fala com o cliente. Base da situação Em dia, Atenção ou Em risco.';
comment on column tickets.empresas_clientes.boas_vindas_enviadas_em is 'Quando o cliente recebeu a mensagem "Sua PM é ...". Vai uma vez só.';

-- ---------------------------------------------------------------- histórico

create table tickets.empresas_eventos (
  id                  uuid primary key default gen_random_uuid(),
  conta_id            uuid not null references tickets.contas (id),
  empresa_cliente_id  uuid not null,
  tipo                text not null check (tipo in ('pm', 'checklist')),
  -- Nulo = token da conta.
  autor_id            uuid,
  -- Troca de PM: de quem para quem (nulo = sem PM).
  de_id               uuid,
  para_id             uuid,
  -- Checklist: qual item, e se foi marcado ou desmarcado.
  item                text,
  feito               boolean,
  criado_em           timestamptz not null default clock_timestamp(),
  foreign key (conta_id, empresa_cliente_id) references tickets.empresas_clientes (conta_id, id),
  foreign key (conta_id, autor_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, de_id) references tickets.usuarios (conta_id, id),
  foreign key (conta_id, para_id) references tickets.usuarios (conta_id, id),
  check ((tipo = 'pm') = (de_id is not null or para_id is not null)),
  check ((tipo = 'checklist') = (item is not null and feito is not null))
);
comment on table tickets.empresas_eventos is 'Histórico da empresa cliente: troca de PM e checklist de entrada. Só inserção e leitura.';
create index empresas_eventos_empresa_idx on tickets.empresas_eventos (conta_id, empresa_cliente_id, criado_em desc);

-- ---------------------------------------------------------------- checklist de entrada

create table tickets.empresas_checklist (
  conta_id            uuid not null references tickets.contas (id),
  empresa_cliente_id  uuid not null,
  item                text not null check (item in ('reuniao_boas_vindas', 'whatsapp_conectado', 'primeiro_relatorio')),
  feito_por_id        uuid,
  feito_em            timestamptz not null default now(),
  primary key (empresa_cliente_id, item),
  foreign key (conta_id, empresa_cliente_id) references tickets.empresas_clientes (conta_id, id),
  foreign key (conta_id, feito_por_id) references tickets.usuarios (conta_id, id)
);
comment on table tickets.empresas_checklist is 'Itens do checklist de entrada marcados pela PM ou pelo Operador. Desmarcar apaga a linha; o histórico guarda os dois.';

-- ---------------------------------------------------------------- aviso com texto

alter table tickets.notificacoes add column texto text check (char_length(texto) <= 500);
comment on column tickets.notificacoes.texto is 'Texto pronto do aviso, quando ele não cabe num tipo fixo (ex.: boas_vindas_pm).';

-- ---------------------------------------------------------------- RLS e permissões

do $$
declare
  t text;
begin
  foreach t in array array['empresas_eventos', 'empresas_checklist'] loop
    execute format('alter table tickets.%I enable row level security', t);
    execute format(
      'create policy isolamento_conta on tickets.%I for all to tickets_api
         using (conta_id = tickets.conta_atual())
         with check (conta_id = tickets.conta_atual())', t);
  end loop;
end
$$;
revoke all on tickets.empresas_eventos, tickets.empresas_checklist from tickets_api;
grant select, insert on tickets.empresas_eventos to tickets_api;
grant select, insert, delete on tickets.empresas_checklist to tickets_api;
