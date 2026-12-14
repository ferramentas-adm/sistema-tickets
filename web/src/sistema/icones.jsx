// Ícones do sistema: biblioteca Lucide, traço de 1.5px (design system do ClivDesk).
// A cor vem do texto em volta (currentColor); o CSS define olive, green-deep ou verde-limão conforme o lugar.
import {
    Bell, BookOpen, Bot, ChartColumn, ChevronDown, CircleHelp, Columns3, Download, House, Menu, MessagesSquare,
    Plus, Search, Send, Settings, Star, Ticket, User, Users, X,
} from "lucide-react";

const ICONES = {
    inicio: House,
    chamados: Ticket,
    meus: User,
    kanban: Columns3,
    chat: MessagesSquare,
    clientes: Users,
    satisfacao: Star,
    relatorios: ChartColumn,
    artigos: BookOpen,
    admin: Settings,
    busca: Search,
    sino: Bell,
    seta: ChevronDown,
    menu: Menu,
    mais: Plus,
    bot: Bot,
    baixar: Download,
    fechar: X,
    ajuda: CircleHelp,
    enviar: Send,
};

export function Icone({ nome, tamanho = 18 }) {
    const C = ICONES[nome] ?? Ticket;
    return <C size={tamanho} strokeWidth={1.5} aria-hidden="true" focusable="false"/>;
}
