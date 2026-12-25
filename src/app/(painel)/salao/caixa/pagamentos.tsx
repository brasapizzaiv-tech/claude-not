"use client";

// Painel de pagamento do caixa, no formato que o Rafael já conhecia do Consumer:
// a conta aceita VÁRIOS pagamentos até "Falta pagar" zerar; cada forma tem uma
// tecla de atalho; ao escolher a forma abre um passo com o valor já selecionado,
// botão de "auto preencher o que falta", cédulas (Shift soma), observação e,
// no cartão, a bandeira. Enter salva, Esc volta.
//
// A lógica mora em src/components/caixa/usar-forma.ts; aqui é só o desenho.
import type { FormaOpcao } from "@/lib/formas-pagamento";
import { Icone } from "@/components/icone";
import { CampoVale } from "@/components/campo-vale";
import { CEDULAS, useForma, type ColabMini, type Pagamento } from "@/components/caixa/usar-forma";
import { BandeiraNaMao, OpcoesDoPinpad, PagamentosLancados, QualFuncionario, ResumoDoFiado, SemContaNaMaquininha } from "@/components/caixa/pecas-forma";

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
  const f = useForma({
    formas, total, pagos, onAdicionar, onRemover, onTefConfirmado, ativo, fiado, colaboradores, fatorDinheiro, fatorDaForma, conta, onOcupado, comSemConta,
  });
  const {
    T, forma, valor, setValor, bandeira, setBandeira, obs, setObs, vale, setVale, valeSemCodigo, setValeSemCodigo, aviso, setAviso, parcelas,
    modDebito, campoRef, tef, tefEtapa, somaPagos, falta, fatorDe, faltaNo, trocoTotal, abrir, fechar, aplica, troco, tefAplica, passarNoCartao,
    salvar, cedula,
  } = f;

  const btn = "rounded-cartao border px-3 py-2 text-sm font-semibold transition";
  const campo = "campo w-full";

  return (
    <div className="space-y-3">
      <SemContaNaMaquininha f={f} />

      <PagamentosLancados pagos={pagos} onRemover={onRemover} />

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
              {formas.map(({ nome }) => {
                const k = T.atalho(nome);
                return (
                  <button
                    key={nome}
                    onClick={() => abrir(nome)}
                    disabled={!ativo}
                    className={`${btn} flex items-center gap-2 border-borda-forte text-left text-texto-suave hover:border-orange-500 hover:bg-orange-500/5 disabled:opacity-40`}
                  >
                    <span className="flex h-4 items-center"><Icone nome={T.icone(nome)} tamanho={15} /></span>
                    <span className="min-w-0 flex-1 truncate">
                      <span className="rounded bg-superficie-suave px-1 text-mini font-bold text-texto-suave">{k}</span>{" "}
                      {nome}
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
                  <OpcoesDoPinpad f={f} />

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

          <BandeiraNaMao f={f} />

          <ResumoDoFiado f={f} fiado={fiado} />

          <QualFuncionario f={f} colaboradores={colaboradores} />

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
