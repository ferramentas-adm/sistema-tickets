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

// Chatbot: tipos do motor compartilhado com a API (supabase/functions/_shared/chatbot.ts).
export type { BlocoChatbot, Chatbot } from "../../../supabase/functions/_shared/chatbot.ts";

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

// Base de conhecimento (FAQ) por produto. O cliente recebe só os publicados do produto da
// empresa dele, sem os campos internos (publicado, a_validar, visualizacoes, util).
export type Produto = { id: string; id_externo: string; nome: string; descricao: string | null; ativo: boolean; ordem: number };
export type Artigo = {
  id: string; codigo: string | null; titulo: string; resposta: string; secao: string | null; url: string | null;
  categoria_id: string | null; palavras_chave: string[];
  /** Ids dos produtos. Vazio = artigo geral (todos os clientes). */
  produtos: string[];
  ordem: number; publicado?: boolean; a_validar?: boolean; visualizacoes?: number; util?: number | null;
};

// Indicadores e relatórios: tipos do módulo compartilhado com a API (supabase/functions/_shared/metricas.ts).
import type { Grafico, Kpi } from "../../../supabase/functions/_shared/metricas.ts";
export type { Grafico, ItemCatalogo, Kpi, ResultadoRelatorio, Serie } from "../../../supabase/functions/_shared/metricas.ts";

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

/** Atividade de um atendente (tela de acompanhamento do supervisor). */
export type AtividadeAtendente = {
  usuario: { id: string; nome: string; email: string; status: StatusAtendente; papel: string | null };
  resumo: { abertos: number; aguardando_cliente: number; vencidos: number; resolvidos_30d: number; tmr_horas: number | null; nota_media: number | null; chats_ativos: number };
  chamados_abertos: {
    id: string; numero: number; assunto: string; status: "novo" | "em_atendimento" | "aguardando_cliente"; prioridade: string;
    empresa: string; cliente: string | null; criado_em: string;
    sla: { vence_em: string | null; vencido: boolean; alerta: boolean; pausado: boolean };
    ultimo_envio: { texto: string; em: string } | null;
  }[];
  tratativas: { ticket_id: string; numero: number; assunto: string; cliente: string | null; texto: string; em: string }[];
  chats: { id: string; numero: number; cliente: string; status: string; atendido_em: string | null; encerrado_em: string | null }[];
};

// ---------------------------------------------------------------- solicitações de contato (protótipo)
// Aba "Contatos" do time: o cliente ou o time pede um contato; a conversa segue em trâmites,
// como uma troca de e-mail; quando resolvido, vira estatística para o cliente e para o atendente.

/** Assunto do contato. É ele que define a prioridade ([A DEFINIR] a lista final, configurável por conta). */
export type AssuntoContato = { id: string; nome: string; prioridade: "baixa" | "normal" | "alta" | "urgente"; ativo: boolean };

/** novo: ninguém respondeu · aguardando_cliente: o time respondeu por último · aguardando_time: o cliente respondeu por último. */
export type StatusContato = "novo" | "aguardando_cliente" | "aguardando_time" | "resolvido";

export type Contato = {
  id: string;
  numero: number;
  /** Quem pediu o contato: o cliente (pela plataforma) ou o time. */
  origem: "cliente" | "time";
  cliente: { id: string; nome: string; email: string; empresa: string | null };
  assunto: { id: string; nome: string; prioridade: AssuntoContato["prioridade"] };
  /** Campo "valor" do quadro do Confluence. [A DEFINIR] o que representa; tratado como valor em reais, opcional. */
  valor: number | null;
  responsavel: { id: string; nome: string } | null;
  status: StatusContato;
  criado_em: string;
  ultimo_tramite_em: string;
  tramites_qtd: number;
  resolvido_em: string | null;
};

export type TramiteContato = {
  id: string;
  lado: "cliente" | "time";
  autor_nome: string;
  corpo: string;
  /** O cliente recebeu o aviso por e-mail ("Você tem uma nova solicitação de contato"). */
  email_enviado: boolean;
  criado_em: string;
};

export type ResumoContatos = { em_aberto: number; aguardando_time: number; resolvidos_30d: number; tempo_medio_resolucao_h: number | null };
