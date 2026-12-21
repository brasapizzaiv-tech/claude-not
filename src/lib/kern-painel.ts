// Contas e papéis da administração das marmitas do Kern (21/12/2026). Só conta e
// monta texto: nada de banco nem de tela, para o teste rodar direto no node.

export type PedidoKern = {
  id: string; data: string; numero: number | null; filial: string; colaboradorId: string;
  cliente: string; matricula: string | null; pratos: string[]; proteina: string; salada: string;
  origem: string | null;
  /** null = nunca foi para a impressora */
  etiqueta?: "fila" | "impressa" | null;
};
export type CardapioDia = { pratos: string[]; proteinas: string[]; salada: string };
export type LinhaRelatorio = { filial: string; quantidade: number; porPessoa: { cliente: string; matricula: string; quantidade: number }[] };

const chave = (s: string) => s.trim().toLowerCase();

/** "Arroz","Arroz","Feijão" vira 2× Arroz, Feijão, na ordem em que apareceu. */
export function agrupar(lista: string[]): { nome: string; q: number }[] {
  const m = new Map<string, { nome: string; q: number }>();
  for (const n of lista) {
    if (!n) continue;
    const g = m.get(chave(n));
    if (g) g.q++;
    else m.set(chave(n), { nome: n, q: 1 });
  }
  return [...m.values()];
}
export const textoPratos = (lista: string[]) => agrupar(lista).map((g) => (g.q > 1 ? `${g.q}× ` : "") + g.nome).join(", ");
export const textoPedido = (p: Pick<PedidoKern, "pratos" | "proteina" | "salada">) =>
  [textoPratos(p.pratos), p.proteina, p.salada ? "salada" : ""].filter(Boolean).join(" + ");

/** Do mais pedido para o menos pedido. */
export const contar = (lista: string[]) => agrupar(lista).sort((a, b) => b.q - a.q || a.nome.localeCompare(b.nome, "pt-BR"));

const soma = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const domingo = (iso: string) => new Date(`${iso}T12:00:00Z`).getUTCDay() === 0;
/** Dia de entrega antes (-1) ou depois (1): domingo não tem marmita. */
export function outroDia(iso: string, passo: 1 | -1) {
  let d = soma(iso, passo);
  while (domingo(d)) d = soma(d, passo);
  return d;
}

const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
export const diaNome = (iso: string) => SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()];
export const dm = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export type DiaFechado = { data: string; motivo: string; feriado: boolean };
/** Junta os dias seguidos com o mesmo motivo: "28/12 a 02/01, férias coletivas". */
export function juntarDias(dias: DiaFechado[]): { de: string; ate: string; motivo: string; feriado: boolean }[] {
  const out: { de: string; ate: string; motivo: string; feriado: boolean }[] = [];
  for (const d of [...dias].sort((a, b) => a.data.localeCompare(b.data))) {
    const u = out[out.length - 1];
    if (u && u.motivo === d.motivo && u.feriado === d.feriado && soma(u.ate, 1) === d.data) u.ate = d.data;
    else out.push({ de: d.data, ate: d.data, motivo: d.motivo, feriado: d.feriado });
  }
  return out;
}

/** Uma linha por funcionário, somando as filiais em que ele pediu. */
export function porFuncionario(filiais: LinhaRelatorio[]) {
  const m = new Map<string, { cliente: string; matricula: string; total: number; filiais: Record<string, number> }>();
  for (const f of filiais) for (const p of f.porPessoa) {
    const k = `${chave(p.cliente)}||${p.matricula || ""}`;
    const o = m.get(k) ?? { cliente: p.cliente, matricula: p.matricula || "", total: 0, filiais: {} };
    o.total += p.quantidade;
    o.filiais[f.filial] = (o.filiais[f.filial] ?? 0) + p.quantidade;
    m.set(k, o);
  }
  return [...m.values()].sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR"));
}

export function planilhaRelatorio(filiais: LinhaRelatorio[]): string {
  const nomes = filiais.map((f) => f.filial);
  const linhas: (string | number)[][] = [["Funcionário", "Matrícula", ...nomes, "Total"]];
  for (const p of porFuncionario(filiais)) linhas.push([p.cliente, p.matricula, ...nomes.map((n) => p.filiais[n] ?? ""), p.total]);
  linhas.push([], ["TOTAL", "", ...filiais.map((f) => f.quantidade), filiais.reduce((s, f) => s + f.quantidade, 0)]);
  // Texto que começa com = + - @ o Excel executa como fórmula: vai com apóstrofo.
  const celula = (v: string | number) => `"${String(v).replace(/^([=+\-@\t\r])/, "'$1").replace(/"/g, '""')}"`;
  return "\ufeff" + linhas.map((l) => l.map(celula).join(";")).join("\r\n");
}

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
type Cabeca = { convenio: string; dia: string; horaEntrega: string };
const porNumero = (a: PedidoKern, b: PedidoKern) => (a.numero ?? 9999) - (b.numero ?? 9999) || a.cliente.localeCompare(b.cliente, "pt-BR");
const pagina = (titulo: string, css: string, corpo: string) =>
  `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>${css}</style></head><body>${corpo}<script>window.onload=function(){window.print()}</script></body></html>`;

