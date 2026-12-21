import { scryptSync, randomBytes, randomInt, timingSafeEqual, createHash, createHmac } from "node:crypto";

// Senhas do app das marmitas (auditoria SEC-06). Antes ficavam em texto no
// mkt_config. Agora: "s1:<sal>:<hash>" com scrypt. A senha antiga em texto
// continua entrando uma vez e é trocada pelo hash no mesmo login.

export const SENHA_MIN = 6;

export function hashSenha(senha: string): string {
  const sal = randomBytes(16).toString("hex");
  const h = scryptSync(senha, sal, 32, { N: 4096 }).toString("hex");
  return `s1:${sal}:${h}`;
}

/** Confere a senha digitada com a guardada (hash novo ou texto antigo). */
export function senhaBate(guardada: string, digitada: string): boolean {
  if (!guardada || !digitada) return false;
  if (guardada.startsWith("s1:")) {
    const [, sal, h] = guardada.split(":");
    if (!sal || !h) return false;
    const a = Buffer.from(h, "hex");
    const b = scryptSync(digitada, sal, 32, { N: 4096 });
    return a.length === b.length && timingSafeEqual(a, b);
  }
  const a = Buffer.from(guardada);
  const b = Buffer.from(digitada);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const senhaEmTexto = (guardada: string) => !!guardada && !guardada.startsWith("s1:");

// Chave curta (não reversível) pra guardar em memória qual senha já conferiu,
// e não rodar o scrypt a cada chamada do painel.
export const impressao = (senha: string) => createHash("sha256").update("marmitas:" + senha).digest("hex");

// ----- Entrada do administrativo do convênio (/kern) -----
// O cookie leva quem é, até quando vale e uma assinatura feita também com a
// senha guardada da pessoa: trocar a senha ou excluir o acesso derruba na hora.
type ComSenha = { id: string; senha: string };
const assina = (dados: string, senha: string, segredo: string) => createHmac("sha256", segredo).update(`${dados}.${senha}`).digest("base64url");

export function criarSessao(u: ComSenha, segredo: string, ate: number): string {
  const dados = `${u.id}.${Math.floor(ate)}`;
  return `${dados}.${assina(dados, u.senha, segredo)}`;
}

export function lerSessao<T extends ComSenha>(cookie: string | undefined, usuarios: T[], segredo: string, agora: number): T | null {
  const [id, ate, mac, sobra] = (cookie ?? "").split(".");
  if (!id || !mac || sobra !== undefined || !(Number(ate) > agora)) return null;
  const u = usuarios.find((x) => x.id === id);
  if (!u) return null;
  const a = Buffer.from(mac), b = Buffer.from(assina(`${id}.${ate}`, u.senha, segredo));
  return a.length === b.length && timingSafeEqual(a, b) ? u : null;
}

const PALAVRAS = ["amora", "banana", "batata", "cebola", "cenoura", "cereja", "couve", "ervilha", "farinha", "feijao", "figo", "goiaba", "laranja", "lentilha", "limao", "manga", "manjericao", "melancia", "melao", "milho", "morango", "oregano", "pepino", "pera", "pimenta", "pitanga", "quiabo", "rabanete", "repolho", "salsa", "tomate", "uva"];
/** Senha fácil de ditar no telefone: duas palavras e quatro números. */
export const gerarSenha = () => `${PALAVRAS[randomInt(PALAVRAS.length)]}-${PALAVRAS[randomInt(PALAVRAS.length)]}-${randomInt(1000, 10000)}`;
