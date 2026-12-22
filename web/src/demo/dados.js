
export const VERSAO = 12; // 5: CNPJ nas empresas clientes e na conta (docs/designs/cadastro-cnpj.md); 6: convites de clientes e sem Administrador (decisão 0018); 7: Meus documentos (docs/designs/meus-documentos.md); 8: cargos e Contatos (decisão 0021); 9: assuntos de contato com ordem e briefing; 10: só Operador e Colaborador (decisão 0022); 11: aba Clientes, com a carteira por empresa (decisão 0026); 12: chamados por e-mail, prioridade Crítica e cliente top (decisão 0028)
export const CAL = "cal-1";
export const FILA = { N1: "fila-basico", N2: "fila-intermediario", N3: "fila-avancado" };
export const U = { carla: "u-carla", bruno: "u-bruno", andre: "u-andre", gabriela: "u-gabriela" };
const EMP = { demo: "emp-demo", exemplo: "emp-exemplo" };

export function estadoInicial() {
    const agora = Date.now();
    const iso = (minutosAtras) => new Date(agora - minutosAtras * 60_000).toISOString();
    const artigo = (titulo) => ({ titulo, url: "https://exemplo.com/faq/" + titulo.toLowerCase().normalize("NFD").replace(/[^a-z0-9]+/g, "-") });

    const estado = {
        versao: VERSAO,
        conta: { id: "conta-demo", nome: "Grupo Silva (demonstração)", slug: "grupo-silva", marca_logo_url: null, marca_cor: null, fuso_padrao: "America/Sao_Paulo" },
        config: {
            dias_encerramento_auto: 5, dias_reabertura: 7, tamanho_max_anexo_mb: 20, limite_requisicoes_min: 600,
            mensagem_deflexao: "Você já olhou o nosso tutorial? Você já olhou o nosso FAQ? De toda forma, o nosso time está aqui para te atender.",
            url_chamado_modelo: null, bloquear_cnpj_irregular: false, atualizado_em: iso(0),
        },
        empresas: [
            { id: EMP.demo, id_externo: "demo", nome: "Empresa Demonstração", ativa: true, helum_top: true },
            { id: EMP.exemplo, id_externo: "exemplo", nome: "Loja Exemplo", ativa: true },
        ],
        usuarios: [
            { id: U.carla, id_externo: "carla", nome: "Carla Cliente", email: "carla@exemplo.com", perfil: "cliente", ativo: true, empresa_cliente_id: EMP.demo },
            { id: U.bruno, id_externo: "bruno", nome: "Bruno Cliente", email: "bruno@exemplo.com", perfil: "cliente", ativo: true, empresa_cliente_id: EMP.exemplo },
            { id: U.andre, id_externo: "andre", nome: "André Atendente", email: "andre@exemplo.com", perfil: "atendente", ativo: true, empresa_cliente_id: null },
            { id: U.gabriela, id_externo: "gabriela", nome: "Gabriela Operadora", email: "gabriela@exemplo.com", perfil: "gestor", ativo: true, empresa_cliente_id: null },
        ],
        filas: [
            { id: FILA.N1, nome: "Básico", nivel: "N1", ativa: true },
            { id: FILA.N2, nome: "Intermediário", nivel: "N2", ativa: true },
            { id: FILA.N3, nome: "Avançado", nivel: "N3", ativa: true },
        ],
        // André atende Básico e Intermediário; Avançado fica só com a Operadora.
        membros: [
            { fila_id: FILA.N1, usuario_id: U.andre, ativo: true },
            { fila_id: FILA.N2, usuario_id: U.andre, ativo: true },
        ],
        categorias: [
            { id: "cat-1", nome: "Acesso ao Silva Connect", descricao: "Convite, senha, permissão", nivel_padrao: "N1", fila_padrao_id: FILA.N1, campos_extras_schema: [{ chave: "email_usado", rotulo: "E-mail usado", tipo: "texto" }], artigos_sugeridos: [artigo("Como acessar o Silva Connect"), artigo("Recuperar senha")], ordem: 1, ativa: true },
            { id: "cat-2", nome: "Dúvida de uso da plataforma", descricao: "Prospecções, agenda, relatórios", nivel_padrao: "N1", fila_padrao_id: FILA.N1, campos_extras_schema: [], artigos_sugeridos: [artigo("Primeiros passos na plataforma")], ordem: 2, ativa: true },
            { id: "cat-3", nome: "Relatórios e acompanhamento", descricao: "Relatório semanal, atividades", nivel_padrao: "N1", fila_padrao_id: FILA.N1, campos_extras_schema: [{ chave: "periodo", rotulo: "Período", tipo: "texto" }], artigos_sugeridos: [artigo("Como ler o relatório semanal")], ordem: 3, ativa: true },
            { id: "cat-4", nome: "WhatsApp comercial", descricao: "Desconectou, QR Code, número bloqueado", nivel_padrao: "N2", fila_padrao_id: FILA.N2, campos_extras_schema: [{ chave: "numero_whatsapp", rotulo: "Número (mascarado)", tipo: "texto" }], artigos_sugeridos: [artigo("Reconectar o WhatsApp comercial"), artigo("O que fazer se o número for bloqueado")], ordem: 4, ativa: true },
            { id: "cat-5", nome: "Integração de agenda/CRM", descricao: "Google Agenda, CRM do cliente", nivel_padrao: "N2", fila_padrao_id: FILA.N2, campos_extras_schema: [{ chave: "sistema", rotulo: "Sistema", tipo: "texto" }], artigos_sugeridos: [artigo("Integrar o Google Agenda")], ordem: 5, ativa: true },
            { id: "cat-6", nome: "IA de SDR", descricao: "IA não responde, chave de API", nivel_padrao: "N2", fila_padrao_id: FILA.N2, campos_extras_schema: [{ chave: "numero_conectado", rotulo: "Número conectado", tipo: "texto" }], artigos_sugeridos: [artigo("Como configurar a IA de SDR")], ordem: 6, ativa: true },
            { id: "cat-7", nome: "Erro ou instabilidade da plataforma", descricao: "Tela não carrega, erro ao salvar", nivel_padrao: "N3", fila_padrao_id: FILA.N3, campos_extras_schema: [{ chave: "tela", rotulo: "Tela", tipo: "texto", obrigatorio: true }, { chave: "horario", rotulo: "Horário", tipo: "texto" }], artigos_sugeridos: [], ordem: 7, ativa: true },
            { id: "cat-8", nome: "Outros", descricao: null, nivel_padrao: "N1", fila_padrao_id: FILA.N1, campos_extras_schema: [], artigos_sugeridos: [], ordem: 8, ativa: true },
            // A prioridade vem da categoria: Urgente, ou Crítica quando a empresa é cliente top (decisão 0028).
            { id: "cat-9", nome: "Cancelamento", descricao: "Encerrar o contrato ou o serviço", nivel_padrao: "N1", fila_padrao_id: FILA.N1, campos_extras_schema: [], artigos_sugeridos: [], ordem: 9, ativa: true, prioridade_padrao: "urgente", prioridade_cliente_top: "critica" },
        ],
        politicas: [
            { id: "pol-1", nivel: "N1", prioridade: null, prazo_resolucao_min: 1440, prazo_primeira_resposta_min: null, alerta_percentual: 80, calendario_id: CAL, ativa: true },
            { id: "pol-2", nivel: "N2", prioridade: null, prazo_resolucao_min: 2880, prazo_primeira_resposta_min: null, alerta_percentual: 80, calendario_id: CAL, ativa: true },
            { id: "pol-3", nivel: "N3", prioridade: null, prazo_resolucao_min: 4320, prazo_primeira_resposta_min: null, alerta_percentual: 80, calendario_id: CAL, ativa: true },
        ],
        calendarios: [{ id: CAL, nome: "Horário comercial", fuso: "America/Sao_Paulo", padrao: true }],
        turnos: [1, 2, 3, 4, 5].map((d) => ({ id: `turno-${d}`, calendario_id: CAL, dia_semana: d, inicio: "09:00", fim: "18:00" })),
        feriados: [
            ["2026-01-01", "Confraternização Universal"], ["2026-04-21", "Tiradentes"], ["2026-05-01", "Dia do Trabalho"],
            ["2026-09-07", "Independência do Brasil"], ["2026-10-12", "Nossa Senhora Aparecida"], ["2026-11-02", "Finados"],
            ["2026-11-15", "Proclamação da República"], ["2026-11-20", "Dia da Consciência Negra"], ["2026-12-25", "Natal"],
        ].map(([data, descricao], i) => ({ id: `fer-${i}`, calendario_id: CAL, data, descricao, recorrente_anual: true })),
        respostas: [
            { id: "resp-1", titulo: "Pedir print", corpo: "Olá, {{cliente_nome}}! Pode me enviar um print da tela para eu entender melhor o chamado #{{numero}}?", categoria_id: null, ativa: true },
            { id: "resp-2", titulo: "Reconectar WhatsApp", corpo: "Olá, {{cliente_nome}}! Para reconectar, abra Configurações > WhatsApp e leia o QR Code novamente.", categoria_id: "cat-4", ativa: true },
        ],
        tickets: [], mensagens: [], anexos: [], eventos: [], notificacoes: [], ultimoNumero: 0,
    };

    // Alguns chamados de exemplo, em vários status (o SLA é calculado pela API de demonstração).
    // `minutos` = há quanto tempo foi aberto.
    estado.__exemplos = [
        { cat: "cat-4", emp: EMP.demo, por: U.carla, assunto: "WhatsApp comercial desconectou", descricao: "Desde hoje cedo o número aparece como desconectado.", minutos: 50, status: "novo" },
        { cat: "cat-3", emp: EMP.demo, por: U.carla, assunto: "Relatório semanal não aparece", descricao: "O relatório desta semana está em branco.", minutos: 60 * 26, status: "em_atendimento", resp: U.andre, nota: "Verificar se a sincronização das atividades rodou." },
        { cat: "cat-5", emp: EMP.exemplo, por: U.bruno, assunto: "Google Agenda não sincroniza", descricao: "Os agendamentos não aparecem no Google Agenda.", minutos: 60 * 30, status: "aguardando_cliente", resp: U.andre, pergunta: "Olá, Bruno! Qual e-mail do Google você conectou?" },
        { cat: "cat-1", emp: EMP.demo, por: U.carla, assunto: "Convite não chegou para a nova vendedora", descricao: "Enviei o convite ontem e ela não recebeu.", minutos: 60 * 48, status: "resolvido", resp: U.andre, solucao: "Reenviamos o convite; ele estava na caixa de spam." },
        { cat: "cat-7", emp: EMP.exemplo, por: U.bruno, assunto: "Erro ao salvar prospecção", descricao: "Aparece 'erro inesperado' ao salvar.", minutos: 60 * 70, status: "novo", extras: { tela: "Prospecções", horario: "10h" } },
        // Abertos por e-mail (decisão 0028). `conversa`: [minutos depois da abertura, autor, texto, situação do envio].
        { cat: "cat-9", emp: EMP.exemplo, por: U.bruno, origem: "email", assunto: "Pedido de cancelamento", descricao: "Encerramos as atividades da filial e não vamos mais usar o serviço.", minutos: 60 * 5, status: "novo" },
        { cat: "cat-9", emp: EMP.demo, por: U.carla, origem: "email", assunto: "Cancelamento do contrato", descricao: "Bom dia. Quero cancelar o contrato a partir de janeiro. A carta assinada vai em seguida.", minutos: 60 * 3, status: "em_atendimento", resp: U.andre,
            nota: "Contrato renovado em março. Confirmar com o financeiro a última fatura.",
            conversa: [
                [28, U.andre, "Bom dia, Carla. Sou o André e vou cuidar do seu pedido. Pode me mandar a carta de cancelamento assinada?", "enviado"],
                [55, U.carla, "Segue a carta de cancelamento assinada pelo sócio."],
                [70, U.andre, "Recebi a carta. O cancelamento fica valendo a partir de 1º de janeiro, sem multa. Você confirma que podemos seguir?", "falhou"],
            ] },
    ];
    return estado;
}

