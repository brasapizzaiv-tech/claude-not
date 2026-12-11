"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icone } from "@/components/icone";
import { BotaoAcao } from "@/components/enviar";
import { avisar, confirmar, perguntar } from "@/components/dialogo";
import { CobrarPinpad, useAgenteTef } from "@/components/cobrar-pinpad";
import { tefDoTipo, type FormaOpcao } from "@/lib/formas-pagamento";
import { dataBR, formatarCodigo, ITEM_MAX, LOTE_MAX, validadePadrao, valeTemUso, type ValeCartao } from "@/lib/vale-presente";
import { cartaoValeImagem, imprimirCartoesVale, type PapelCartao } from "@/lib/vale-cartao-imagem";
import { cancelarVale, estornarUsoVale, imprimirValeCaixa, prorrogarVale, venderValePresente } from "./actions";
import { Janela } from "@/components/janela";
import { buscarClientesCaixa } from "../../actions";

export type ValeLinha = ValeCartao & {
  id: string;
  telefone: string | null;
  forma: string | null;
  /** Vale dado pela casa (ninguém pagou). */
  cortesia: boolean;
  /** Vários vales iguais gerados numa venda só (ex.: uma empresa que leva 20). */
  lote: string | null;
  status: string;
  canceladoMotivo: string | null;
  criadoEm: string;
  usos: { id: string; tipo: string; valor: number; origem: string | null; obs: string | null; criadoEm: string }[];
};

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const num = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "2-digit", hour: "2-digit", minute: "2-digit" });
const campo = "campo w-full";
/** O que a janela de entregar precisa de cada vale. */
type ValeEntrega = ValeCartao & { id: string; telefone: string | null };
const btnLinha = "flex min-h-11 items-center justify-center gap-1.5 rounded-controle border border-borda-forte px-3 text-sm font-medium text-texto-suave transition hover:bg-superficie-suave";