/** Folha A4 por filial, com quadradinho para marcar na entrega. */
export function folhaConferencia(pedidos: PedidoKern[], c: Cabeca): string {
  const filiais = [...new Set(pedidos.map((p) => p.filial))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const corpo = filiais.map((f) => {
    const ped = pedidos.filter((p) => p.filial === f).sort(porNumero);
    const linhas = ped.map((p) => `<tr><td class="n">${p.numero ?? ""}</td><td>${esc(p.cliente)}</td><td>${esc(p.matricula)}</td><td class="d">${esc(textoPedido(p))}</td><td class="c">☐</td></tr>`).join("");
    return `<section><h1>${esc(c.convenio)}, ${esc(f)}</h1><p>${dm(c.dia)}/${c.dia.slice(0, 4)}, ${diaNome(c.dia)}. Entrega ${esc(c.horaEntrega)}. <b>${ped.length} ${ped.length === 1 ? "marmita" : "marmitas"}</b></p>
<table><thead><tr><th class="n">Nº</th><th>Nome</th><th>Matrícula</th><th>Marmita</th><th class="c">Entregue</th></tr></thead><tbody>${linhas}</tbody></table>
<p class="ass">Conferido por: ____________________________ &nbsp;&nbsp; Recebido por: ____________________________</p></section>`;
  }).join("");
  return pagina(`Conferência de marmitas ${dm(c.dia)}`, `body{font-family:Arial,Helvetica,sans-serif;color:#000;margin:0;padding:12mm}section{page-break-after:always}section:last-of-type{page-break-after:auto}h1{font-size:20px;margin:0 0 2px}p{font-size:13px;margin:0 0 10px}table{width:100%;border-collapse:collapse;font-size:13px}th,td{border:1px solid #000;padding:5px 6px;text-align:left;vertical-align:top}th{background:#eee}tr{page-break-inside:avoid}.n{width:34px;text-align:center;font-weight:bold;font-size:15px}.c{width:64px;text-align:center;font-size:18px}th.c,th.n{font-size:13px}.d{font-size:12px}.ass{margin-top:16px;font-size:12px}@media print{body{padding:8mm}}`, corpo);
}

/** Etiquetas de 80 mm pelo navegador: reserva para quando a impressora do agente falha. */
export function folhaEtiquetas(pedidos: PedidoKern[], c: Cabeca): string {
  const corpo = [...pedidos].sort(porNumero).map((p) => `<div class="e"><div class="cv">${esc(c.convenio)} ${dm(c.dia)} entrega ${esc(c.horaEntrega)}</div><div class="f">${esc(p.filial)}${p.numero != null ? ` Nº ${p.numero}` : ""}</div><div class="nm">${esc(p.cliente)} <span>${esc(p.matricula)}</span></div>
<div class="l"><b>Pratos:</b></div>${agrupar(p.pratos).map((g) => `<div class="l i">- ${g.q > 1 ? `${g.q}× ` : ""}${esc(g.nome)}</div>`).join("")}${p.proteina ? `<div class="l"><b>Proteína:</b> ${esc(p.proteina)}</div>` : ""}<div class="l"><b>Salada:</b> ${p.salada ? esc(p.salada) : "Não"}</div></div>`).join("");
  return pagina(`Etiquetas ${dm(c.dia)}`, `@page{size:80mm auto;margin:4mm}body{margin:0;font-family:'Segoe UI',Arial,sans-serif;color:#000}.e{width:72mm;padding:0 0 7mm;page-break-after:always}.e:last-of-type{page-break-after:auto}.cv{font-size:12px;text-align:center;border-bottom:1px dashed #000;padding-bottom:2mm;margin-bottom:2mm}.f{font-size:16px;font-weight:800;text-align:center;text-transform:uppercase}.nm{font-size:23px;font-weight:800;text-align:center;margin:1mm 0 2mm;line-height:1.1;border-bottom:1px solid #000;padding-bottom:2mm}.nm span{font-size:13px;font-weight:600}.l{font-size:16px;margin:1.2mm 0;line-height:1.3}.i{padding-left:10px}`, corpo);
}
