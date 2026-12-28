"use client";

// Uma pessoa da aba Pagar: a conta dela, extra, desconto, o que sai da mão
// (adiantamento, fiado), as notas do cofre e desfazer.
import { CopiarPix } from "@/components/copiar-pix";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { brl } from "@/lib/equipe";
import type { Turno } from "./actions";
import { deOnde } from "./ligar-pagamento";
import { diaMes, diasENoites, type ExtraSem, type LinhaPagar } from "./linha";
import { Caixinha, LinhaValor } from "./pecas-semana";

export function PainelPessoa({ x, campos, ocupado, aoFechar, aoDigitar, aoSalvar, aoAdiant, aoFiado, aoFiadoValor, aoCofre, aoAjustarNotas, aoLigar, aoLancarDiferenca, aoDesfazer, aoDesfazerLigacao }: {
  x: LinhaPagar;
  campos: ExtraSem;
  ocupado: boolean;
  aoFechar: () => void;
  aoDigitar: (c: Partial<ExtraSem>) => void;
  /** Grava extra e desconto (ao sair do campo). */
  aoSalvar: (c?: Partial<ExtraSem>) => void;
  aoAdiant: (tira: boolean) => void;
  aoFiado: (tira: boolean) => void;
  aoFiadoValor: (texto: string) => void;
  aoCofre: (tira: boolean) => void;
  aoAjustarNotas: () => void;
  aoLigar: () => void;
  aoLancarDiferenca: () => void;
  aoDesfazer: () => Promise<void>;
  aoDesfazerLigacao: (id: string) => Promise<void>;
}) {
  const campo = (nome: "valor" | "motivo" | "desconto" | "descMotivo", rotulo: string, dica: string, classe: string) => (
    <input aria-label={rotulo} value={campos[nome]} placeholder={dica} inputMode={nome === "valor" || nome === "desconto" ? "decimal" : undefined}
      onChange={(e) => aoDigitar({ [nome]: e.target.value })} onBlur={() => aoSalvar()} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }}
      className={`campo w-full min-w-0 ${classe}`} />
  );
  const c = x.cofre;
  const { p } = x;
  return (
    <PainelAoLado rotuladoPor="titulo-pessoa" aoFechar={aoFechar} solto>
      <div className="flex items-start gap-3 px-5 pb-2 pt-4">
        <div className="min-w-0 flex-1">
          <h2 id="titulo-pessoa" className="font-numero text-xl font-bold text-texto [overflow-wrap:anywhere]">{p.nome}</h2>
          <p className="text-[13.5px] text-texto-suave">{[x.clt ? "CLT, salário à parte" : x.rotuloVinculo, p.funcao].filter(Boolean).join(" · ")}</p>
        </div>
        <button type="button" aria-label="Fechar" onClick={aoFechar} className="btn-icone -mr-1"><Icone nome="fechar" tamanho={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5">
        <CopiarPix tipo={p.pix_tipo} chave={p.pix_chave} className="mb-2 max-w-full border border-borda-forte px-3 [overflow-wrap:anywhere]" />

        {x.sugestao && (
          <div className="mb-3 rounded-controle bg-info-fundo p-3 text-[15px] text-texto">
            <p>Parece que já recebeu: {brl(x.sugestao.valor)} {deOnde(x.sugestao.origem)} em {diaMes(x.sugestao.data)}.</p>
            <button type="button" onClick={aoLigar} title="Liga a semana a esse pagamento, sem lançar de novo" className="btn-mini mt-2">Conferir e ligar</button>
          </div>
        )}

        <LinhaValor nome={<>{diasENoites(x.nDias, x.nNoites)}{x.nFree > 0 && <span className="text-texto-suave"> ({x.nFree} free fora da escala)</span>}</>}>{brl(x.diarias)}</LinhaValor>
        <LinhaValor nome="10% das noites">{brl(x.dez10)}</LinhaValor>

        <fieldset className="mt-1.5">
          <legend className="mb-1 text-[13.5px] font-semibold text-texto-suave">Extra</legend>
          <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2">
            {campo("valor", "Valor do extra", "0,00", "text-right font-numero font-semibold")}
            {campo("motivo", "Motivo do extra", "hora extra…", "")}
          </div>
          {(campos.valor || campos.motivo) && (
            <label className="mt-2 flex items-center gap-2 text-[13.5px] text-texto-suave">Conta no gasto
              <select value={campos.turno} onChange={(e) => aoSalvar({ turno: e.target.value as Turno })} className="campo"><option value="dia">do dia</option><option value="noite">da noite</option></select>
            </label>
          )}
        </fieldset>
        <fieldset className="mt-3">
          <legend className="mb-1 text-[13.5px] font-semibold text-texto-suave">Desconto</legend>
          <div className="grid grid-cols-[96px_minmax(0,1fr)] gap-2">
            {campo("desconto", "Valor do desconto", "0,00", `text-right font-numero font-semibold ${campos.desconto ? "text-urgente-texto" : ""}`)}
            {campo("descMotivo", "Motivo do desconto", "atraso, falta…", "")}
          </div>
        </fieldset>

        <div className="mt-3 border-t border-borda pt-2">
          <LinhaValor nome="Total da semana" forte>{brl(x.total)}</LinhaValor>
          {x.pago ? (
            <>
              <LinhaValor nome={x.pago.n > 1 ? `Lançado, em ${x.pago.n} vezes` : "Lançado"}>{brl(x.pago.valor)}</LinhaValor>
              {x.pago.desconto > 0.005 && <LinhaValor nome="Adiantamento e fiado" tom="text-urgente-texto">− {brl(x.pago.desconto)}</LinhaValor>}
            </>
          ) : (
            <>
              {x.adiant && (
                <div className="flex items-center justify-between gap-3">
                  <Caixinha marcada={x.adiant.tira} aoMudar={aoAdiant} title="Desmarque só se for descontar em outra semana" className="text-[15px]">
                    <span>Tirar adiantamento{Math.abs(x.adiant.aberto - x.adiant.valor) > 0.005 && <span className="block text-[13.5px] text-texto-suave">{brl(x.adiant.aberto)} em aberto</span>}</span>
                  </Caixinha>
                  <span className="shrink-0 font-numero font-semibold text-urgente-texto">{x.adiant.tira ? `− ${brl(x.adiant.valor)}` : ""}</span>
                </div>
              )}
              {x.fiado && (
                <div className="flex items-center justify-between gap-3">
                  <Caixinha marcada={x.fiado.tira} aoMudar={aoFiado} title={`${x.fiado.n} compra(s) em aberto`} className="text-[15px]">
                    <span>Descontar fiado<span className="block text-[13.5px] text-texto-suave">deve {brl(x.fiado.aberto)}</span></span>
                  </Caixinha>
                  {x.fiado.tira && <input aria-label="Quanto do fiado descontar" title="Pode ser só uma parte" value={x.fiado.texto} onChange={(e) => aoFiadoValor(e.target.value)} inputMode="decimal" className="campo w-24 shrink-0 text-right font-numero font-semibold text-urgente-texto" />}
                </div>
              )}
            </>
          )}
        </div>

        <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-borda pt-3">
          <span className="font-semibold text-texto">Em mãos</span>
          <span className="numero-grande text-[28px] text-texto">{brl(x.emMaos)}</span>
        </div>

        {c && (
          <div className="mt-2 rounded-controle bg-superficie-suave px-3 py-1.5">
            <div className="flex flex-wrap items-center justify-between gap-x-3">
              <Caixinha marcada={c.tira} aoMudar={aoCofre} title={c.retro ? "Pago em dinheiro, mas o cofre ainda não sabe" : undefined} className="text-[15px]">{c.retro ? "Tirar do cofre" : "Dinheiro do cofre"}</Caixinha>
              {c.tira && c.emMaos > 0.005 && <button type="button" onClick={aoAjustarNotas} className="btn-mini my-1">Ajustar notas</button>}
            </div>
            {c.tira && (
              <p className="pb-1.5 text-[13.5px] text-texto-suave">
                {c.notas === null
                  ? <span className="font-semibold text-urgente-texto">Faltam notas no cofre para fechar esse valor.</span>
                  : <>{c.envelope - c.emMaos > 0.005 && <b className="block font-semibold text-texto">No envelope: {brl(c.envelope)}</b>}{c.notas || "Nada em mãos"}</>}
              </p>
            )}
          </div>
        )}

        {(x.pago || x.ligados.length > 0) && (
          <div className="mt-3 flex flex-col gap-2">
            {x.pago && x.falta > 0.005 && <button type="button" onClick={aoLancarDiferenca} disabled={ocupado} title="Lança só a diferença entre o total de agora e o que já foi lançado" className="btn-grafite">Lançar diferença de {brl(x.falta)}</button>}
            {x.desfazivel && <BotaoAcao aoClicar={aoDesfazer} aria-label={`Desfazer o acerto de ${p.nome}`} className="btn-mini">{x.pago && x.pago.n > 1 ? `Desfazer o último (${brl(x.desfazivel.valor)})` : "Desfazer o acerto"}</BotaoAcao>}
            {x.ligados.map((g) => (
              <div key={g.pagamentoId} className="flex flex-wrap items-center justify-between gap-2 text-[13.5px] text-texto-suave">
                <span>Ligado ao pagamento feito {deOnde(g.origem)} em {diaMes(g.data)}</span>
                <BotaoAcao aoClicar={() => aoDesfazerLigacao(g.pagamentoId)} className="btn-mini">Desfazer ligação</BotaoAcao>
              </div>
            ))}
          </div>
        )}
      </div>
    </PainelAoLado>
  );
}