export function ValesClient({ vales, formas, caixaAberto, buscaInicial }: { vales: ValeLinha[]; formas: FormaOpcao[]; caixaAberto: boolean; buscaInicial: string }) {
  const router = useRouter();
  const [busca, setBusca] = useState(buscaInicial);
  const [todos, setTodos] = useState(false);
  const [abertoId, setAbertoId] = useState<string | null>(null);
  const [vendendo, setVendendo] = useState(false);
  const [entrega, setEntrega] = useState<ValeEntrega[] | null>(null);
  const hoje = hojeSP();

  const valendo = (v: ValeLinha) => v.status === "ativo" && valeTemUso(v) && v.validade >= hoje;
  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const qc = q.toUpperCase().replace(/[^A-Z0-9]/g, "");
    return vales.filter((v) => {
      if (!todos && !q && !valendo(v)) return false;
      if (!q) return true;
      return (qc.length >= 3 && v.codigo.includes(qc)) || [v.para, v.de, v.telefone, v.item].some((x) => (x ?? "").toLowerCase().includes(q));
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vales, busca, todos]);

  const emAberto = vales.filter(valendo).reduce((s, v) => s + v.saldo, 0);
  // Vale de item não tem saldo: conta à parte, por quantidade.
  const itensAbertos = vales.filter((v) => !!v.item && valendo(v)).length;
  const mes = hoje.slice(0, 7);
  const doMes = vales.filter((v) => v.criadoEm.slice(0, 7) === mes && v.status === "ativo");
  // Vale de cortesia não é venda: conta à parte.
  const vendidosMes = doMes.filter((v) => !v.cortesia);
  const cortesiasMes = doMes.filter((v) => v.cortesia);
  const usadoMes = vales.flatMap((v) => v.usos).filter((u) => u.criadoEm.slice(0, 7) === mes).reduce((s, u) => s + (u.tipo === "uso" ? u.valor : -u.valor), 0);

  return (
    <>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-cartao bg-painel-cartao p-4">
          <p className="text-xs text-texto-suave">Saldo em aberto (a casa ainda deve)</p>
          <p className="mt-1 font-numero text-2xl font-semibold tracking-apertada text-texto">{brl(emAberto)}</p>
          {itensAbertos > 0 && <p className="text-xs text-texto-suave">{itensAbertos === 1 ? "1 vale de item ainda sem usar" : `${itensAbertos} vales de item ainda sem usar`}</p>}
        </div>
        <div className="rounded-cartao bg-painel-cartao p-4">
          <p className="text-xs text-texto-suave">Vendidos este mês</p>
          <p className="mt-1 font-numero text-2xl font-semibold tracking-apertada text-texto">{brl(vendidosMes.reduce((s, v) => s + v.valor, 0))}</p>
          <p className="text-xs text-texto-suave">
            {vendidosMes.length} vale(s)
            {cortesiasMes.length > 0 && (cortesiasMes.some((c) => c.valor > 0)
              ? <> · mais {brl(cortesiasMes.reduce((s, v) => s + v.valor, 0))} em cortesia ({cortesiasMes.length})</>
              : <> · mais {cortesiasMes.length} de cortesia</>)}
          </p>
        </div>
        <div className="rounded-cartao bg-painel-cartao p-4">
          <p className="text-xs text-texto-suave">Usados este mês</p>
          <p className="mt-1 font-numero text-2xl font-semibold tracking-apertada text-texto">{brl(usadoMes)}</p>
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => setVendendo(true)}
          disabled={!caixaAberto}
          className="btn-principal min-h-11 gap-1.5 px-4 text-sm"
        >
          <Icone nome="presente" tamanho={16} /> Vender vale-presente
        </button>
        {!caixaAberto && <span className="text-xs text-aviso-texto dark:text-amber-300">Abra o caixa pra vender (o dinheiro entra no caixa do dia).</span>}
        <input aria-label="Buscar por código, nome, telefone ou item" value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar por código, nome, telefone ou item" className={`${campo} ml-auto w-full sm:w-72`} />
        <label className="flex min-h-11 items-center gap-2 text-sm text-texto-suave">
          <input type="checkbox" checked={todos} onChange={(e) => setTodos(e.target.checked)} /> Mostrar usados, vencidos e cancelados
        </label>
      </div>

      <div className="mt-3 overflow-hidden cartao">
        {lista.length === 0 ? (
          <p className="p-6 text-center text-sm text-texto-suave">
            {busca ? "Nenhum vale com essa busca." : "Nenhum vale valendo agora. Toque em Vender vale-presente pra criar o primeiro."}
          </p>
        ) : (
          <ul className="divide-y divide-borda">
            {lista.map((v) => {
              const vencido = v.validade < hoje;
              const situacao = v.status === "cancelado" ? "Cancelado" : !valeTemUso(v) ? "Usado" : vencido ? "Vencido" : null;
              const aberto = abertoId === v.id;
              return (
                <li key={v.id}>
                  <button type="button" onClick={() => setAbertoId(aberto ? null : v.id)} className="flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left hover:bg-superficie-suave">
                    <span className="font-mono text-base font-bold tracking-wider text-texto">{formatarCodigo(v.codigo)}</span>
                    <span className="min-w-0 flex-1 truncate text-sm text-texto-suave">
                      {v.item && <b className="font-semibold text-texto">{v.item} · </b>}
                      {v.para ? `Para ${v.para}` : v.nomeEmBranco ? "Nome à mão" : "Sem nome"}{v.de ? ` · de ${v.de}` : ""}
                    </span>
                    {v.cortesia && <span className="pilula">cortesia</span>}
                    <span className="text-sm text-texto-suave">válido até {dataBR(v.validade)}</span>
                    <span className="w-40 text-right">
                      {situacao ? (
                        <span className="text-sm font-semibold text-texto-fraco">{situacao}</span>
                      ) : v.item ? (
                        <span className="pilula">vale o item</span>
                      ) : (
                        <span className="font-numero text-base font-semibold text-texto">{brl(v.saldo)}</span>
                      )}
                      {!v.item && v.saldo < v.valor - 0.005 && <span className="block text-xs text-texto-fraco">de {brl(v.valor)}</span>}
                    </span>
                  </button>
                  {aberto && <Detalhe v={v} hoje={hoje} doLote={v.lote ? vales.filter((x) => x.lote === v.lote) : []} onEntregar={(vs) => setEntrega(vs)} />}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {vendendo && (
        <VenderVale
          formas={formas}
          onFechar={() => setVendendo(false)}
          onVendido={(vs) => { setVendendo(false); setEntrega(vs); router.refresh(); }}
        />
      )}
      {entrega && entrega.length === 1 && <EntregarVale v={entrega[0]} onFechar={() => setEntrega(null)} />}
      {entrega && entrega.length > 1 && <EntregarLote vales={entrega} onFechar={() => setEntrega(null)} />}
    </>
  );
}

function Detalhe({ v, hoje, doLote, onEntregar }: { v: ValeLinha; hoje: string; doLote: ValeLinha[]; onEntregar: (vs: ValeEntrega[]) => void }) {
  const router = useRouter();
  const ativo = v.status === "ativo";
  const devolvidos = new Set(v.usos.filter((u) => u.tipo === "estorno").map((u) => (u.obs ?? "").match(/^uso:([0-9a-f-]{36})/)?.[1]).filter(Boolean));

  async function prorrogar() {
    const nova = await perguntar("Nova validade (dd/mm/aaaa)", dataBR(validadePadrao(3)), { obrigatorio: true });
    if (!nova) return;
    const m = nova.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!m) { void avisar("Data inválida. Use dd/mm/aaaa."); return; }
    const r = await prorrogarVale(v.id, `${m[3]}-${m[2]}-${m[1]}`);
    if (!r.ok) void avisar(r.mensagem); else router.refresh();
  }
  async function cancelar() {
    const motivo = await perguntar(`Cancelar o vale ${formatarCodigo(v.codigo)}? Ele para de valer no caixa.`, "", { detalhe: "Escreva o motivo.", obrigatorio: true, perigo: true, okTexto: "Cancelar o vale" });
    if (!motivo) return;
    const r = await cancelarVale(v.id, motivo);
    if (!r.ok) void avisar(r.mensagem); else router.refresh();
  }
  async function devolver(usoId: string, valor: number) {
    const motivo = await perguntar(v.item ? `Desfazer o uso do vale (${v.item})? Ele volta a valer.` : `Devolver ${brl(valor)} ao saldo do vale?`, "", { detalhe: "Use quando a baixa foi feita por engano. O movimento do caixa não muda. Escreva o motivo.", obrigatorio: true, okTexto: "Devolver ao vale" });
    if (!motivo) return;
    const r = await estornarUsoVale(usoId, motivo);
    if (!r.ok) void avisar(r.mensagem); else router.refresh();
  }

  return (
    <div className="space-y-3 bg-superficie-suave px-4 py-3 text-sm">
      <div className="grid gap-1 text-texto-suave sm:grid-cols-2">
        <p>{v.cortesia ? "Dado como cortesia em" : "Vendido em"} {quando(v.criadoEm)}{!v.cortesia && v.forma ? ` · ${v.forma}` : ""}{v.valor > 0 ? ` · ${brl(v.valor)}` : ""}</p>
        {v.item && <p className="sm:col-span-2">Vale de item: <b className="text-texto">{v.item}</b>. No vale não aparece valor, e ele vale uma vez só.</p>}
        {doLote.length > 1 && <p className="sm:col-span-2">Faz parte de um lote de {doLote.length} vales iguais, gerados juntos.</p>}
        {v.nomeEmBranco && !v.para && <p className="sm:col-span-2">Sem nome: o cartão sai com um espaço em branco pra escrever à mão.</p>}
        {v.telefone && <p>WhatsApp {v.telefone}</p>}
        {v.mensagem && <p role="status" className="italic sm:col-span-2">“{v.mensagem}”</p>}
        {v.status === "cancelado" && <p className="text-urgente-texto sm:col-span-2">Cancelado: {v.canceladoMotivo}</p>}
        {ativo && v.validade < hoje && <p className="text-aviso-texto dark:text-amber-300 sm:col-span-2">Venceu em {dataBR(v.validade)}. Prorrogue pra aceitar no caixa.</p>}
      </div>
      {v.usos.length > 0 && (
        <ul className="space-y-1">
          {v.usos.map((u) => (
            <li key={u.id} className="flex flex-wrap items-center gap-x-3 rounded-controle bg-painel-cartao px-3 py-1.5">
              <span className="text-texto-suave">{quando(u.criadoEm)}</span>
              <span className="flex-1 text-texto">
                {u.tipo === "uso" ? `Usado ${u.origem === "pdv" ? "no PDV" : "no caixa"}` : `${v.item ? "Uso desfeito, voltou a valer" : "Devolvido ao saldo"}${u.obs?.includes(" · ") ? ` (${u.obs.split(" · ").slice(1).join(" · ")})` : ""}`}
              </span>
              <span className={`font-numero font-semibold ${u.tipo === "uso" ? "text-texto" : "text-ok-texto"}`}>{u.tipo === "uso" ? "−" : "+"} {brl(u.valor)}</span>
              {u.tipo === "uso" && ativo && !devolvidos.has(u.id) && (
                <BotaoAcao aoClicar={() => devolver(u.id, u.valor)} className="btn-mini">Devolver</BotaoAcao>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => onEntregar([v])} className={btnLinha}><Icone nome="presente" tamanho={15} /> Cartão, imagem e cupom</button>
        {doLote.length > 1 && (
          <button type="button" onClick={() => onEntregar([...doLote].filter((x) => x.status === "ativo").sort((a, b) => a.criadoEm.localeCompare(b.criadoEm)))} className={btnLinha}>
            <Icone nome="imprimir" tamanho={15} /> Imprimir o lote inteiro
          </button>
        )}
        {ativo && <BotaoAcao aoClicar={prorrogar} className={btnLinha}><Icone nome="agenda" tamanho={15} /> Prorrogar validade</BotaoAcao>}
        {ativo && <BotaoAcao aoClicar={cancelar} className={`${btnLinha} text-urgente-texto`}>Cancelar vale</BotaoAcao>}
      </div>
    </div>
  );
}

const SUGESTOES = [50, 100, 150, 200];

function VenderVale({ formas, onFechar, onVendido }: { formas: FormaOpcao[]; onFechar: () => void; onVendido: (vs: ValeEntrega[]) => void }) {
  const [valor, setValor] = useState("");
  // Vale de item (11/12/2026): no vale sai o que a pessoa ganhou, sem valor.
  const [modo, setModo] = useState<"valor" | "item">("valor");
  const [item, setItem] = useState("");
  const deItem = modo === "item";
  const itemLimpo = item.replace(/\s+/g, " ").trim();
  const itemOk = itemLimpo.length >= 3;
  const [para, setPara] = useState("");
  const [de, setDe] = useState("");
  const [mensagem, setMensagem] = useState("");
  const [telefone, setTelefone] = useState("");
  const [validade, setValidade] = useState(() => validadePadrao());
  const [forma, setForma] = useState(formas[0]?.nome ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const agenteTef = useAgenteTef();
  const vendido = useRef<{ id: string; codigo: string }[] | null>(null);
  const v = Math.round(num(valor) * 100) / 100;
  // Vários vales iguais numa venda só (11/12/2026: uma empresa leva um lote
  // pra dar aos clientes dela e escreve o nome de cada um depois).
  const [qtd, setQtd] = useState("1");
  const n = Math.min(LOTE_MAX, Math.max(1, Math.round(Number(qtd) || 1)));
  const varios = n > 1;
  // Espaço em branco pro nome: sem escolha, vem ligado no lote.
  const [emBranco, setEmBranco] = useState<boolean | null>(null);
  const semNome = !para.trim();
  const brancoEf = semNome && (emBranco ?? varios);
  const tipo = formas.find((f) => f.nome === forma)?.tipo ?? "outro";
  const tef = tefDoTipo(tipo);
  // Saldo cliente: o vale vai pra conta do cliente (paga depois).
  const fiado = tipo === "saldo";
  const [cliente, setCliente] = useState<ClienteVale | null>(null);
  // Cortesia: a casa dá o vale. Ninguém paga; pede o motivo.
  const [cortesia, setCortesia] = useState(false);
  const [motivo, setMotivo] = useState("");
  const motivoOk = motivo.trim().length >= 3;
  // Cortesia de item não tem valor (ninguém pagou e o vale não mostra valor).
  const semValor = deItem && cortesia;
  const vFinal = semValor ? 0 : v;
  /** O que entra no caixa (ou na conta do cliente): todos os vales juntos. */
  const total = Math.round(vFinal * n * 100) / 100;
  const osVales = varios ? `os ${n} vales` : "o vale";
  const valorOk = semValor || v > 0;
  const pronto = (!deItem || itemOk) && valorOk && (cortesia ? motivoOk : !!forma && (!fiado || !!cliente));
  // O que falta, na ordem em que a pessoa preenche (vira o texto do botão).
  const falta = deItem && !itemOk ? "Escreva o que a pessoa ganha"
    : !valorOk ? (deItem ? "Informe quanto o cliente paga" : "Informe o valor")
    : cortesia && !motivoOk ? "Escreva o motivo da cortesia"
    : !cortesia && fiado && !cliente ? "Escolha o cliente"
    : null;

  const comum = () => ({ valor: vFinal, para, de, mensagem, telefone: varios ? "" : telefone, validade, quantidade: n, nomeEmBranco: brancoEf, ...(deItem ? { item: itemLimpo } : {}) });
  const dados = () => cortesia
    ? { ...comum(), forma: "", cortesia: true, motivo: motivo.trim() }
    : { ...comum(), forma, clienteId: fiado ? cliente?.id ?? null : null };
  const cartoes = (rs: { id: string; codigo: string }[]): ValeEntrega[] => rs.map((r) => ({
    id: r.id, codigo: r.codigo, valor: vFinal, saldo: vFinal, item: deItem ? itemLimpo : null, usado: false, nomeEmBranco: brancoEf,
    para: para.trim() || null, de: de.trim() || null, mensagem: mensagem.trim() || null, validade, telefone: varios ? null : telefone.replace(/\D/g, "") || null,
  }));

  async function vender() {
    setErro(null);
    const r = await venderValePresente(dados());
    if (!r.ok) { setErro(r.mensagem); return; }
    onVendido(cartoes(r.vales));
  }

  return (
    <Janela>
      <div className="my-6 w-full max-w-lg rounded-cartao bg-painel-cartao p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-texto">Vender vale-presente</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="btn-icone">✕</button>
        </div>

        <p className="text-xs text-texto-suave">O presente é</p>
        <div className="mt-1 grid grid-cols-2 gap-2">
          {([["valor", "Um valor em reais"], ["item", "Um item (sem mostrar valor)"]] as const).map(([m, nome]) => (
            <button key={m} type="button" aria-pressed={modo === m} onClick={() => { setModo(m); setErro(null); }} className={`min-h-11 rounded-controle border px-3 text-sm font-semibold ${modo === m ? "border-primaria bg-destaque text-texto" : "border-borda-forte text-texto-suave"}`}>
              {nome}
            </button>
          ))}
        </div>

        {deItem ? (
          <>
            <label className="mt-3 block text-xs text-texto-suave">O que a pessoa ganha (sai no vale, no lugar do valor)
              <input value={item} onChange={(e) => { setItem(e.target.value.slice(0, ITEM_MAX)); setErro(null); }} placeholder="ex.: 1 rodízio de pizza para 2 pessoas" className={`${campo} mt-1 text-base`} />
            </label>
            {cortesia ? (
              <p className="mt-2 text-xs text-texto-suave">Cortesia de item: não precisa de valor.</p>
            ) : (
              <label className="mt-3 block text-xs text-texto-suave">Quanto o cliente paga por ele (não aparece no vale)
                <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="ex.: 139,80" className={`${campo} mt-1 text-base`} />
              </label>
            )}
          </>
        ) : (
          <>
            <label className="mt-3 block text-xs text-texto-suave">Valor do vale</label>
            <div className="mt-1 flex flex-wrap gap-2">
              {SUGESTOES.map((s) => (
                <button key={s} type="button" onClick={() => setValor(String(s))} className={`min-h-11 rounded-controle border px-4 text-sm font-semibold ${v === s ? "border-primaria bg-primaria/10 text-texto" : "border-borda-forte text-texto-suave"}`}>
                  {brl(s).replace(",00", "")}
                </button>
              ))}
              <input aria-label="outro valor" value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" placeholder="outro valor" className={`${campo} w-32 flex-1 text-base`} />
            </div>
          </>
        )}

        <div className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-1">
          <label className="block text-xs text-texto-suave">Quantos vales iguais
            <input type="number" min={1} max={LOTE_MAX} value={qtd} onChange={(e) => { setQtd(e.target.value); setErro(null); }} onBlur={() => setQtd(String(n))} inputMode="numeric" className={`${campo} mt-1 w-28 text-base`} />
          </label>
          <p className="min-w-0 flex-1 pb-2.5 text-xs text-texto-suave">
            {varios
              ? <>Cada um com o seu código.{total > 0 && <> Total: <b className="font-numero text-sm text-texto">{brl(total)}</b> ({n} × {brl(vFinal)}).</>}</>
              : `Pra uma empresa que leva vários de uma vez, ponha a quantidade (até ${LOTE_MAX}).`}
          </p>
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <label className="block text-xs text-texto-suave">{varios ? "Para quem (o mesmo nome em todos)" : "Para quem (sai no cartão)"}
            <input value={para} onChange={(e) => setPara(e.target.value.slice(0, 80))} placeholder={varios ? "deixe vazio pra escrever depois" : "ex.: Ana Paula"} className={`${campo} mt-1`} />
          </label>
          <label className="block text-xs text-texto-suave">De quem
            <input value={de} onChange={(e) => setDe(e.target.value.slice(0, 80))} placeholder="ex.: João" className={`${campo} mt-1`} />
          </label>
        </div>
        {semNome && (
          <label className="mt-2 flex min-h-11 items-center gap-2 text-sm text-texto-suave">
            <input type="checkbox" checked={brancoEf} onChange={(e) => setEmBranco(e.target.checked)} />
            Deixar um espaço em branco no vale pra escrever o nome à mão
          </label>
        )}
        <label className="mt-3 block text-xs text-texto-suave">Recado (opcional)
          <input value={mensagem} onChange={(e) => setMensagem(e.target.value.slice(0, 200))} placeholder="ex.: Feliz aniversário!" className={`${campo} mt-1`} />
        </label>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {!varios && (
            <label className="block text-xs text-texto-suave">WhatsApp pra mandar (opcional)
              <input value={telefone} onChange={(e) => setTelefone(e.target.value.slice(0, 20))} inputMode="tel" placeholder="(51) 99999-9999" className={`${campo} mt-1`} />
            </label>
          )}
          <label className="block text-xs text-texto-suave">Válido até
            <input type="date" value={validade} min={hojeSP()} onChange={(e) => setValidade(e.target.value)} className={`${campo} mt-1`} />
          </label>
        </div>

        <label className="mt-3 block text-xs text-texto-suave">Como o cliente pagou</label>
        <div className="mt-1 flex flex-wrap gap-2">
          {formas.map((f) => (
            <button key={f.nome} type="button" aria-pressed={!cortesia && forma === f.nome} onClick={() => { setForma(f.nome); setCortesia(false); setErro(null); }} className={`min-h-11 rounded-controle border px-3 text-sm font-semibold ${!cortesia && forma === f.nome ? "border-emerald-500 bg-emerald-500/10 text-ok-texto dark:text-emerald-300" : "border-borda-forte text-texto-suave"}`}>
              {f.nome}
            </button>
          ))}
          <button type="button" aria-pressed={cortesia} onClick={() => { setCortesia(true); setErro(null); }} className={`min-h-11 rounded-controle border px-3 text-sm font-semibold ${cortesia ? "border-primaria bg-destaque text-texto" : "border-borda-forte text-texto-suave"}`}>
            Cortesia (a casa dá)
          </button>
        </div>
        {!cortesia && fiado && <EscolherCliente cliente={cliente} onEscolher={setCliente} valor={total} />}
        {cortesia && (
          <label className="mt-3 block text-xs text-texto-suave">Motivo da cortesia
            <input value={motivo} onChange={(e) => { setMotivo(e.target.value.slice(0, 200)); setErro(null); }} placeholder="ex.: sorteio do Instagram, brinde de aniversário" className={`${campo} mt-1`} />
          </label>
        )}

        {erro && <p role="alert" className="mt-3 text-sm font-medium text-urgente-texto">{erro}</p>}

        <div className="mt-4">
          {!cortesia && tef && agenteTef ? (
            <CobrarPinpad
              tipo={tef}
              valor={total}
              agente={agenteTef}
              conta={varios ? `Venda de ${n} vales-presente` : "Venda de vale-presente"}
              desabilitado={!pronto}
              aoAprovar={async (t) => {
                const r = await venderValePresente({ ...dados(), tef: t });
                if (!r.ok) return { ok: false, mensagem: r.mensagem };
                vendido.current = r.vales;
                return { ok: true, transacaoId: r.tefTransacaoId };
              }}
              aoTerminar={() => { if (vendido.current) onVendido(cartoes(vendido.current)); }}
            />
          ) : (
            <BotaoAcao aoClicar={vender} disabled={!pronto} className="flex min-h-12 w-full items-center justify-center rounded-controle bg-emerald-600 px-4 text-base font-bold text-white disabled:opacity-40">
              {falta ?? (cortesia
                ? (varios
                  ? (semValor ? `Dar os ${n} vales deste item como cortesia` : `Dar os ${n} vales de ${brl(v)} como cortesia`)
                  : (semValor ? "Dar o vale deste item como cortesia" : `Dar o vale de ${brl(v)} como cortesia`))
                : fiado ? `Lançar ${brl(total)} no saldo de ${cliente?.nome.split(" ")[0]} — gerar ${osVales}` : `Recebi ${brl(total)} — gerar ${osVales}`)}
            </BotaoAcao>
          )}
          <p className="mt-2 text-xs text-texto-fraco">
            {deItem && "No vale sai o item, sem valor, e ele vale uma vez: quando for usado, o caixa lança quanto esse item custa na conta. "}
            {cortesia ? "Não entra dinheiro no caixa nem no faturamento. O vale fica registrado em Cortesias e vales, com o motivo." : fiado ? "O valor vai pra conta do cliente (Saldo cliente) e ele paga depois. Quando o vale for usado, não conta de novo." : "O valor entra no caixa de hoje como venda. Quando o vale for usado, não conta de novo."}
          </p>
        </div>
      </div>
    </Janela>
  );
}

type ClienteVale = Awaited<ReturnType<typeof buscarClientesCaixa>>[number];

// Busca o cliente do Saldo cliente (no servidor, enquanto digita).
function EscolherCliente({ cliente, onEscolher, valor }: { cliente: ClienteVale | null; onEscolher: (c: ClienteVale | null) => void; valor: number }) {
  const [q, setQ] = useState("");
  const [achados, setAchados] = useState<ClienteVale[]>([]);
  useEffect(() => {
    const t = q.trim();
    let vivo = true;
    const id = setTimeout(async () => {
      const r = t.length >= 2 ? await buscarClientesCaixa(t).catch(() => []) : [];
      if (vivo) setAchados(r);
    }, t.length >= 2 ? 300 : 0);
    return () => { vivo = false; clearTimeout(id); };
  }, [q]);

  if (cliente) {
    const passa = cliente.limiteCredito != null && cliente.saldoFiado + valor > cliente.limiteCredito + 0.005;
    return (
      <div className="mt-3 rounded-controle bg-destaque px-3 py-2 text-sm">
        <div className="flex items-center gap-2">
          <span className="min-w-0 flex-1 truncate font-semibold text-texto">{cliente.nome}</span>
          <button type="button" onClick={() => onEscolher(null)} className="btn-mini">Trocar</button>
        </div>
        <p className="text-xs text-texto-suave">
          Já deve {brl(cliente.saldoFiado)}{cliente.limiteCredito != null ? ` · limite ${brl(cliente.limiteCredito)}` : " · sem limite"}
        </p>
        {passa && <p className="mt-1 text-xs font-medium text-urgente-texto">Passa do limite de crédito: aumente o limite no cadastro ou receba de outra forma.</p>}
      </div>
    );
  }
  return (
    <div className="mt-3">
      <label className="block text-xs text-texto-suave">De quem é a conta (Saldo cliente)
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Nome ou CPF do cliente" className={`${campo} mt-1`} />
      </label>
      {achados.length > 0 && (
        <ul className="mt-1 divide-y divide-borda overflow-hidden rounded-controle border border-borda">
          {achados.map((c) => (
            <li key={c.id}>
              <button type="button" onClick={() => onEscolher(c)} className="flex min-h-11 w-full items-center gap-2 px-3 py-1.5 text-left text-sm hover:bg-superficie-suave">
                <span className="min-w-0 flex-1 truncate text-texto">{c.nome}</span>
                {c.saldoFiado > 0 && <span className="text-xs text-texto-suave">deve {brl(c.saldoFiado)}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
      {q.trim().length >= 2 && achados.length === 0 && <p className="mt-1 text-xs text-texto-suave">Nenhum cliente com esse nome. Cadastre em Clientes e volte aqui.</p>}
    </div>
  );
}

function EntregarVale({ v, onFechar }: { v: ValeCartao & { id: string; telefone: string | null }; onFechar: () => void }) {
  const [img, setImg] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const podeCompartilhar = typeof navigator !== "undefined" && typeof navigator.canShare === "function";

  useEffect(() => {
    let vivo = true;
    let url: string | null = null;
    cartaoValeImagem(v).then((b) => { if (vivo) { url = URL.createObjectURL(b); setImg(url); } }).catch(() => {});
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [v]);

  const nomeArquivo = `vale-presente-${formatarCodigo(v.codigo)}.jpg`;
  const texto = `Olá${v.para ? `, ${v.para}` : ""}! Aqui está o seu vale-presente da Brasa: ${v.item ? v.item : brl(v.valor)}, código ${formatarCodigo(v.codigo)}, válido até ${dataBR(v.validade)}. É só mostrar o código no caixa — ${v.item ? "vale uma vez" : "dá pra usar aos poucos"}.`;
  const zap = (v.telefone ?? "").replace(/\D/g, "");
  const zapNum = zap ? (zap.startsWith("55") ? zap : `55${zap}`) : "";
  const linkZap = `https://web.whatsapp.com/send?${zapNum ? `phone=${zapNum}&` : ""}text=${encodeURIComponent(texto)}`;

  async function baixar() {
    const b = await cartaoValeImagem(v);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = nomeArquivo;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  async function compartilhar() {
    const arq = new File([await cartaoValeImagem(v)], nomeArquivo, { type: "image/jpeg" });
    if (navigator.canShare?.({ files: [arq] })) {
      try { await navigator.share({ files: [arq], text: texto }); } catch { /* desistiu */ }
    } else {
      await baixar();
      setAviso("Este computador não compartilha direto: a imagem foi baixada. Anexe no WhatsApp.");
    }
  }
  function cartao(papel: "a6" | "a4") {
    const w = window.open("", "_blank");
    if (!w) { setAviso("O navegador bloqueou a janela. Libere pop-ups pra este site."); return; }
    w.document.write('<p style="font-family:Arial;padding:20px">Montando o cartão…</p>');
    void imprimirCartoesVale([v], papel, w);
  }
  async function cupom() {
    const r = await imprimirValeCaixa(v.id);
    setAviso(r.ok ? "Mandei pra impressora do caixa." : r.mensagem);
  }

  return (
    <Janela escuro="bg-black/60">
      <div className="my-6 w-full max-w-2xl rounded-cartao bg-painel-cartao p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-texto">Vale {formatarCodigo(v.codigo)}</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="btn-icone">✕</button>
        </div>
        <div className="overflow-hidden rounded-controle bg-[#211915]" style={{ aspectRatio: "1480 / 1050" }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- imagem gerada no navegador */}
          {img ? <img src={img} alt={`Cartão do vale ${formatarCodigo(v.codigo)}`} className="h-full w-full" /> : <div className="flex h-full items-center justify-center text-sm text-white/60">Desenhando o cartão…</div>}
        </div>

        <p className="mt-3 text-xs text-texto-suave">Como entregar pro cliente:</p>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          <button type="button" onClick={compartilhar} className={btnLinha}><Icone nome="zap" tamanho={15} /> {podeCompartilhar ? "Compartilhar imagem" : "Baixar imagem"}</button>
          <a href={linkZap} target="_blank" rel="noopener" className={btnLinha}><Icone nome="zap" tamanho={15} /> Abrir WhatsApp {zapNum ? "do cliente" : "com o texto"}</a>
          <BotaoAcao aoClicar={cupom} className={btnLinha}><Icone nome="imprimir" tamanho={15} /> Imprimir na térmica do caixa</BotaoAcao>
          <button type="button" onClick={() => cartao("a6")} className={btnLinha}><Icone nome="presente" tamanho={15} /> Cartão pra imprimir (A6)</button>
          <button type="button" onClick={() => cartao("a4")} className={btnLinha}><Icone nome="documento" tamanho={15} /> Cartão numa folha A4 (pra recortar)</button>
          <button type="button" onClick={baixar} className={btnLinha}><Icone nome="baixar" tamanho={15} /> Só baixar a imagem</button>
        </div>
        <p className="mt-2 text-xs text-texto-fraco">No WhatsApp Web, anexe a imagem baixada na conversa (o texto já vai com o código).</p>
        {aviso && <p role="status" className="mt-2 text-sm font-medium text-texto">{aviso}</p>}
      </div>
    </Janela>
  );
}

// Lote (vários vales iguais): os códigos, e a impressão de todos de uma vez.
function EntregarLote({ vales, onFechar }: { vales: ValeEntrega[]; onFechar: () => void }) {
  const [img, setImg] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const n = vales.length;
  const v0 = vales[0];

  useEffect(() => {
    let vivo = true;
    let url: string | null = null;
    cartaoValeImagem(v0).then((b) => { if (vivo) { url = URL.createObjectURL(b); setImg(url); } }).catch(() => {});
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [v0]);

  async function cartoes(papel: PapelCartao) {
    const w = window.open("", "_blank");
    if (!w) { setAviso("O navegador bloqueou a janela. Libere pop-ups pra este site."); return; }
    w.document.write(`<p style="font-family:Arial;padding:20px">Montando os ${n} cartões… pode levar um instante.</p>`);
    setAviso(`Desenhando os ${n} cartões…`);
    try {
      await imprimirCartoesVale(vales, papel, w);
      setAviso("Os cartões abriram em outra aba, já na tela de imprimir.");
    } catch {
      setAviso("Não consegui montar os cartões. Tente de novo.");
    }
  }
  async function cupons() {
    if (!(await confirmar(`Imprimir ${n} cupons na térmica do caixa?`, { detalhe: "Sai um cupom pra cada vale, um atrás do outro.", okTexto: `Imprimir os ${n}` }))) return;
    const r = await imprimirValeCaixa(vales.map((v) => v.id));
    setAviso(r.ok ? `Mandei os ${n} cupons pra impressora do caixa.` : r.mensagem);
  }
  async function copiar() {
    try {
      await navigator.clipboard.writeText(vales.map((v) => formatarCodigo(v.codigo)).join("\n"));
      setAviso("Códigos copiados.");
    } catch {
      setAviso("Não consegui copiar. Selecione os códigos na lista.");
    }
  }

  return (
    <Janela escuro="bg-black/60">
      <div className="my-6 w-full max-w-2xl rounded-cartao bg-painel-cartao p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-texto">{n} vales iguais</h2>
          <button type="button" onClick={onFechar} aria-label="Fechar" className="btn-icone">✕</button>
        </div>
        <p className="text-sm text-texto-suave">
          {v0.item ? <b className="text-texto">{v0.item}</b> : <b className="text-texto">{brl(v0.valor)} cada</b>}
          {" · "}{v0.para ? `para ${v0.para}` : v0.nomeEmBranco ? "nome em branco, pra escrever à mão" : "sem nome"} · válidos até {dataBR(v0.validade)}
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-[1.5fr_1fr]">
          <div className="overflow-hidden rounded-controle bg-[#211915]" style={{ aspectRatio: "1480 / 1050" }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- imagem gerada no navegador */}
            {img ? <img src={img} alt={`Cartão do vale ${formatarCodigo(v0.codigo)}`} className="h-full w-full" /> : <div className="flex h-full items-center justify-center text-sm text-white/60">Desenhando o cartão…</div>}
          </div>
          <div className="min-w-0">
            <p className="rotulo">Códigos</p>
            <ul className="mt-1 max-h-56 overflow-y-auto rounded-controle bg-superficie-suave px-3 py-2 font-mono text-sm font-bold tracking-wider text-texto">
              {vales.map((v) => <li key={v.id}>{formatarCodigo(v.codigo)}</li>)}
            </ul>
          </div>
        </div>

        <p className="mt-3 text-xs text-texto-suave">Como entregar:</p>
        <div className="mt-1 grid gap-2 sm:grid-cols-2">
          <BotaoAcao aoClicar={() => cartoes("a4x4")} className={btnLinha}><Icone nome="documento" tamanho={15} /> Imprimir os cartões, 4 por folha A4</BotaoAcao>
          <BotaoAcao aoClicar={() => cartoes("a6")} className={btnLinha}><Icone nome="presente" tamanho={15} /> Imprimir os cartões, um por folha (A6)</BotaoAcao>
          <BotaoAcao aoClicar={cupons} className={btnLinha}><Icone nome="imprimir" tamanho={15} /> Imprimir os cupons na térmica</BotaoAcao>
          <BotaoAcao aoClicar={copiar} className={btnLinha}>Copiar os códigos</BotaoAcao>
        </div>
        <p className="mt-2 text-xs text-texto-fraco">Cada vale continua na lista com o seu código: abrindo um deles dá pra mandar a imagem dele pelo WhatsApp ou imprimir o lote de novo.</p>
        {aviso && <p role="status" className="mt-2 text-sm font-medium text-texto">{aviso}</p>}
      </div>
    </Janela>
  );
}
