// Ícones do sistema: biblioteca Lucide, traço de 1.5px (design system do ClivDesk).
// A cor vem do texto em volta (currentColor); o CSS define olive, green-deep ou verde-limão conforme o lugar.
import {
    Archive, ArrowLeft, Bell, BookOpen, Bot, BriefcaseBusiness, ChartColumn, ChevronDown, ChevronRight, CircleHelp, Columns3, Download, FileText,
    Folder, FolderInput, FolderOpen, FolderPlus, House, KeyRound, LogOut, Menu, MessageCircle, MessagesSquare, Pencil, Plus, RotateCcw, Search, Send, Settings, Star,
    Ticket, Trash2, Upload, User, Users, X,
} from "lucide-react";

const ICONES = {
    inicio: House,
    chamados: Ticket,
    meus: User,
    kanban: Columns3,
    chat: MessagesSquare,
    clientes: Users,
    acessos: KeyRound,
    contatos: MessageCircle,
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
    sair: LogOut,
    enviar: Send,
    servico: BriefcaseBusiness,
    documentos: FolderOpen,
    // Meus documentos (componentes/documentos.jsx e Configurações › Modelo de pastas)
    pasta: Folder,
    pastaAberta: FolderOpen,
    novaPasta: FolderPlus,
    arquivo: FileText,
    subir: Upload,
    renomear: Pencil,
    mover: FolderInput,
    lixeira: Trash2,
    restaurar: RotateCcw,
    arquivar: Archive,
    direita: ChevronRight,
    voltar: ArrowLeft,
};

export function Icone({ nome, tamanho = 18 }) {
    const C = ICONES[nome] ?? Ticket;
    return <C size={tamanho} strokeWidth={1.5} aria-hidden="true" focusable="false"/>;
}
