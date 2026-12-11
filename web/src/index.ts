// Ponto de entrada para a plataforma de origem embutir as telas do suporte.
export { SuporteTickets, type PropsSuporte } from "./SuporteTickets";
// Botão flutuante para o cliente: Abrir chamado, Meus chamados e Chat ao vivo.
export { MenuSuporte, type PropsMenuSuporte, type ChamadoCriado } from "./MenuSuporte";
export type { Tela } from "./contexto";
export { ApiTickets, ErroApi } from "./api/cliente";
export type * from "./api/tipos";
