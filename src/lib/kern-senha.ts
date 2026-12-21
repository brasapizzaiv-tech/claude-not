// O que uma senha escolhida por alguém precisa ter (administrativo do Kern).
// Vale mais do que o normal porque a entrada pede só a senha, sem usuário: uma
// senha fácil abre a porta para qualquer um. A tela mostra as regras enquanto a
// pessoa digita e o servidor confere as mesmas.
export const SENHA_ESCOLHIDA_MIN = 10;
const MAX = 100;

const FILEIRAS = ["01234567890", "abcdefghijklmnopqrstuvwxyz", "qwertyuiop", "asdfghjkl", "zxcvbnm", "1q2w3e4r5t6y7u8i9o0p", "1qaz2wsx3edc4rfv5tgb"];
const TROCAS: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "@": "a", $: "s" };
const PROIBIDAS = ["kern", "brasa", "marmita", "motelli", "senha", "password"];

const simples = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Quatro seguidos na ordem, de trás para frente ou no teclado: 1234, dcba, qwer. */
function temSequencia(s: string) {
  for (let i = 0; i + 4 <= s.length; i++) {
    const p = s.slice(i, i + 4), volta = [...p].reverse().join("");
    if (FILEIRAS.some((f) => f.includes(p) || f.includes(volta))) return true;
  }
  return false;
}
const temRepeticao = (s: string) => /(.)\1{3}/u.test(s) || new Set(s).size < 6;
/** Também pega o disfarce comum: K3rn, m4rmit4. */
function temPalavraFacil(s: string, nome: string) {
  const palavras = [...PROIBIDAS, ...simples(nome).split(/[^a-z0-9]+/).filter((p) => p.length >= 4)];
  const semDisfarce = [...s].map((c) => TROCAS[c] ?? c).join("");
  return palavras.some((p) => s.includes(p) || semDisfarce.includes(p));
}

/** As regras, na ordem em que a tela mostra, e se a senha já cumpre cada uma. */
export function regrasDaSenha(senha: string, nome: string): { texto: string; ok: boolean }[] {
  const s = simples(senha.trim()), escrita = s.length > 0;
  return [
    { texto: `${SENHA_ESCOLHIDA_MIN} caracteres ou mais`, ok: senha.trim().length >= SENHA_ESCOLHIDA_MIN && senha.length <= MAX },
    { texto: "Letras e números", ok: /[a-z]/.test(s) && /\d/.test(s) },
    { texto: "Sem sequência nem repetição, como 1234, abcd ou 1111", ok: escrita && !temSequencia(s) && !temRepeticao(s) },
    { texto: "Sem Kern, Brasa, marmita, senha ou o nome do acesso", ok: escrita && !temPalavraFacil(s, nome) },
  ];
}

/** O que falta para a senha valer, ou null se já está boa. */
export function problemaDaSenha(senha: string, nome: string): string | null {
  const falta = regrasDaSenha(senha, nome).find((r) => !r.ok);
  return falta ? `Senha fácil de adivinhar. Precisa ter: ${falta.texto.charAt(0).toLowerCase()}${falta.texto.slice(1)}.` : null;
}
