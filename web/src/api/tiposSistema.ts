// Tipos dos módulos do sistema completo (protótipo): chat ao vivo, chatbot, satisfação,
// indicadores, relatórios, administração e conta. Na demonstração vêm da API em memória;
// o back-end real destes módulos ainda vai ser construído com o mesmo contrato.

export type StatusAtendente = "online" | "pausa" | "offline";

export type Chat = {
  id: string;
  numero: number;
  cliente: { id: string; nome: string; empresa: string | null };
  fila_id: string | null;
  fila_nome: string | null;
  atendente_id: string | null;
  atendente_nome: string | null;
  status: "bot" | "espera" | "em_atendimento" | "encerrado" | "abandonado";
  entrou_fila_em: string | null;
  atendido_em: string | null;
  encerrado_em: string | null;
  criado_em: string;
  posicao_fila: number | null;
  espera_estimada_min: number | null;
  nota: number | null;
  comentario_nota: string | null;
  ticket_id: string | null;
  nao_lidas: number;
};

export type MensagemChat = {
  id: string;
  chat_id: string;
  autor: "cliente" | "atendente" | "bot" | "sistema";
  autor_nome: string | null;
  texto: string;
  opcoes?: { id: string; rotulo: string }[];
  criado_em: string;
};

export type BlocoChatbot =
  | { id: string; tipo: "mensagem"; texto: string; proximo: string | null }
  | { id: string; tipo: "menu"; texto: string; opcoes: { rotulo: string; proximo: string | null }[] }
  | { id: string; tipo: "pergunta"; texto: string; variavel: string; proximo: string | null }
  | { id: string; tipo: "artigo"; texto: string; artigo_id: string | null; proximo: string | null }
  | { id: string; tipo: "transferir"; texto: string; fila_id: string | null }
  | { id: string; tipo: "abrir_chamado"; texto: string; categoria_id: string | null }
  | { id: string; tipo: "encerrar"; texto: string };

export type Chatbot = {
  id: string;
  nome: string;
  ativo: boolean;
  canal: "chat";
  inicio: string;
  blocos: BlocoChatbot[];
  atualizado_em: string;
};

export type Avaliacao = {
  id: string;
  origem: "chamado" | "chat";
  referencia: string;
  numero: number;
  cliente_nome: string;
  empresa: string | null;
  atendente_id: string | null;
  atendente_nome: string | null;
  fila_nome: string | null;
  nota: number;
  nps: number | null;
  comentario: string | null;
  criado_em: string;
};

export type Artigo = { id: string; titulo: string; resumo: string; url: string; categoria_id: string | null; publicado: boolean; visualizacoes: number; util: number };

export type Kpi = {
  chave: string;
  rotulo: string;
  valor: number | null;
  formato: "numero" | "percentual" | "minutos" | "horas" | "nota";
  anterior: number | null;
  /** true quando subir é bom (ex.: CSAT); false quando descer é bom (ex.: TMR). */
  maior_melhor: boolean;
  definicao: string;
};

export type Serie = { nome: string; valores: (number | null)[] };

export type Grafico =
  | { tipo: "linha" | "barra"; categorias: string[]; series: Serie[]; unidade?: string }
  | { tipo: "barra_horizontal"; categorias: string[]; series: Serie[]; unidade?: string }
  | { tipo: "mapa_calor"; linhas: string[]; colunas: string[]; valores: number[][]; unidade?: string };

export type ResultadoRelatorio = {
  id: string;
  titulo: string;
  descricao: string;
  colunas: { chave: string; rotulo: string; formato?: Kpi["formato"] | "texto" | "data" }[];
  linhas: Record<string, string | number | null>[];
  grafico: Grafico | null;
  totais?: Record<string, string | number | null>;
};

export type ItemCatalogo = { id: string; grupo: string; subgrupo: string; titulo: string; descricao: string; grafico: boolean };

