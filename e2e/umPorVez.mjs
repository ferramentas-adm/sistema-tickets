// Porta de entrada do banco de teste. O PGlite tem uma conexão só por dentro; sem isto, dois pedidos ao mesmo tempo
// se misturam ("bind message supplies 1 parameters, but prepared statement requires 0"). Cada conexão espera a sua vez
// e só passa adiante quando o banco responde que terminou o pedido e que não há transação aberta.
import net from "node:net";

let dono = null;
const espera = [];
const pegar = (c) => { if (!dono) dono = c; else if (dono !== c && !espera.includes(c)) espera.push(c); return dono === c; };
const soltar = (c) => {
  const i = espera.indexOf(c);
  if (i >= 0) espera.splice(i, 1);
  if (dono !== c) return;
  dono = espera.shift() ?? null;
  dono?.andar();
};

/** Separa as mensagens inteiras do protocolo do Postgres e devolve o que sobrou. */
function separar(buffer, comTipo, cada) {
  let i = 0;
  while (true) {
    const inicio = comTipo() ? 1 : 0;
    if (buffer.length < i + inicio + 4) break;
    const tamanho = inicio + buffer.readInt32BE(i + inicio);
    if (buffer.length < i + tamanho) break;
    cada(buffer.subarray(i, i + tamanho), inicio ? String.fromCharCode(buffer[i]) : "inicio");
    i += tamanho;
  }
  return buffer.subarray(i);
}

export function abrirPorta({ porta, portaDoBanco }) {
  return net.createServer((cliente) => {
    const banco = net.connect(portaDoBanco, "127.0.0.1");
    let doCliente = Buffer.alloc(0), doBanco = Buffer.alloc(0), iniciou = false, semResposta = 0, incompleto = false;
    const fila = [];
    const c = { andar() {
      while (fila.length && pegar(c)) {
        const { dados, tipo } = fila.shift();
        const fecha = tipo === "S" || tipo === "Q" || tipo === "inicio"; // o banco responde "pronto" a estes três
        if (fecha) semResposta++;
        incompleto = !fecha && tipo !== "p";
        banco.write(dados);
      }
    } };
    cliente.on("data", (d) => {
      doCliente = separar(Buffer.concat([doCliente, d]), () => iniciou, (dados, tipo) => {
        iniciou = true;
        if (tipo === "X") cliente.end();
        else fila.push({ dados: Buffer.from(dados), tipo });
      });
      c.andar();
    });
    banco.on("data", (d) => {
      let livre = false;
      doBanco = separar(Buffer.concat([doBanco, d]), () => true, (dados, tipo) => {
        if (tipo !== "Z") { livre = false; return; }
        semResposta--;
        livre = dados[5] === 73 && semResposta <= 0 && !incompleto; // 73 = "I": fora de transação
      });
      cliente.write(d);
      if (livre && !fila.length) soltar(c);
      else if (livre) { soltar(c); c.andar(); }
    });
    const fim = () => { cliente.destroy(); banco.destroy(); soltar(c); };
    for (const s of [cliente, banco]) s.on("close", fim).on("error", fim);
  }).listen(porta, "127.0.0.1");
}
