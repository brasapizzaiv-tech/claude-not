"use client";

// Coluna da direita do caixa (cartão de foco): total, forma, dinheiro com troco,
// nota e UM botão que muda conforme a forma. As contas e o pinpad moram em
// src/components/caixa (usar-pagamento e usar-forma).
import { Icone } from "@/components/icone";
import { CampoVale } from "@/components/campo-vale";
import { PixQr } from "@/components/pix-qr";
import { BandeiraNaMao, OpcoesDoPinpad, PagamentosLancados, QualFuncionario, ResumoDoFiado, SemContaNaMaquininha } from "@/components/caixa/pecas-forma";
import type { ColabMini, FormaSendoLancada } from "@/components/caixa/usar-forma";
import type { PagamentoDaConta } from "@/components/caixa/usar-pagamento";
import type { FormaOpcao } from "@/lib/formas-pagamento";
import { redondosAcima, type NotaEscolha } from "@/lib/caixa-novo";
import { rotuloConvenio } from "@/lib/convenios";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const emTexto = (n: number) => n.toFixed(2).replace(".", ",");
const redondo = (n: number) => `R$ ${n.toLocaleString("pt-BR")}`;

const NOME_NOTA: Record<NotaEscolha, string> = { auto: "Automática", sem: "Sem nota", semcpf: "Sem CPF", cpf: "Com CPF" };

export type EstadoNota = {
  opcoes: NotaEscolha[]; escolhida: NotaEscolha | null; escolher: (n: NotaEscolha) => void;
  doc: string; setDoc: (v: string) => void; papel: boolean; setPapel: (v: boolean) => void;
  /** O que ainda falta escolher ("Escolha a nota fiscal"), ou null. */
  falta: string | null;
};
export type AcaoPrincipal = { rotulo: string; fazer: () => void; bloqueada: boolean };

