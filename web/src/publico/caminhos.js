// Endereço de cada tela pública. Só funções puras (tests/unit/caminhos-publicos.test.js).
// Token nunca entra aqui: convite, nova senha e escolha da empresa mostram o caminho sem ele.
const CAMINHOS = {
    landing: "/",
    "entrar-cliente": "/entrar",
    "entrar-colaborador": "/entrar/colaborador",
    "entrar-empresa": "/entrar/empresa",
    escolher: "/entrar/escolher-empresa",
    esqueci: "/esqueci-senha",
    redefinir: "/nova-senha",
    convite: "/convite",
    termos: "/termos",
};
/** Dependem de um token que só fica na memória: abertas direto pelo endereço, não têm o que mostrar. */
const SO_COM_TOKEN = ["escolher", "convite"];

const TITULOS = {
    "entrar-cliente": "Entrar como cliente",
    "entrar-colaborador": "Entrar como colaborador",
    "entrar-empresa": "Entrar como empresa",
    escolher: "Escolha a empresa",
    esqueci: "Esqueci a senha",
    redefinir: "Criar uma senha nova",
    convite: "Convite",
    termos: "Termos de uso e privacidade",
};

export function caminhoDaTela(nome) {
    return CAMINHOS[nome] ?? "/";
}

/** Tela do endereço, ou null quando ele não é de uma tela pública que abre sozinha (a landing também dá null). */
export function telaDoCaminho(caminho) {
    const limpo = String(caminho).replace(/\/+$/, "") || "/";
    const achado = Object.entries(CAMINHOS).find(([, c]) => c === limpo);
    return achado && achado[0] !== "landing" && !SO_COM_TOKEN.includes(achado[0]) ? { nome: achado[0] } : null;
}

export function tituloDaTela(nome) {
    return TITULOS[nome] ? `${TITULOS[nome]} · ClivDesk` : "ClivDesk";
}
