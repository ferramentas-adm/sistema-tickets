// Permissões por módulo e dos dois papéis: Operador ("Dono") e Colaborador ("Atendente"). Compartilhado pela API (Node) e pelas telas (web).

export const PERMISSOES = [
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
    { chave: "documentos.ver", grupo: "Documentos", rotulo: "Ver documentos de todas as empresas clientes" },
    { chave: "documentos.gerenciar", grupo: "Documentos", rotulo: "Subir, organizar, mandar para a lixeira e restaurar documentos" },
    { chave: "admin.equipe", grupo: "Administração", rotulo: "Gerenciar usuários e permissões" },
    { chave: "admin.estrutura", grupo: "Administração", rotulo: "Filas, categorias, prazos e horários" },
    { chave: "admin.conta", grupo: "Administração", rotulo: "Dados da conta, aparência e políticas" },
    { chave: "admin.logs", grupo: "Administração", rotulo: "Ver log de acessos" },
];

export const TODAS_PERMISSOES = PERMISSOES.map((p) => p.chave);

/** A gestão é só do Operador (decisão 0022): estas o Colaborador não recebe, nem pela tela nem pelo banco. */
export const PERMS_SO_OPERADOR = ["admin.equipe", "admin.estrutura", "admin.conta", "admin.logs"];

/** Quem tem alguma destas permissões acessa a Administração (menu do time e seções sem permissão própria). */
export const PERMS_ADMINISTRACAO = ["admin.equipe", "admin.estrutura", "admin.conta", "admin.logs", "chatbot.editar", "chat.supervisionar"];

/** Permissões quando o usuário não tem papel definido. O perfil "gestor" é o de quem administra a conta: só o Operador. */
export function permissoesPorPerfil(perfil) {
    if (perfil === "gestor")
        return TODAS_PERMISSOES;
    if (perfil === "atendente")
        return ["chamados.atender", "chat.atender", "clientes.ver"];
    return [];
}

