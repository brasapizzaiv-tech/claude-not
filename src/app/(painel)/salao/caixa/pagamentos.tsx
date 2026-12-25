"use client";

// Painel de pagamento do caixa, no formato que o Rafael já conhecia do Consumer:
// a conta aceita VÁRIOS pagamentos até "Falta pagar" zerar; cada forma tem uma
// tecla de atalho; ao escolher a forma abre um passo com o valor já selecionado,
// botão de "auto preencher o que falta", cédulas (Shift soma), observação e,
// no cartão, a bandeira. Enter salva, Esc volta.
//
// A lógica mora em src/components/caixa/usar-forma.ts; aqui é só o desenho.
import { agenteAceitaModalidade, type ModalidadeDebito } from "@/lib/tef-client";
import { BotaoAcao } from "@/components/enviar";
import type { FormaOpcao } from "@/lib/formas-pagamento";
import { Icone } from "@/components/icone";
import { CampoVale } from "@/components/campo-vale";
import { BANDEIRAS, CEDULAS, contaDoSemConta, horaCurta, nomeTef, useForma, type ColabMini, type Pagamento } from "@/components/caixa/usar-forma";

export type { ColabMini, Pagamento } from "@/components/caixa/usar-forma";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const cent = (n: number) => Math.round(n * 100) / 100;
export function PainelPagamentos({
  formas,
  total,
  pagos,
  onAdicionar,
  onRemover,
  onTefConfirmado,
  ativo,
  fiado,
  qrPix,
  colaboradores = [],
  fatorDinheiro = 1,
  fatorDaForma,
  conta = "",
  onOcupado,
  comSemConta = false,
}: {
  formas: FormaOpcao[];
  total: number;
  pagos: Pagamento[];
  /** false = a tela que ia receber não existe mais (o caixa saiu): o pinpad
   *  aprovado depois disso vai pra "Recebido sem conta" em vez de sumir. */
  onAdicionar: (p: Pagamento) => boolean | void;
  onRemover: (uid: string) => void;
  // Um cartão já lançado foi confirmado (CNF) no pinpad antes de passar o
  // próximo — o dono da lista marca `tef.confirmado` nele.
  onTefConfirmado?: (uid: string) => void;
  ativo: boolean; // a tela está pronta pra receber (tem itens)
  fiado?: { nome: string; saldo: number; limite: number | null } | null;
  qrPix?: (valor: number, aoPagar: () => void) => React.ReactNode;
  colaboradores?: ColabMini[];
  /** Desconto do dinheiro (5% só no consumo, nunca nos 10%): o que falta, se
   *  for pago em dinheiro, é o "falta" × este fator. 1 = sem desconto. */
  fatorDinheiro?: number;
  /** Desconto que depende da forma (funcionário: 30% dinheiro, 20% cartão/Pix): o
   *  que falta, pago nesta forma, é o "falta" × este fator. Quando vem, vale no
   *  lugar do fatorDinheiro (que fica só pra dica "no dinheiro"). */
  fatorDaForma?: (forma: string) => number;
  /** De que conta é (ex.: "Comandas #238, #239"): vai junto se o pagamento ficar sem conta. */
  conta?: string;
  /** O pinpad está esperando o cliente: o dono da tela trava a saída. */
  onOcupado?: (ocupado: boolean) => void;
  /** Mostra os pagamentos do pinpad que ficaram sem conta, pra usar nesta. */
  comSemConta?: boolean;
}) {
  const {
    T, forma, valor, setValor, bandeira, setBandeira, obs, setObs, colabId, setColabId, buscaColab, setBuscaColab, vale, setVale,
    valeSemCodigo, setValeSemCodigo, aviso, setAviso, parcelas, setParcelas, modDebito, setModDebito, campoRef, tef, tefEtapa,
    recadoGuarda, avisoSemConta, semContaFora, somaPagos, falta, fatorDe, faltaNo, trocoTotal, abrir, fechar, aplica, troco,
    fiadoEstoura, tefAplica, passarNoCartao, usarSemConta, resolverSemConta, salvar, cedula,
  } = useForma({
    formas, total, pagos, onAdicionar, onRemover, onTefConfirmado, ativo, fiado, colaboradores, fatorDinheiro, fatorDaForma, conta, onOcupado, comSemConta,
  });

  const btn = "rounded-cartao border px-3 py-2 text-sm font-semibold transition";
  const campo = "campo w-full";

  return (
    <div className="space-y-3">
      {/* ---------- recebido na maquininha sem conta (BUG-001) ---------- */}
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

      {/* ---------- pagamentos já lançados ---------- */}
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

      {/* ---------- total pago / falta pagar ---------- */}
      <div className="grid grid-cols-2 gap-2 cartao p-2.5">
        <div>
          <p className="text-mini text-texto-fraco">Total pago</p>
          <p className="text-xl font-black tabular-nums text-texto">{brl(somaPagos)}</p>
        </div>
        <div className="text-right">
          <p className="text-mini text-texto-fraco">{falta > 0.005 ? "Falta pagar" : "Fechou"}</p>
          <p className={`text-xl font-black tabular-nums ${falta > 0.005 ? "text-aviso-texto" : "text-ok-texto"}`}>
            {falta > 0.005 ? brl(falta) : "✓"}
          </p>
          {falta > 0.005 && fatorDinheiro < 0.9999 && (
            <p className="text-mini text-texto-suave">no dinheiro: <b className="text-texto">{brl(cent(falta * fatorDinheiro))}</b></p>
          )}
        </div>
        {trocoTotal > 0.005 && (
          <p className="col-span-2 text-right text-sm font-semibold text-ok-texto">Troco: {brl(trocoTotal)}</p>
        )}
      </div>

      {/* ---------- escolher a forma ---------- */}
      {!forma ? (
        falta > 0.005 && (
          <div>
            <p className="mb-1.5 text-mini text-texto-fraco">Adicionar pagamento</p>
            <div className="grid grid-cols-2 gap-2">
              {formas.map(({ nome: f }) => {
                const k = T.atalho(f);
                return (
                  <button
                    key={f}
                    onClick={() => abrir(f)}
                    disabled={!ativo}
                    className={`${btn} flex items-center gap-2 border-borda-forte text-left text-texto-suave hover:border-orange-500 hover:bg-orange-500/5 disabled:opacity-40`}
                  >
                    <span className="flex h-4 items-center"><Icone nome={T.icone(f)} tamanho={15} /></span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="rounded bg-superficie-suave px-1 text-mini font-bold text-texto-suave">{k}</span>{" "}
                      {f}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 text-mini text-texto-fraco">Aperte a letra do atalho pra lançar direto.</p>
          </div>
        )
      ) : (
        /* ---------- passo da forma escolhida ---------- */
        <div className="rounded-cartao border-2 border-orange-500 p-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="flex items-center gap-1.5 font-bold text-texto">
              <Icone nome={T.icone(forma)} tamanho={16} /> {forma}
            </p>
            <button onClick={fechar} className="btn-mini">Voltar (Esc)</button>
          </div>

          <input
            ref={campoRef}
            inputMode="decimal"
            value={valor}
            onChange={(e) => { setValor(e.target.value); setAviso(null); }}
            onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); if (tefAplica(forma)) passarNoCartao(); else salvar(); } }}
            disabled={!!tefEtapa}
            className={`${campo} text-center text-3xl font-black tabular-nums`}
          />

          <button
            onClick={() => cedula(faltaNo(forma), false)}
            className="btn-mini mt-2 w-full"
          >
            <b>{brl(faltaNo(forma))}</b> <span className="text-texto-fraco">(faltando{fatorDe(forma) < 0.9999 ? ", já com o desconto" : ""})</span>
          </button>

          {T.dinheiro(forma) && (
            <>
              <div className="mt-2 grid grid-cols-3 gap-1.5">
                {CEDULAS.map((c) => (
                  <button
                    key={c}
                    onClick={(e) => cedula(c, e.shiftKey)}
                    className="rounded-controle border border-borda-forte py-2 text-sm font-semibold tabular-nums text-texto-suave hover:border-orange-500"
                  >
                    {brl(c)}
                  </button>
                ))}
              </div>
              <p className="mt-1 text-mini text-texto-fraco">Clique para preencher. Segure Shift para somar.</p>
              {troco > 0.005 && <p className="mt-1 text-right text-sm font-bold text-ok-texto">Troco: {brl(troco)}</p>}
            </>
          )}

          {tefAplica(forma) && (
            <div className="mt-3 rounded-cartao border border-ok-texto/40 bg-ok-fundo p-3">
              {tefEtapa ? (
                <div className="text-center">
                  <p className="text-base font-bold text-ok-texto">
                    {tefEtapa === "enviando" ? "Enviando pro pinpad…" : T.tef(forma) === "pix" ? "Aguardando o Pix no pinpad…" : "Aguardando o cartão no pinpad…"}
                  </p>
                  <p className="mt-1 text-xs text-ok-texto/80">
                    {T.tef(forma) === "pix"
                      ? "O cliente lê o QR da maquininha com o app do banco. Assim que pagar, entra sozinho. Pra desistir, cancele no pinpad."
                      : "O cliente insere ou aproxima o cartão e digita a senha. Pra desistir, cancele no pinpad."}
                  </p>
                </div>
              ) : (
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
                  <button
                    onClick={passarNoCartao}
                    className="btn-principal w-full"
                  >
                    {T.tef(forma) === "pix"
                      ? <><Icone nome="rapido" tamanho={15} className="mr-1.5" /> Mostrar QR na maquininha · {brl(cent(aplica))}</>
                      : <><Icone nome="cartao" tamanho={15} className="mr-1.5" /> Passar no cartão · {brl(cent(aplica))}{parcelas > 1 && (T.tef(forma) === "credito" || modDebito === "parcelado") ? ` em ${parcelas}x` : ""}{T.tef(forma) === "debito" && modDebito === "predatado" ? " pré-datado" : ""}</>}
                    <span className="ml-2 rounded border border-current px-1.5 py-0.5 text-mini font-semibold">Enter</span>
                  </button>
                  <p className="mt-1.5 text-center text-mini text-ok-texto">
                    Pinpad {tef?.terminal}{tef?.gerenciador ? "" : " · gerenciador de TEF não encontrado neste PC"}. Bandeira, NSU e autorização vêm sozinhos.
                  </p>
                </>
              )}
            </div>
          )}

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

          {T.pix(forma) && qrPix && aplica > 0.005 && (
            <div className="mt-3">{qrPix(cent(aplica), salvar)}</div>
          )}

          {T.tipo(forma) === "vale_presente" && (
            <CampoVale
              vale={vale}
              // Vale de valor: já preenche o que dá pra usar. Vale de item: o caixa
              // digita quanto o item custa nesta conta (campo fica vazio de propósito).
              onVale={(v) => { setVale(v); if (v) setValor(v.item ? "" : cent(Math.min(falta, v.saldo)).toFixed(2).replace(".", ",")); }}
              semCodigo={valeSemCodigo}
              onSemCodigo={setValeSemCodigo}
              campoCls={campo}
            />
          )}
          {T.semDinheiro(forma) && (
            <p className="mt-3 rounded-controle bg-aviso-fundo px-3 py-2 text-xs text-aviso-texto">
              Fecha a conta sem entrar dinheiro: não conta no caixa nem no faturamento e não sai nota. Fica no relatório de cortesias e vales.
            </p>
          )}
          <label className="mt-3 block text-mini text-texto-fraco">
            {T.codigo(forma) ? `${T.codigo(forma)} (obrigatório)` : T.semDinheiro(forma) && !(T.tipo(forma) === "vale_presente" && !valeSemCodigo) ? "Motivo (obrigatório)" : "Observação"}
            <input
              value={obs}
              onChange={(e) => setObs(e.target.value.slice(0, 200))}
              onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); salvar(); } }}
              placeholder={T.codigo(forma) ? "digite o código" : T.semDinheiro(forma) && !(T.tipo(forma) === "vale_presente" && !valeSemCodigo) ? (T.tipo(forma) === "cortesia" ? "ex.: aniversário do cliente, cortesia da casa" : "ex.: vale nº 123, presente do João") : "opcional"}
              className={`${campo} mt-1 normal-case`}
            />
          </label>

          {aviso && <p role="status" className="mt-2 text-sm font-medium text-urgente-texto">{aviso}</p>}

          <div className="mt-3 flex gap-2">
            <button onClick={fechar} disabled={!!tefEtapa} className={`${btn} flex-1 border-borda-forte text-texto-suave disabled:opacity-40`}>
              Voltar
            </button>
            {tefAplica(forma) ? (
              <button
                onClick={() => { if (!bandeira) setBandeira("Outra"); salvar(); }}
                disabled={!!tefEtapa}
                title="Usou a maquininha avulsa? Lança sem passar no pinpad."
                className={`${btn} flex-[2] border-borda-forte text-texto-suave disabled:opacity-40 `}
              >
                Lançar sem passar no pinpad
              </button>
            ) : (
              <button
                onClick={salvar}
                className="btn-principal flex-[2]"
              >
                ✓ Salvar {aplica > 0.005 ? brl(cent(aplica)) : ""}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