export function Pagamento({ p, f, aVista, outras, verOutras, setVerOutras, dividindo, setDividindo, outro, setOutro, aoDigitarValor, trocarForma, nota, acao, travado, pixAberto, setPixAberto, pixDescricao, colaboradores, fiado, servPercent, comServico, aoVoltar, verObs, setVerObs }: {
  p: PagamentoDaConta;
  f: FormaSendoLancada;
  aVista: FormaOpcao[];
  outras: FormaOpcao[];
  verOutras: boolean;
  setVerOutras: (v: boolean) => void;
  /** Duas ou mais formas: mostra o valor desta e o que já entrou. */
  dividindo: boolean;
  setDividindo: (v: boolean) => void;
  /** Dinheiro: digitando quanto o cliente entregou. */
  outro: boolean;
  setOutro: (v: boolean) => void;
  aoDigitarValor: (v: string) => void;
  trocarForma: (nome: string) => void;
  nota: EstadoNota;
  acao: AcaoPrincipal;
  travado: boolean;
  pixAberto: boolean;
  setPixAberto: (v: boolean) => void;
  pixDescricao: string;
  colaboradores: ColabMini[];
  fiado: { nome: string; saldo: number; limite: number | null } | null;
  servPercent: number;
  comServico: boolean;
  aoVoltar: () => void;
  verObs: boolean;
  setVerObs: (v: boolean) => void;
}) {
  const { T, forma, valor, troco, aplica, tefEtapa, falta, faltaNo, campoRef, salvar, setValeSemCodigo, setObs, setAviso, setVale } = f;
  const { c, pagos, acr, convenio } = p;
  const total = forma && pagos.length === 0 && !dividindo ? faltaNo(forma) : c.total;
  const lancando = pagos.length > 0 || dividindo;
  const obsNota = [
    c.desc > 0.005 && `${convenio ? rotuloConvenio(convenio) : "desconto"} de ${brl(c.desc)}`,
    forma && T.dinheiro(forma) && total < c.total - 0.005 && !p.funcLigado && `5% de desconto no dinheiro: ${brl(c.total - total)}`,
    c.descDinheiro > 0.005 && `5% no dinheiro: ${brl(c.descDinheiro)}`,
    p.funcLigado && (forma ? "desconto de funcionário" : "o desconto de funcionário entra quando escolher a forma"),
    acr > 0.005 && `acréscimo de ${brl(acr)}`,
    servPercent > 0 && (comServico ? `serviço de ${servPercent}% incluso` : `sem os ${servPercent}% de serviço`),
  ].filter(Boolean).join(" · ");

  const chip = (ativo: boolean) => `flex min-h-11 min-w-0 items-center justify-center rounded-controle px-1.5 text-center text-sm font-semibold leading-tight disabled:opacity-45 ${ativo ? "bg-painel-foco-texto text-painel-foco-fundo" : "border border-painel-foco-linha text-painel-foco-texto hover:bg-painel-foco-texto/10"}`;
  const botaoForma = (o: FormaOpcao) => {
    const ativo = forma === o.nome;
    return (
      <button key={o.nome} type="button" aria-pressed={ativo} onClick={() => trocarForma(o.nome)} disabled={travado || !!p.proc}
        className={`flex min-h-[54px] items-center gap-2 rounded-controle px-3 text-left text-sm font-semibold leading-tight disabled:opacity-45 baixa:min-h-11 baixa:px-2 ${ativo ? "bg-painel-foco-texto text-painel-foco-fundo" : "border border-painel-foco-linha text-painel-foco-texto hover:bg-painel-foco-texto/10"}`}>
        <span className="min-w-0 flex-1">{o.nome}</span>
        <kbd className={`shrink-0 rounded px-1.5 py-0.5 font-numero text-xs ${ativo ? "bg-painel-foco-fundo/15" : "bg-painel-foco-texto/10"}`}>{T.atalho(o.nome)}</kbd>
      </button>
    );
  };
  const redondos = forma && T.dinheiro(forma) ? redondosAcima(faltaNo(forma)) : [];
  const certo = forma ? emTexto(faltaNo(forma)) : "";
  const comPinpad = f.tefAplica(forma);
  const ehVale = !!forma && T.tipo(forma) === "vale_presente";
  const pedeMotivo = !!forma && T.semDinheiro(forma) && !(ehVale && !f.valeSemCodigo);
  const pedeCodigo = forma ? T.codigo(forma) : null;
  const mostraObs = !!forma && (pedeMotivo || !!pedeCodigo || verObs);
  const daOutras = !!forma && outras.some((o) => o.nome === forma);

  return (
    <div className="flex min-h-0 flex-1 flex-col" style={{ "--foco": "var(--painel-foco-texto)" } as React.CSSProperties}>
      <div className="-mx-1 min-h-0 flex-1 overflow-y-auto px-1">
        <div className="flex items-center justify-between gap-2">
          <p className="rotulo !text-painel-foco-rotulo">{lancando ? "Total da conta" : "Total a receber"}</p>
          {forma && !mostraObs && !travado && <button type="button" onClick={() => setVerObs(true)} className="-my-3.5 ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-controle px-2 text-sm font-semibold text-painel-foco-suave hover:bg-painel-foco-texto/10"><Icone nome="editar" tamanho={14} /> Observação</button>}
          <button type="button" onClick={aoVoltar} disabled={travado} className="btn-foco !min-h-11 !px-3 text-sm lg:hidden"><Icone nome="voltar" tamanho={15} /> Consumo</button>
        </div>
        <p className="numero-grande text-[48px] baixa:text-[36px]">{brl(total)}</p>
        {obsNota && <p className="mt-1 text-sm text-painel-foco-suave baixa:text-xs">{obsNota.charAt(0).toUpperCase() + obsNota.slice(1)}</p>}

        {(f.recadoGuarda || f.semContaFora.length > 0) && <div className="bloco-painel mt-3 space-y-2"><SemContaNaMaquininha f={f} /></div>}
        {p.msg && <p role="alert" className="mt-3 rounded-controle bg-aviso-fundo px-3 py-2 text-sm font-medium text-aviso-texto">{p.msg}</p>}
        {p.descontoDemais && <p role="alert" className="mt-3 rounded-controle bg-aviso-fundo px-3 py-2 text-sm text-aviso-texto">O desconto zerou a conta. Se é por conta da casa, use a forma Cortesia (ela pede o motivo).</p>}
        {p.zerouComPagamento && <p role="alert" className="mt-3 rounded-controle bg-aviso-fundo px-3 py-2 text-sm text-aviso-texto">A conta zerou e ainda tem pagamento lançado: tire o pagamento (✕).</p>}

        {pagos.length > 0 && (
          <div className="bloco-painel mt-3 space-y-2">
            <PagamentosLancados pagos={pagos} onRemover={p.tirarPagamento} />
            <p className="flex items-center justify-between text-sm font-semibold text-texto"><span>{falta > 0.005 ? "Falta receber" : "Conta completa"}</span><span className="font-numero text-lg font-bold">{falta > 0.005 ? brl(falta) : "✓"}</span></p>
          </div>
        )}

        {/* ---------- formas ---------- */}
        {(falta > 0.005 || pagos.length === 0) && (
          <div role="group" aria-label="Forma de pagamento" className="mt-4 baixa:mt-3">
            {verOutras ? (
              <>
                <div className="grid grid-cols-2 gap-2">
                  {outras.map(botaoForma)}
                  <button type="button" aria-pressed={dividindo} onClick={() => { setDividindo(!dividindo); setVerOutras(false); }} disabled={travado || pagos.length > 0} className={`${chip(dividindo)} !min-h-[54px] baixa:!min-h-11`}>Duas ou mais formas</button>
                </div>
                <button type="button" onClick={() => setVerOutras(false)} className="btn-foco mt-2 w-full text-sm"><Icone nome="voltar" tamanho={15} /> Voltar às formas mais usadas</button>
              </>
            ) : (
              <div className="grid grid-cols-2 gap-2 baixa:grid-cols-3">
                {aVista.map(botaoForma)}
                <button type="button" aria-expanded={false} onClick={() => setVerOutras(true)} disabled={travado || !!p.proc} className={`${chip(daOutras)} !min-h-[54px] !justify-start !px-3 baixa:!min-h-11 baixa:!px-2`}>
                  <span className="truncate">{daOutras ? forma : dividindo ? "Outras · 2 formas" : "Outras"}</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* ---------- o que esta forma precisa ---------- */}
        {forma && (falta > 0.005) && (
          <div className="mt-3 space-y-3 baixa:mt-2 baixa:space-y-2">
            {lancando && !T.dinheiro(forma) && (
              <label className="flex items-center justify-between gap-3 text-sm font-semibold">
                Quanto em {forma}?
                <input ref={campoRef} inputMode="decimal" value={valor} disabled={travado} onChange={(e) => aoDigitarValor(e.target.value)} className="campo w-36 text-right font-numero !text-lg font-bold" />
              </label>
            )}
            {T.dinheiro(forma) && (
              <div className="rounded-controle bg-painel-foco-texto/10 p-3">
                <p className="text-sm text-painel-foco-suave">O cliente entregou</p>
                <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                  <button type="button" aria-pressed={!outro && valor === certo} onClick={() => { setOutro(false); aoDigitarValor(certo); }} className={chip(!outro && valor === certo)}>Certo</button>
                  {redondos.map((v) => (
                    <button key={v} type="button" aria-pressed={!outro && valor === emTexto(v)} onClick={() => { setOutro(false); aoDigitarValor(emTexto(v)); }} className={chip(!outro && valor === emTexto(v))}>{redondo(v)}</button>
                  ))}
                  <button type="button" aria-pressed={outro} onClick={() => { setOutro(true); aoDigitarValor(""); setTimeout(() => campoRef.current?.focus(), 0); }} className={chip(outro)}>Outro</button>
                </div>
                {(outro || lancando) && (
                  <input ref={campoRef} aria-label="Quanto o cliente entregou, em reais" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => { setOutro(true); aoDigitarValor(e.target.value); }} className="campo mt-2 w-full text-right font-numero !text-xl font-bold" />
                )}
                <p className="mt-2 flex items-baseline justify-between baixa:mt-1">
                  <span className="text-sm text-painel-foco-suave">{aplica < faltaNo(forma) - 0.005 && aplica > 0 ? "Ainda falta" : "Troco"}</span>
                  <span aria-live="polite" className={`numero-grande text-[34px] baixa:text-[28px] ${aplica < faltaNo(forma) - 0.005 && aplica > 0 ? "" : "text-[color:var(--painel-foco-ok)]"}`}>{brl(aplica < faltaNo(forma) - 0.005 && aplica > 0 ? faltaNo(forma) - aplica : troco)}</span>
                </p>
              </div>
            )}

            {comPinpad && (tefEtapa ? (
              <div role="status" className="rounded-controle bg-painel-foco-texto/10 p-4 text-center">
                <p className="font-numero text-lg font-bold">{tefEtapa === "enviando" ? "Enviando para o pinpad…" : T.tef(forma) === "pix" ? "Aguardando o Pix no pinpad…" : "Aguardando o cartão no pinpad…"}</p>
                <p className="mt-1 text-sm text-painel-foco-suave">{T.tef(forma) === "pix" ? "O cliente lê o QR da maquininha. Pagou, a conta fecha sozinha." : "O cliente aproxima ou insere o cartão. Aprovou, a conta fecha sozinha."} Pra desistir, cancele no pinpad.</p>
              </div>
            ) : (
              <>
                {["credito", "debito"].includes(T.tef(forma) ?? "") && <div className="bloco-painel [&>*]:!mb-0"><OpcoesDoPinpad f={f} /></div>}
                {f.tef && !f.tef.gerenciador && <p className="text-sm text-painel-foco-suave">O gerenciador de TEF não foi encontrado neste computador.</p>}
              </>
            ))}
            {T.cartao(forma) && !comPinpad && <div className="bloco-painel [&>*]:!mt-0"><BandeiraNaMao f={f} /></div>}
            {T.fiado(forma) && fiado && <div className="bloco-painel [&>*]:!mt-0"><ResumoDoFiado f={f} fiado={fiado} /></div>}
            {T.fiado(forma) && !fiado && <p className="text-sm text-painel-foco-suave">Vincule o cliente: a conta vai para o fiado dele.</p>}
            {T.equipe(forma) && <div className="bloco-painel [&>*]:!mt-0"><QualFuncionario f={f} colaboradores={colaboradores} /></div>}
            {ehVale && (
              <div className="bloco-painel [&>*]:!mt-0">
                <CampoVale
                  vale={f.vale}
                  onVale={(v) => { setVale(v); if (v) aoDigitarValor(v.item ? "" : emTexto(Math.min(falta, v.saldo))); }}
                  semCodigo={f.valeSemCodigo}
                  onSemCodigo={setValeSemCodigo}
                  campoCls="campo w-full"
                />
                {f.vale && !lancando && (
                  <label className="mt-2 flex items-center justify-between gap-3 text-sm font-semibold text-texto">Valor usado nesta conta
                    <input inputMode="decimal" value={valor} onChange={(e) => aoDigitarValor(e.target.value)} className="campo w-32 text-right font-numero !text-lg font-bold" />
                  </label>
                )}
              </div>
            )}
            {T.semDinheiro(forma) && <p className="rounded-controle bg-aviso-fundo px-3 py-2 text-sm text-aviso-texto">Fecha a conta sem entrar dinheiro: não conta no caixa nem no faturamento e não sai nota.</p>}
            {T.pix(forma) && pixAberto && (
              <div className="bloco-painel !p-0"><PixQr valor={aplica} descricao={pixDescricao} origem="caixa" onPago={salvar} compacto automatico aoCancelar={() => setPixAberto(false)} /></div>
            )}
            {mostraObs ? (
              <label className="block text-sm font-semibold">
                {pedeCodigo ? `${pedeCodigo} (obrigatório)` : pedeMotivo ? "Motivo (obrigatório)" : "Observação"}
                <input value={f.obs} onChange={(e) => { setObs(e.target.value.slice(0, 200)); setAviso(null); }} disabled={travado} placeholder={pedeCodigo ? "digite o código" : pedeMotivo ? "ex.: aniversário do cliente" : "opcional"} className="campo mt-1 w-full font-normal" />
              </label>
            ) : null}
          </div>
        )}
        {f.aviso && <p role="alert" className="mt-3 rounded-controle bg-aviso-fundo px-3 py-2 text-sm font-medium text-aviso-texto">{f.aviso}</p>}

      </div>

      {/* ---------- nota ---------- */}
      <div role="group" aria-label="Nota fiscal" className="mt-3 shrink-0 baixa:mt-2">
        <div className="flex min-h-7 items-center justify-between gap-2">
          <p className="text-sm font-semibold text-painel-foco-suave">Nota fiscal</p>
          {(nota.escolhida === "semcpf" || nota.escolhida === "cpf") && (
            <label className="-my-2 flex min-h-11 cursor-pointer items-center gap-2 text-sm text-painel-foco-suave"><input type="checkbox" checked={nota.papel} disabled={travado} onChange={(e) => nota.setPapel(e.target.checked)} className="size-5 accent-[var(--marca-primaria)]" /> imprimir</label>
          )}
        </div>
        <div className="mt-1 grid grid-cols-3 gap-1.5">
          {nota.opcoes.map((n) => (
            <button key={n} type="button" aria-pressed={nota.escolhida === n} onClick={() => nota.escolher(n)} disabled={travado} className={chip(nota.escolhida === n)}>{NOME_NOTA[n]}</button>
          ))}
        </div>
        {nota.escolhida === "auto" && <p className="mt-1 text-xs text-painel-foco-suave">Sai sozinha em alguns minutos, sem papel.</p>}
        {nota.escolhida === "cpf" && (
          <input id="caixa-doc" aria-label="CPF ou CNPJ do cliente" inputMode="numeric" autoComplete="off" autoFocus value={nota.doc} disabled={travado} onChange={(e) => nota.setDoc(e.target.value)} placeholder="CPF ou CNPJ" className="campo mt-2 w-full text-center font-numero !text-lg font-bold" />
        )}
      </div>

      {/* ---------- o botão ---------- */}
      <div className="mt-3 shrink-0">
        {!(pixAberto && forma && T.pix(forma)) && (
          <button type="button" onClick={acao.fazer} disabled={acao.bloqueada} className="btn-principal relative w-full !min-h-16 !px-4 text-lg disabled:!bg-painel-foco-texto/10 disabled:!text-painel-foco-suave baixa:!min-h-[52px]">
            <span className="min-w-0">{acao.rotulo}</span>
            {!acao.bloqueada && <kbd className="ml-auto hidden rounded border border-current px-1.5 py-0.5 font-numero text-xs font-semibold lg:inline">Enter</kbd>}
          </button>
        )}
        {forma && !tefEtapa && !p.proc && falta > 0.005 && comPinpad && (
          <button type="button" onClick={salvar} disabled={!!nota.falta || acao.bloqueada} title="Usou a maquininha avulsa? Lança sem passar no pinpad." className="btn-foco mt-2 w-full text-sm disabled:opacity-45">Já passou em outra maquininha</button>
        )}
        {forma && T.pix(forma) && !pixAberto && !p.proc && falta > 0.005 && acao.rotulo.startsWith("Gerar") && (
          <button type="button" onClick={salvar} disabled={!!nota.falta || acao.bloqueada} className="btn-foco mt-2 w-full text-sm disabled:opacity-45">Já recebi o Pix pela chave</button>
        )}
      </div>
    </div>
  );
}
