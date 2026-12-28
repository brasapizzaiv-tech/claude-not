// O que a lista, o painel da reserva e as janelas de Reservas usam juntos.
import { avisar } from "@/components/dialogo";
import { gravar } from "@/components/gravar";
import { cabeMais, contaDoTurno, diaCurto, linkWhats, lugaresTexto, porQueFechado, type Bloqueio, type Limite, type Ocupacao, type Reserva } from "@/lib/reservas-tela";
import { definirStatus } from "./actions";

/** Tudo que as partes da tela leem. */
export type BaseReservas = {
  dia: string;
  hoje: string;
  ocupacao: Ocupacao[];
  bloqueios: Bloqueio[];
  /** Dia fechado em Feriados e eventos → o nome da data. */
  feriados: Record<string, string>;
  limites: Limite[];
  mensagens: Record<string, string>;
  /** "2026-12-19|Rodízio": o salão deste dia e turno já foi montado. */
  montados: string[];
};
export const temMapa = (b: BaseReservas, r: { data: string; turno: string }) => b.montados.includes(`${r.data}|${r.turno}`);

/** Confirma e abre a conversa com o texto pronto. A aba nasce no clique (depois da
 *  espera o navegador bloqueia) e só recebe a conversa se a reserva gravou. */
export async function confirmarEAvisar(r: Reserva, mensagens: Record<string, string>) {
  const aba = window.open("", "_blank");
  // Não gravou: a aba em branco fecha ANTES do aviso, senão ela o esconde.
  const deu = await gravar(async () => {
    let gravou = false;
    try {
      const resposta = await definirStatus(r.id, "confirmada");
      gravou = resposta.ok;
      return resposta;
    } finally {
      if (!gravou) aba?.close();
    }
  });
  if (!deu) return;
  if (!aba) return void avisar("Reserva confirmada.", "O navegador não deixou abrir o WhatsApp. Abra a reserva e use “Reserva confirmada”.");
  aba.opener = null;
  aba.location.href = linkWhats(r, "confirmacao", mensagens);
}

/** "Cabe. Rodízio de Sáb, 26/12 tem 68 de 95 lugares." — usado na reserva nova e na edição. */
export function avisoDeLugar(b: BaseReservas, data: string, turno: string, pessoas: number, desta?: Reserva): { cabe: boolean; titulo: string; texto: string } {
  // Editando no mesmo dia e turno, a reserva não conta duas vezes.
  let ocupacao = b.ocupacao;
  if (desta && desta.status !== "cancelada" && desta.data === data && desta.turno === turno) {
    const i = ocupacao.findIndex((o) => o.data === data && o.turno === turno && o.pessoas === desta.pessoas);
    if (i >= 0) ocupacao = ocupacao.filter((_, k) => k !== i);
  }
  const f = porQueFechado(data, turno, b.bloqueios, b.feriados), c = contaDoTurno(ocupacao, b.limites, data, turno);
  const onde = `${turno} de ${diaCurto(data)} tem ${lugaresTexto(c)}${c.reservas >= c.maxReservas ? ` e já chegou a ${c.maxReservas} reservas` : ""}.`;
  if (f) return { cabe: false, titulo: `${f.texto}.`, texto: "O site não aceita reserva neste turno. Você ainda pode salvar." };
  if (!cabeMais(c, pessoas)) return { cabe: false, titulo: "Passa do limite do site.", texto: `${onde} Você ainda pode salvar.` };
  return { cabe: true, titulo: "Cabe.", texto: onde };
}
