// Tipos das respostas da API de tickets (docs/api.md).

export type Perfil = "cliente" | "atendente" | "gestor";
export type Status = "novo" | "em_atendimento" | "aguardando_cliente" | "resolvido" | "fechado";
export type Prioridade = "baixa" | "normal" | "alta" | "urgente";
export type Nivel = "N1" | "N2" | "N3";

export type Ref = { id: string; nome: string };

export type Me = {
  conta: { id: string; nome: string; slug: string; marca_logo_url: string | null; marca_cor: string | null; fuso_padrao: string };
  perfil: Perfil | "sistema";
  usuario: { id: string; nome: string; email: string; empresa_cliente_id: string | null } | null;
  permissoes: Record<string, boolean>;
  /** Protótipo: papel e permissões por módulo, status do atendente e se é a demonstração. */
  papel?: string | null;
  permissoes_sistema?: string[];
  status?: "online" | "pausa" | "offline";
  demonstracao?: boolean;
  /** Módulos que o back-end já oferece (a demonstração tem todos). */
  modulos?: string[];
};

export type CampoExtra = { chave: string; rotulo: string; tipo: string; obrigatorio?: boolean };
export type Artigo = { titulo: string; url: string };

export type Categoria = {
  id: string;
  nome: string;
  descricao: string | null;
  nivel_padrao: Nivel;
  fila_padrao_id: string;
  campos_extras_schema: CampoExtra[];
  artigos_sugeridos: Artigo[];
  ordem: number;
  ativa: boolean;
};

export type Ticket = {
  id: string;
  numero: number;
  assunto: string;
  descricao: string;
  status: Status;
  prioridade: Prioridade;
  nivel: Nivel;
  fila: Ref;
  categoria: Ref;
  empresa_cliente: Ref;
  aberto_por: Ref | null;
  responsavel: Ref | null;
  campos_extras: Record<string, string>;
  origem: string;
  sla: { vence_em: string | null; pausado: boolean; alerta: boolean; vencido: boolean };
  primeira_resposta_em: string | null;
  resolvido_em: string | null;
  fechado_em: string | null;
  motivo_fechamento: string | null;
  reaberto_qtd: number;
  criado_em: string;
  atualizado_em: string;
};

export type Mensagem = {
  id: string;
  tipo: "publica" | "nota_interna" | "sistema";
  corpo: string;
  corpo_mascarado: boolean;
  autor_id: string | null;
  autor_nome: string | null;
  autor_perfil: Perfil | null;
  criado_em: string;
};

export type Anexo = { id: string; mensagem_id: string | null; nome_arquivo: string; tamanho_bytes: number; tipo_mime: string; criado_em: string };

export type Evento = {
  id: string;
  tipo: string;
  de: string | null;
  para: string | null;
  dados: Record<string, unknown>;
  autor_id: string | null;
  autor_nome: string | null;
  criado_em: string;
};

export type TicketDetalhe = Ticket & { mensagens: Mensagem[]; anexos: Anexo[]; eventos?: Evento[] };

export type Pagina<T> = { dados: T[]; pagina: number; por_pagina: number; total: number };

export type Notificacao = {
  id: string;
  tipo: string;
  lida: boolean;
  ticket_id: string | null;
  ticket_numero: number | null;
  ticket_assunto: string | null;
  criado_em: string;
};

export type Fila = { id: string; nome: string; nivel: Nivel; ativa: boolean };
export type Usuario = { id: string; nome: string; email: string; perfil: Perfil; ativo: boolean; empresa_cliente_id: string | null };
export type RespostaPadrao = { id: string; titulo: string; corpo: string; categoria_id: string | null; ativa: boolean };