export type Painel = {
  kpis: Kpi[];
  criados_resolvidos: Grafico;
  sla_por_nivel: Grafico;
  backlog_idade: Grafico;
  horario_pico: Grafico;
  satisfacao: Grafico;
  categorias: Grafico;
  equipe: { id: string; nome: string; status: StatusAtendente; abertos: number; resolvidos: number; tmr_horas: number | null; nota: number | null; chats_ativos: number }[];
};

export type Papel = {
  id: string;
  nome: string;
  descricao: string;
  sistema: boolean;
  permissoes: string[];
};

export type UsuarioEquipe = {
  id: string;
  nome: string;
  email: string;
  perfil: "atendente" | "gestor";
  papel_id: string;
  papel_nome: string;
  ativo: boolean;
  status: StatusAtendente;
  filas: string[];
  ultimo_acesso_em: string | null;
  chamados_abertos: number;
  chats_ativos: number;
  limite_chats: number;
};

export type LogAcesso = { id: string; usuario_nome: string; perfil: string; acao: string; ip: string; dispositivo: string; criado_em: string; sucesso: boolean };

export type Politicas = Record<string, boolean | number | string>;

export type ConfigChat = {
  ativo: boolean;
  cor: string;
  titulo: string;
  saudacao: string;
  posicao: "direita" | "esquerda";
  chatbot_id: string | null;
  mensagem_offline: string;
  horario_inicio: string;
  horario_fim: string;
  dias: number[];
  limite_chats_por_atendente: number;
  avaliacao_ao_final: boolean;
  motivos_pausa: string[];
};

export type DadosConta = {
  nome: string;
  responsavel: string;
  email: string;
  telefone: string;
  site: string;
  segmento: string;
  colaboradores: string;
  idioma: string;
  fuso: string;
  formato_data: string;
  marca_cor: string;
  marca_logo_url: string;
};

export type RelatorioPersonalizado = {
  id: string;
  nome: string;
  fonte: "chamados" | "chats" | "avaliacoes";
  agrupar_por: string;
  metrica: string;
  periodo_dias: number;
  visualizacao: "tabela" | "grafico";
  criado_em: string;
};

/** Permissões por módulo usadas no menu e nas telas (matriz de papéis). */
export const PERMISSOES: { chave: string; grupo: string; rotulo: string }[] = [
  { chave: "chamados.ver_todos", grupo: "Chamados", rotulo: "Ver chamados de todas as filas" },
  { chave: "chamados.atender", grupo: "Chamados", rotulo: "Responder e assumir chamados" },
  { chave: "chamados.encerrar", grupo: "Chamados", rotulo: "Encerrar chamados manualmente" },
  { chave: "chat.atender", grupo: "Chat ao vivo", rotulo: "Atender no chat" },
  { chave: "chat.supervisionar", grupo: "Chat ao vivo", rotulo: "Ver status da equipe e histórico de todos" },
  { chave: "clientes.ver", grupo: "Clientes", rotulo: "Ver clientes e empresas" },
  { chave: "clientes.editar", grupo: "Clientes", rotulo: "Cadastrar, editar e importar clientes" },
  { chave: "satisfacao.ver", grupo: "Satisfação", rotulo: "Ver avaliações" },
  { chave: "chatbot.editar", grupo: "Satisfação", rotulo: "Criar e publicar chatbots" },
  { chave: "relatorios.ver", grupo: "Relatórios", rotulo: "Ver indicadores e relatórios" },
  { chave: "relatorios.exportar", grupo: "Relatórios", rotulo: "Exportar dados e backup" },
  { chave: "artigos.editar", grupo: "Base de conhecimento", rotulo: "Criar e editar artigos" },
  { chave: "admin.equipe", grupo: "Administração", rotulo: "Gerenciar usuários e papéis" },
  { chave: "admin.estrutura", grupo: "Administração", rotulo: "Filas, categorias, prazos e horários" },
  { chave: "admin.conta", grupo: "Administração", rotulo: "Dados da conta, aparência e políticas" },
  { chave: "admin.logs", grupo: "Administração", rotulo: "Ver log de acessos" },
];
