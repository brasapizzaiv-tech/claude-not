"use client";

// Os pedaços visuais de cada forma de pagamento que aparecem em mais de uma
// tela: PainelPagamentos (PDV, Delivery e caixa antigo) e o caixa novo do salão.
// Saíram de pagamentos.tsx em 25/12/2026, sem mudar o desenho.
import { agenteAceitaModalidade, type ModalidadeDebito } from "@/lib/tef-client";
import { BotaoAcao } from "@/components/enviar";
import { BANDEIRAS, contaDoSemConta, horaCurta, nomeTef, type ColabMini, type FormaSendoLancada, type Pagamento } from "@/components/caixa/usar-forma";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const cent = (n: number) => Math.round(n * 100) / 100;

/** Pagamentos do pinpad que ficaram sem conta (BUG-001) e o recado da guarda. */
export function SemContaNaMaquininha({ f }: { f: FormaSendoLancada }) {
  const { recadoGuarda, semContaFora, usarSemConta, resolverSemConta, tefEtapa, avisoSemConta } = f;
  return (
    <>
      {recadoGuarda && <p className="rounded-controle bg-destaque px-3 py-2 text-sm text-texto">{recadoGuarda}</p>}
      {semContaFora.length > 0 && (
        <div className="rounded-cartao bg-destaque p-3">
          <p className="text-sm font-bold text-texto">Recebido na maquininha sem conta</p>
          <p className="mt-0.5 text-xs text-texto-suave">
            O cliente pagou, mas a venda não foi lançada. Se for desta conta, use aqui. Se não for de nenhuma, cancele em Cartões (TEF) pra devolver.
          </p>
          <ul className="mt-2 space-y-1.5">
            {semContaFora.map((sc) => (
              <li key={sc.id} className="flex flex-wrap items-center gap-2 rounded-controle bg-painel-cartao px-3 py-2">
                <span className="min-w-0 flex-1 text-sm text-texto">
                  <span className="font-semibold">{nomeTef(sc.tef.tipo)}</span> · {horaCurta(sc.criadoEm)}
                  {sc.tef.nsu ? <span className="text-texto-fraco"> · NSU {sc.tef.nsu}</span> : null}
                  {contaDoSemConta(sc) && <span className="block text-xs font-semibold text-texto">Cobrado na {contaDoSemConta(sc)}</span>}
                  {sc.motivo && <span className="block truncate text-mini text-texto-fraco" title={sc.motivo}>{sc.motivo.split(" · ")[0]}</span>}
                </span>
                <span className="font-numero font-semibold tabular-nums text-texto">{brl(sc.valor)}</span>
                <button type="button" onClick={() => usarSemConta(sc)} disabled={!!tefEtapa} className="btn-principal !min-h-11 px-4 text-sm">
                  Usar nesta conta
                </button>
                <BotaoAcao aoClicar={() => resolverSemConta(sc)} disabled={!!tefEtapa} className="btn-secundario !min-h-11 px-4 text-sm">
                  Já resolvido
                </BotaoAcao>
              </li>
            ))}
          </ul>
          {avisoSemConta && <p role="status" className="mt-2 text-sm font-medium text-urgente-texto">{avisoSemConta}</p>}
        </div>
      )}
    </>
  );
}

