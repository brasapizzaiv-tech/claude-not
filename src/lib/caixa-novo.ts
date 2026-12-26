// Contas do caixa novo (Etapa 3 da atualização, 25/12/2026): ordem da lista de
// comandas, notas redondas do troco, formas que ficam à vista e a nota fiscal
// que vem marcada. Sem tela e sem banco (testes em scripts/caixa-novo.test.mjs).
import { emiteNotaAuto, naoEntraNoCaixa, tipoDe, type FormaOpcao, type TipoForma } from "./formas-pagamento";

// ---------- lista de comandas ----------
export type ComandaDaLista = { id: string; numero: number; mesa: string; abertaEm?: string | null; contaPedidaEm?: string | null };

/** Filtra pela busca e ordena. Sem busca: quem pediu a conta primeiro (o pedido
 *  mais antigo na frente) e depois pelo número. Com busca: o número EXATO vem
 *  antes do "começa com" (07/10/2026: a #1 sumia atrás de 321, 320, 319…). */
export function procurarComandas<C extends ComandaDaLista>(lista: C[], busca: string, soPediuConta = false): C[] {
  const q = busca.trim().toLowerCase();
  const peso = (c: C) => {
    if (!q) return 0;
    const n = String(c.numero);
    if (n === q) return 0;
    if (n.startsWith(q)) return 1;
    if (c.mesa.toLowerCase().includes(q)) return 2;
    return n.includes(q) ? 3 : 9;
  };
  return lista
    .filter((c) => (!soPediuConta || !!c.contaPedidaEm) && peso(c) < 9)
    .sort((a, b) => {
      const p = peso(a) - peso(b);
      if (p) return p;
      if (!!a.contaPedidaEm !== !!b.contaPedidaEm) return a.contaPedidaEm ? -1 : 1;
      if (a.contaPedidaEm && b.contaPedidaEm && a.contaPedidaEm !== b.contaPedidaEm) return a.contaPedidaEm < b.contaPedidaEm ? -1 : 1;
      return a.numero - b.numero;
    });
}

/** "há 5 min", "há 1h20", "há 2 dias". */
export function haQuanto(iso: string | null | undefined, agora: number): string {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (!Number.isFinite(t)) return "";
  const min = Math.max(0, Math.floor((agora - t) / 60000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  if (min < 24 * 60) return `há ${Math.floor(min / 60)}h${String(min % 60).padStart(2, "0")}`;
  const dias = Math.floor(min / (24 * 60));
  return `há ${dias} dia${dias > 1 ? "s" : ""}`;
}

// ---------- troco ----------
/** Os dois valores redondos acima do total: 84,30 → 90 e 100; 45 → 50 e 100. */
export function redondosAcima(total: number): number[] {
  if (!(total > 0)) return [];
  const cent = Math.round(total * 100);
  const acima = (passo: number) => (Math.floor(cent / (passo * 100)) + 1) * passo;
  const unicos = [...new Set([acima(10), acima(50), acima(100), acima(100) + 50])].sort((a, b) => a - b);
  return unicos.slice(0, 2);
}

// ---------- formas à vista ----------
const ORDEM: TipoForma[] = ["credito", "debito", "dinheiro", "pix_maquina", "vale"];
const FORMAS_A_VISTA = 5;

/** As formas que ficam na tela e as que vão pra "Outras": crédito, débito,
 *  dinheiro, Pix na máquina e vale (as mais usadas); faltando alguma no
 *  cadastro, completa pela ordem dele. */
export function separarFormas(formas: FormaOpcao[]): { aVista: FormaOpcao[]; outras: FormaOpcao[] } {
  const tipo = (f: FormaOpcao) => tipoDe(f.nome, formas);
  const aVista = ORDEM.map((t) => formas.find((f) => tipo(f) === t)).filter((f): f is FormaOpcao => !!f);
  for (const f of formas) {
    if (aVista.length >= FORMAS_A_VISTA) break;
    if (!aVista.includes(f) && !naoEntraNoCaixa(tipo(f)) && !["saldo", "equipe"].includes(tipo(f))) aVista.push(f);
  }
  return { aVista, outras: formas.filter((f) => !aVista.includes(f)) };
}

// ---------- nota fiscal ----------
/** auto = a fila emite sozinha, sem papel (Pix e cartão com o automático ligado). */
export type NotaEscolha = "auto" | "sem" | "semcpf" | "cpf";
export const NOTAS_DO_DINHEIRO: NotaEscolha[] = ["sem", "semcpf", "cpf"];

/** pdv_config "caixa_nota_dinheiro". Vazio = nenhuma marcada, a pessoa escolhe. */
export const lerNotaDinheiro = (cfg: Record<string, string>): NotaEscolha | null =>
  NOTAS_DO_DINHEIRO.find((n) => n === cfg.caixa_nota_dinheiro) ?? null;

/** As opções da nota e a que vem marcada, conforme a forma (e o que já entrou). */
export function notaDaForma({ forma, pagas, formas, nfceAuto, notaDinheiro, semFila = false }: {
  forma: string | null; pagas: string[]; formas: FormaOpcao[]; nfceAuto: boolean; notaDinheiro: NotaEscolha | null;
  /** PDV: a nota não vai pra fila, sai na hora. Automática ligada = já vem "Sem CPF". */
  semFila?: boolean;
}): { opcoes: NotaEscolha[]; padrao: NotaEscolha | null } {
  const tipos = [...pagas, ...(forma ? [forma] : [])].map((f) => tipoDe(f, formas));
  if (nfceAuto && tipos.some(emiteNotaAuto)) return semFila ? { opcoes: NOTAS_DO_DINHEIRO, padrao: "semcpf" } : { opcoes: ["auto", "semcpf", "cpf"], padrao: "auto" };
  // Cortesia, vale-presente, fiado e compra da equipe: a nota não sai na hora.
  if (tipos.length > 0 && tipos.every((t) => naoEntraNoCaixa(t) || t === "saldo" || t === "equipe")) return { opcoes: NOTAS_DO_DINHEIRO, padrao: "sem" };
  return { opcoes: NOTAS_DO_DINHEIRO, padrao: tipos.length > 0 ? notaDinheiro : null };
}

/** CPF tem 11 números e CNPJ 14 (o servidor confere o resto). */
export const documentoCompleto = (doc: string) => [11, 14].includes(doc.replace(/\D/g, "").length);
