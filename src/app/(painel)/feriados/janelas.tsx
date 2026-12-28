"use client";

// As janelas de Feriados e eventos: uma data, um evento, e o que já passou.
import { confirmar } from "@/components/dialogo";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { FormSalvar, type Resultado } from "@/components/form-salvar";
import { gravar } from "@/components/gravar";
import { QuadroJanela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import { STATUS_EVENTO, type Evento, type StatusEvento } from "@/lib/eventos";
import { SITUACAO, type Feriado, type SituacaoFeriado } from "@/lib/feriados";
import { excluirFeriado, salvarFeriado } from "./actions";
import { excluirEvento, salvarEvento } from "./eventos-actions";

const LUGARES = ["Salão", "Deck", "Área kids", "Casa toda"];
type Resposta = { ok: true } | { ok: false; erro: string };
const comMensagem = (acao: (fd: FormData) => Promise<Resposta>) => async (fd: FormData): Promise<Resultado> => {
  const r = await acao(fd);
  return r.ok ? r : { ok: false, mensagem: r.erro };
};

/** Excluir à esquerda; Voltar e o principal à direita. */
const Rodape = ({ excluir, onFechar, salvar }: { excluir?: () => Promise<void>; onFechar: () => void; salvar: string }) => (
  <div className="mt-5 flex flex-wrap justify-end gap-2 border-t border-borda pt-4">
    {excluir && <BotaoAcao aoClicar={excluir} className="btn-mini btn-perigo mr-auto">Excluir</BotaoAcao>}
    <button type="button" onClick={onFechar} className="btn-secundario max-sm:flex-1">Voltar</button>
    <Enviar className="btn-principal max-sm:flex-1">{salvar}</Enviar>
  </div>
);

export function JanelaData({ f, onFechar }: { f?: Feriado; onFechar: () => void }) {
  async function excluir() {
    if (!(await confirmar(`Excluir “${f!.nome}”?`, { detalhe: "A data sai da TV da cozinha e do mural. Se estava fechada, o site e o app voltam a aceitar pedidos e reservas nela.", perigo: true, okTexto: "Excluir" }))) return;
    if (await gravar(() => excluirFeriado(f!.id))) onFechar();
  }
  return (
    <QuadroJanela titulo={f ? "Editar data" : "Nova data"} camada="z-[60]" onFechar={onFechar}>
      <FormSalvar acao={comMensagem(salvarFeriado)} aoSalvar={onFechar}>
        {f && <input type="hidden" name="id" value={f.id} />}
        <div className="grid gap-4 sm:grid-cols-2">
          <Campo rotulo="Dia"><input name="data" type="date" required defaultValue={f?.data} className="campo w-full" /></Campo>
          {/* Um registro para o período inteiro faz a TV dizer "fechado até sábado" em vez de repetir dez vezes. */}
          <Campo rotulo="Até (se durar vários dias)"><input name="data_fim" type="date" defaultValue={f?.dataFim ?? ""} className="campo w-full" /></Campo>
          <Campo rotulo="O que é" className="sm:col-span-2"><input name="nome" required defaultValue={f?.nome} placeholder="Ex.: Aniversário de Ivoti" autoComplete="off" className="campo w-full" /></Campo>
          <Campo rotulo="A casa">
            <select name="situacao" defaultValue={f?.situacao ?? "indefinido"} className="campo w-full">
              {(["indefinido", "abre", "fecha", "especial"] as SituacaoFeriado[]).map((s) => <option key={s} value={s}>{SITUACAO[s].longo}</option>)}
            </select>
          </Campo>
          <Campo rotulo="Detalhe (opcional)"><input name="detalhe" defaultValue={f?.detalhe ?? ""} placeholder="Ex.: só o almoço, fecha às 14h" autoComplete="off" className="campo w-full" /></Campo>
        </div>
        <Rodape excluir={f && excluir} onFechar={onFechar} salvar={f ? "Salvar" : "Salvar data"} />
      </FormSalvar>
    </QuadroJanela>
  );
}

export function JanelaEvento({ e, onFechar }: { e?: Evento; onFechar: () => void }) {
  async function excluir() {
    if (!(await confirmar(`Excluir o evento “${e!.titulo}”?`, { detalhe: "Some de vez. Para só desmarcar, mude a situação para “Cancelado”.", perigo: true, okTexto: "Excluir" }))) return;
    if (await gravar(() => excluirEvento(e!.id))) onFechar();
  }
  const lugares = e?.lugar && !LUGARES.includes(e.lugar) ? [...LUGARES, e.lugar] : LUGARES;
  return (
    <QuadroJanela titulo={e ? "Editar evento" : "Marcar evento"} largura="g" camada="z-[60]" onFechar={onFechar}>
      <FormSalvar acao={comMensagem(salvarEvento)} aoSalvar={onFechar}>
        {e && <input type="hidden" name="id" value={e.id} />}
        <div className="grid gap-4 sm:grid-cols-6">
          <Campo rotulo="O que é" className="sm:col-span-6"><input name="titulo" required defaultValue={e?.titulo} placeholder="Ex.: Aniversário de 15 anos" autoComplete="off" className="campo w-full" /></Campo>
          <Campo rotulo="Dia" className="sm:col-span-2"><input name="data" type="date" required defaultValue={e?.data} className="campo w-full" /></Campo>
          {/* Texto livre: o que se combina é "20h", "a partir das 19h30". */}
          <Campo rotulo="Horário" className="sm:col-span-2"><input name="hora" defaultValue={e?.hora ?? ""} placeholder="Ex.: 20h" autoComplete="off" className="campo w-full" /></Campo>
          <Campo rotulo="Pessoas" className="sm:col-span-2"><input name="pessoas" type="number" inputMode="numeric" min={0} defaultValue={e?.pessoas || ""} placeholder="A combinar" className="campo w-full" /></Campo>
          <Campo rotulo="Onde" className="sm:col-span-3">
            <select name="lugar" defaultValue={e?.lugar ?? ""} className="campo w-full"><option value="">A combinar</option>{lugares.map((l) => <option key={l}>{l}</option>)}</select>
          </Campo>
          <Campo rotulo="Situação" className="sm:col-span-3">
            <select name="status" defaultValue={e?.status ?? "marcado"} className="campo w-full">{(Object.keys(STATUS_EVENTO) as StatusEvento[]).map((s) => <option key={s} value={s}>{STATUS_EVENTO[s].longo}</option>)}</select>
          </Campo>
          <Campo rotulo="De quem é" className="sm:col-span-3"><input name="contato" defaultValue={e?.contato ?? ""} placeholder="Nome" autoComplete="off" className="campo w-full" /></Campo>
          <Campo rotulo="Telefone" className="sm:col-span-3"><input name="telefone" type="tel" inputMode="tel" defaultValue={e?.telefone ?? ""} autoComplete="off" className="campo w-full" /></Campo>
          <Campo rotulo="O que foi combinado de comer e beber" dica="É o que a cozinha lê na TV." className="sm:col-span-6"><textarea name="cardapio" rows={2} defaultValue={e?.cardapio ?? ""} placeholder="Ex.: rodízio completo, pão de alho na entrada, refri incluso" className="campo w-full" /></Campo>
          <Campo rotulo="Observação (opcional)" className="sm:col-span-6"><input name="observacao" defaultValue={e?.observacao ?? ""} placeholder="Ex.: decoração própria, chega 18h para montar" autoComplete="off" className="campo w-full" /></Campo>
        </div>
        <Rodape excluir={e && excluir} onFechar={onFechar} salvar={e ? "Salvar" : "Marcar evento"} />
      </FormSalvar>
    </QuadroJanela>
  );
}

export function JanelaPassados({ titulo, linhas, onFechar }: { titulo: string; linhas: { id: string; quando: string; nome: string; texto: string }[]; onFechar: () => void }) {
  return (
    <QuadroJanela titulo={titulo} sobre="Últimos 6 meses" camada="z-[60]" fundoFecha onFechar={onFechar}>
      <ul className="divide-y divide-borda">
        {linhas.map((l) => (
          <li key={l.id} className="py-2.5">
            <p className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{l.nome}</p>
            <p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]"><span className="font-semibold text-texto">{l.quando}</span>{l.texto ? `, ${l.texto}` : ""}</p>
          </li>
        ))}
      </ul>
    </QuadroJanela>
  );
}