/** O que já entrou nesta conta, com o ✕ de tirar. */
export function PagamentosLancados({ pagos, onRemover }: { pagos: Pagamento[]; onRemover: (uid: string) => void }) {
  return (
    <>
      {pagos.length > 0 && (
        <ul className="space-y-1">
          {pagos.map((p) => (
            <li key={p.uid} className="flex items-center gap-2 rounded-controle bg-superficie-suave px-2.5 py-1.5 text-sm">
              <span className="min-w-0 flex-1 truncate text-texto-suave">
                {p.forma}
                {p.bandeira ? <span className="text-texto-fraco"> · {p.bandeira}</span> : null}
                {p.tef ? <span className="ml-1 rounded bg-ok-fundo px-1 text-mini font-semibold text-ok-texto">TEF · NSU {p.tef.nsu ?? "—"}</span> : null}
                {p.observacao ? <span className="block truncate text-mini text-texto-fraco">{p.observacao}</span> : null}
              </span>
              <span className="font-semibold tabular-nums text-texto">{brl(p.valor)}</span>
              <button aria-label="Tirar este pagamento" onClick={() => onRemover(p.uid)} title="Tirar este pagamento" className="btn-icone btn-perigo">✕</button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** Parcelas do crédito e tipo do débito (Banricompras), quando passa no pinpad. */
export function OpcoesDoPinpad({ f }: { f: FormaSendoLancada }) {
  const { T, forma, parcelas, setParcelas, modDebito, setModDebito, aplica, tef } = f;
  if (!forma) return null;
  return (
    <>
      {T.tef(forma) === "credito" && (
        <div className="mb-2 flex items-center gap-2">
          <label className="text-xs font-semibold text-ok-texto">Parcelas</label>
          <select
            value={parcelas}
            onChange={(e) => setParcelas(Number(e.target.value))}
            className="rounded-controle border border-ok-texto/40 bg-painel-cartao px-2 py-1.5 text-sm text-texto"
          >
            {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => (
              <option key={n} value={n}>{n === 1 ? "à vista" : `${n}x de ${brl(cent(aplica / n))}`}</option>
            ))}
          </select>
          {parcelas > 1 && <span className="text-mini text-ok-texto">parcelado pela loja (sem juros)</span>}
        </div>
      )}
      {T.tef(forma) === "debito" && agenteAceitaModalidade(tef?.versao) && (
        <div className="mb-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {([["avista", "À vista"], ["predatado", "Pré-datado"], ["parcelado", "Parcelado"]] as [ModalidadeDebito, string][]).map(([m, rot]) => (
              <button key={m} type="button" onClick={() => { setModDebito(m); setParcelas(m === "parcelado" ? 2 : 1); }} aria-pressed={modDebito === m}
                className="filtro">
                {rot}
              </button>
            ))}
            {modDebito === "parcelado" && (
              <select value={parcelas} onChange={(e) => setParcelas(Number(e.target.value))} className="rounded-controle border border-ok-texto/40 bg-painel-cartao px-2 py-1.5 text-sm text-texto">
                {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((n) => <option key={n} value={n}>{`${n}x de ${brl(cent(aplica / n))}`}</option>)}
              </select>
            )}
          </div>
          {modDebito !== "avista" && (
            <p className="mt-1 text-mini text-ok-texto">
              Só cartão <b>Banrisul (Banricompras)</b>.{modDebito === "predatado" ? " A data (ex.: 30 dias) o gerenciador pede na tela dele." : ""}
            </p>
          )}
        </div>
      )}
    </>
  );
}

/** Maquininha avulsa: a bandeira é escolhida à mão. */
export function BandeiraNaMao({ f }: { f: FormaSendoLancada }) {
  const { T, forma, bandeira, setBandeira, setAviso, tefAplica } = f;
  if (!forma) return null;
  return (
    <>
      {T.cartao(forma) && !tefAplica(forma) && (
        <div className="mt-3">
          <p className="mb-1 text-mini text-texto-fraco">Bandeira</p>
          <div className="flex flex-wrap gap-1.5">
            {BANDEIRAS.map((b) => (
              <button
                key={b.nome}
                onClick={() => { setBandeira(b.nome); setAviso(null); }}
                className={`rounded-controle px-2.5 py-1.5 text-xs font-semibold ${
                  bandeira === b.nome
                    ? "bg-orange-500 text-marca-sobre-primaria"
                    : "border border-borda-forte text-texto-suave hover:border-orange-500  "
                }`}
              >
                <span className="mr-1 opacity-60">{b.tecla}</span>{b.nome}
              </button>
            ))}
          </div>
          <p className="mt-1 text-mini text-texto-fraco">Número da autorização e NSU vão vir sozinhos quando a maquininha for integrada.</p>
        </div>
      )}
    </>
  );
}

/** Saldo cliente: quanto já deve e se passa do limite. */
export function ResumoDoFiado({ f, fiado }: { f: FormaSendoLancada; fiado?: { nome: string; saldo: number; limite: number | null } | null }) {
  const { T, forma, aplica, fiadoEstoura } = f;
  if (!forma) return null;
  return (
    <>
      {T.fiado(forma) && (
        <div className="mt-3 rounded-controle bg-superficie-suave p-2 text-xs">
          {fiado ? (
            <>
              <p className="text-texto-suave">
                <b>{fiado.nome}</b> · já deve {brl(fiado.saldo)}
                {fiado.limite != null ? ` · limite ${brl(fiado.limite)}` : " · sem limite"}
              </p>
              {fiado.limite != null && (
                <p className={fiadoEstoura ? "mt-0.5 font-semibold text-urgente-texto" : "mt-0.5 text-texto-suave"}>
                  Com esta conta ficaria {brl(cent(fiado.saldo + aplica))}
                  {fiadoEstoura ? " — passa do limite." : "."}
                </p>
              )}
            </>
          ) : (
            <p className="text-aviso-texto">Vincule o cliente lá em cima pra usar o Saldo cliente.</p>
          )}
        </div>
      )}
    </>
  );
}

/** Compra da equipe: de quem é a conta. */
export function QualFuncionario({ f, colaboradores }: { f: FormaSendoLancada; colaboradores: ColabMini[] }) {
  const { T, forma, colabId, setColabId, buscaColab, setBuscaColab } = f;
  if (!forma) return null;
  return (
    <>
      {T.equipe(forma) && (
        <div className="mt-3 rounded-controle bg-superficie-suave p-2">
          <p className="mb-1 text-mini text-texto-fraco">Funcionário</p>
          {colaboradores.length === 0 ? (
            <p className="text-xs text-aviso-texto">Nenhum funcionário ativo cadastrado.</p>
          ) : (
            <>
              <input aria-label="Buscar pelo nome"
                value={buscaColab}
                onChange={(e) => setBuscaColab(e.target.value)}
                placeholder="Buscar pelo nome…"
                className="mb-1.5 w-full rounded-controle border border-borda-forte bg-painel-cartao px-2 py-1.5 text-sm text-texto focus:border-orange-500"
              />
              <div className="max-h-36 overflow-y-auto rounded-controle border border-borda">
                {colaboradores
                  .filter((c) => !buscaColab.trim() || c.nome.toLowerCase().includes(buscaColab.trim().toLowerCase()))
                  .slice(0, 40)
                  .map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setColabId(c.id === colabId ? "" : c.id)}
                      className={`flex min-h-11 w-full items-center justify-between px-2 py-1.5 text-left text-sm ${c.id === colabId ? "bg-orange-500 text-marca-sobre-primaria" : "hover:bg-superficie-suave "}`}
                    >
                      <span>{c.nome}</span>
                      <span className={`text-xs ${c.id === colabId ? "text-marca-sobre-primaria" : "text-texto-fraco"}`}>
                        {c.aberto > 0 ? `já deve ${brl(c.aberto)}` : "em dia"}
                      </span>
                    </button>
                  ))}
              </div>
              <p className="mt-1 text-mini text-texto-suave">Vai pra conta da pessoa em Compras internas, pra descontar depois.</p>
            </>
          )}
        </div>
      )}
    </>
  );
}
