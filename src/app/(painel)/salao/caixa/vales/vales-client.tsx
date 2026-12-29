"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar, perguntar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Barra, Topo } from "@/components/financeiro-pecas";
import { gravar } from "@/components/gravar";
import { JanelaForm } from "@/components/janela-form";
import { useAosPoucos, Vazio } from "@/components/lista-com-resumo";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Bloco, CabecaPainel, linhaDaLista, NOME_DA_LINHA, Numeros, usePainelAberto } from "@/components/painel-pecas";
import { Campo, Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { diaCurto, diaSP, quandoCurto, situacaoDoVale, telefoneBR, type SituacaoVale } from "@/lib/caixa-historico";
import { dataBR, moedaBR } from "@/lib/format";
import type { FormaOpcao } from "@/lib/formas-pagamento";
import { formatarCodigo, validadePadrao, type ValeCartao } from "@/lib/vale-presente";
import { cancelarVale, estornarUsoVale, prorrogarVale } from "./actions";
import { EntregarLote, EntregarVale, type ValeEntrega } from "./entregar-vale";
import { VenderVale } from "./vender-vale";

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
const NOMES: Record<SituacaoVale, string> = { valendo: "Valendo", usado: "Usados", vencido: "Vencidos", cancelado: "Cancelados" };
const GRADE = "grid min-h-[58px] items-center gap-x-3 px-5 py-2 grid-cols-[minmax(0,1fr)_auto] @[600px]:grid-cols-[118px_minmax(0,1fr)_100px_116px]";
const paraQuem = (v: ValeLinha) => v.para ?? (v.nomeEmBranco ? "Nome à mão" : "Sem nome");
const vales = (n: number) => `${n.toLocaleString("pt-BR")} ${n === 1 ? "vale" : "vales"}`;

export function ValesClient({ vales: todos, formas, caixaAberto, buscaInicial, hoje }: { vales: ValeLinha[]; formas: FormaOpcao[]; caixaAberto: boolean; buscaInicial: string; hoje: string }) {
  const router = useRouter();
  const { aberto, abrir } = usePainelAberto("o vale");
  const [busca, setBusca] = useState(buscaInicial), [ver, setVer] = useState<SituacaoVale>("valendo");
  const [vendendo, setVendendo] = useState(false), [entrega, setEntrega] = useState<ValeEntrega[] | null>(null);
  const { cabem, mais } = useAosPoucos();

  const situacao = (v: ValeLinha) => situacaoDoVale(v, hoje);
  const q = busca.trim().toLowerCase(), codigo = q.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const achados = !q ? todos : todos.filter((v) => (codigo.length >= 3 && v.codigo.includes(codigo)) || [v.para, v.de, v.telefone, v.item].some((x) => (x ?? "").toLowerCase().includes(q)));
  const quantos = (s: SituacaoVale) => achados.filter((v) => situacao(v) === s).length;
  const vistos = achados.filter((v) => situacao(v) === ver), escolhido = todos.find((v) => v.id === aberto);
  const doLote = (v: ValeLinha) => (v.lote ? todos.filter((x) => x.lote === v.lote) : []);

  const valendo = todos.filter((v) => situacao(v) === "valendo"), itens = valendo.filter((v) => v.item).length;
  const noMes = (iso: string) => diaSP(iso).slice(0, 7) === hoje.slice(0, 7);
  const doMes = todos.filter((v) => noMes(v.criadoEm) && v.status === "ativo");
  // Vale de cortesia não é venda: conta à parte.
  const vendidos = doMes.filter((v) => !v.cortesia), cortesias = doMes.filter((v) => v.cortesia), deCortesia = cortesias.reduce((s, v) => s + v.valor, 0);
  const usado = todos.flatMap((v) => v.usos).filter((u) => noMes(u.criadoEm)).reduce((s, u) => s + (u.tipo === "uso" ? u.valor : -u.valor), 0);

  return (
    <div className="pagina">
      <Topo titulo="Vales-presente" sobre={caixaAberto ? undefined : "Para vender um vale, abra o caixa: o dinheiro entra no caixa do dia"}><button type="button" onClick={() => setVendendo(true)} disabled={!caixaAberto} className="btn-principal">Vender vale</button></Topo>
      <Numeros itens={[
        // Vale de item não tem saldo: conta à parte, por quantidade.
        { nome: "Falta usar", valor: moedaBR(valendo.reduce((s, v) => s + (v.item ? 0 : v.saldo), 0)), sobre: `${vales(valendo.length - itens)}${itens ? ` e ${itens} de item` : ""}`, destaque: true },
        { nome: "Vendidos este mês", valor: moedaBR(vendidos.reduce((s, v) => s + v.valor, 0)), sobre: `${vales(vendidos.length)}${cortesias.length ? `, mais ${cortesias.length} de cortesia${deCortesia ? ` (${moedaBR(deCortesia)})` : ""}` : ""}` },
        { nome: "Usados este mês", valor: moedaBR(usado) },
      ]} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Filtros rotulo="Mostrar" rola className="max-w-full">{(Object.keys(NOMES) as SituacaoVale[]).map((s) => <Filtro key={s} ativo={ver === s} contador={quantos(s)} aoClicar={() => setVer(s)}>{NOMES[s]}</Filtro>)}</Filtros>
        <input type="search" aria-label="Buscar por código, nome, telefone ou item" placeholder="Código, nome ou item" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 flex-1 basis-56" />
      </div>
      <div className="flex gap-4">
        <section aria-label="Vales" className="cartao @container min-w-0 flex-1 self-start overflow-hidden">
          <div aria-hidden className={`${GRADE} rotulo !min-h-10 @max-[600px]:hidden`}><span>Código</span><span>Para</span><span>Vale até</span><span className="text-right">Saldo</span></div>
          {!vistos.length && <Vazio texto={q ? `Nenhum vale em ${NOMES[ver]} com essa busca.` : ver === "valendo" ? "Nenhum vale valendo agora. Toque em Vender vale para criar o primeiro." : `Nenhum vale em ${NOMES[ver]}.`}
            outros={q ? (Object.keys(NOMES) as SituacaoVale[]).filter((s) => s !== ver).map((s) => ({ nome: NOMES[s], n: quantos(s), ir: () => setVer(s) })) : []} />}
          <ul>
            {cabem(vistos).map((v) => {
              const lote = doLote(v).length, sobre = [v.item, v.de && `De ${v.de}`, lote > 1 && `Lote de ${lote}`].filter(Boolean).join(", ");
              return (
                <li key={v.id} className={`relative ${GRADE} ${linhaDaLista(aberto === v.id)}`}>
                  <button type="button" aria-expanded={aberto === v.id} onClick={() => abrir(aberto === v.id ? null : v.id)} className={`${NOME_DA_LINHA} whitespace-nowrap font-mono tracking-wide @max-[600px]:col-start-1`}>{formatarCodigo(v.codigo)}</button>
                  <div className="min-w-0 @max-[600px]:col-start-1">
                    <p className="text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{paraQuem(v)}{v.cortesia && <Etiqueta className="ml-2">Cortesia</Etiqueta>}</p>
                    {sobre && <p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{sobre}</p>}
                    <p className="text-[13.5px] text-texto-suave @[600px]:hidden">Vale até {dataBR(v.validade)}</p>
                  </div>
                  <span className="text-[14.5px] text-texto-suave @max-[600px]:hidden">{dataBR(v.validade)}</span>
                  <div className="text-right @max-[600px]:col-start-2 @max-[600px]:row-start-1 @max-[600px]:row-span-2">
                    {v.item ? <span className="text-[15px] font-semibold text-texto">{v.usado ? "Item usado" : "Vale o item"}</span> : <span className="font-numero text-[15.5px] font-semibold text-texto">{moedaBR(v.saldo)}</span>}
                    {!v.item && v.saldo < v.valor - 0.005 && <p className="whitespace-nowrap text-[13.5px] text-texto-suave">de {moedaBR(v.valor)}</p>}
                  </div>
                </li>
              );
            })}
          </ul>
          {mais(vistos)}
        </section>
        {escolhido && <Painel key={escolhido.id} v={escolhido} situacao={situacao(escolhido)} doLote={doLote(escolhido)} hoje={hoje} aoFechar={() => abrir(null)} aoEntregar={setEntrega} />}
      </div>
      {vendendo && <VenderVale formas={formas} hoje={hoje} onFechar={() => setVendendo(false)} onVendido={(vs) => { setVendendo(false); setEntrega(vs); router.refresh(); }} />}
      {entrega?.length === 1 && <EntregarVale v={entrega[0]} onFechar={() => setEntrega(null)} />}
      {entrega && entrega.length > 1 && <EntregarLote vales={entrega} onFechar={() => setEntrega(null)} />}
    </div>
  );
}

function Painel({ v, situacao, doLote, hoje, aoFechar, aoEntregar }: { v: ValeLinha; situacao: SituacaoVale; doLote: ValeLinha[]; hoje: string; aoFechar: () => void; aoEntregar: (vs: ValeEntrega[]) => void }) {
  const router = useRouter();
  const [mudando, setMudando] = useState(false);
  const ativo = v.status === "ativo", ativosDoLote = doLote.filter((x) => x.status === "ativo").sort((a, b) => a.criadoEm.localeCompare(b.criadoEm));
  const devolvidos = new Set(v.usos.filter((u) => u.tipo === "estorno").map((u) => (u.obs ?? "").match(/^uso:([0-9a-f-]{36})/)?.[1]).filter(Boolean));

  async function cancelar() {
    const motivo = await perguntar(`Cancelar o vale ${formatarCodigo(v.codigo)}? Ele para de valer no caixa.`, "", { detalhe: "Escreva o motivo.", obrigatorio: true, perigo: true, okTexto: "Cancelar o vale" });
    if (motivo && (await gravar(() => cancelarVale(v.id, motivo)))) { router.refresh(); void avisar(`Vale ${formatarCodigo(v.codigo)} cancelado.`); }
  }
  async function devolver(usoId: string, valor: number) {
    const motivo = await perguntar(v.item ? `Desfazer o uso do vale (${v.item})? Ele volta a valer.` : `Devolver ${moedaBR(valor)} ao saldo do vale?`, "", { detalhe: "Use quando a baixa foi feita por engano. O movimento do caixa não muda. Escreva o motivo.", obrigatorio: true, okTexto: "Devolver ao vale" });
    if (motivo && (await gravar(() => estornarUsoVale(usoId, motivo)))) router.refresh();
  }
  const origem = `${v.cortesia ? "dado de cortesia" : "vendido"} em ${diaCurto(diaSP(v.criadoEm))}${!v.cortesia && v.forma ? `, ${v.forma}` : ""}`;
  return (
    <PainelAoLado rotuladoPor="titulo-vale" aoFechar={aoFechar}>
      <CabecaPainel id="titulo-vale" titulo={formatarCodigo(v.codigo)} sobre={`${v.para ? `Para ${v.para}` : paraQuem(v)}${v.de ? `, de ${v.de}` : ""}`} aoFechar={aoFechar} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Bloco titulo={v.item ? "Vale o item" : "Saldo"}>
          {v.item ? <p className="font-numero text-xl font-bold leading-snug text-texto [overflow-wrap:anywhere]">{v.item}</p> : <><p className="numero-grande text-[30px] leading-tight text-texto">{moedaBR(v.saldo)}</p><Barra parte={v.valor > 0 ? v.saldo / v.valor : 0} className="mt-2" /></>}
          <p className="mt-2 text-[14.5px] leading-snug text-texto-suave">{v.valor > 0 ? `De ${moedaBR(v.valor)}, ${origem}` : origem.charAt(0).toUpperCase() + origem.slice(1)}. {situacao === "vencido" ? "Venceu" : "Vale até"} {situacao === "vencido" ? "em " : ""}{dataBR(v.validade)}.{v.item && " No vale não aparece valor, e ele vale uma vez só."}</p>
          {situacao === "vencido" && <p className="mt-2 text-[14.5px] text-aviso-texto">Para aceitar no caixa, mude a validade.</p>}
          {situacao === "cancelado" && <p className="mt-2 text-[14.5px] text-urgente-texto [overflow-wrap:anywhere]">Cancelado: {v.canceladoMotivo}</p>}
          {v.nomeEmBranco && !v.para && <p className="mt-2 text-[14.5px] text-texto-suave">O cartão sai com um espaço em branco para escrever o nome à mão.</p>}
          {v.mensagem && <p className="mt-2 text-[14.5px] text-texto [overflow-wrap:anywhere]">“{v.mensagem}”</p>}
          {v.telefone && <p className="mt-2 text-[14.5px] text-texto-suave">WhatsApp {telefoneBR(v.telefone)}</p>}
          {doLote.length > 1 && <p className="mt-2 text-[14.5px] text-texto-suave">Faz parte de um lote de {doLote.length} vales iguais, gerados juntos.</p>}
        </Bloco>
        {v.usos.length > 0 && (
          <Bloco titulo="Usos">
            <ul className="space-y-2.5">
              {v.usos.map((u) => {
                const motivo = u.obs?.includes(" · ") ? u.obs.split(" · ").slice(1).join(" · ") : "";
                return (
                  <li key={u.id} className="flex items-center justify-between gap-3">
                    <div className="min-w-0"><p className="text-[15px] font-semibold text-texto">{u.tipo === "uso" ? `${moedaBR(u.valor)} ${u.origem === "pdv" ? "no balcão" : "no caixa"}` : v.item ? "Uso desfeito, voltou a valer" : `${moedaBR(u.valor)} voltou ao saldo`}</p><p className="text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{quandoCurto(u.criadoEm)}{motivo && `, ${motivo}`}</p></div>
                    {u.tipo === "uso" && ativo && !devolvidos.has(u.id) && <BotaoAcao aoClicar={() => devolver(u.id, u.valor)} className="btn-mini shrink-0">{v.item ? "Desfazer o uso" : "Devolver ao saldo"}</BotaoAcao>}
                  </li>
                );
              })}
            </ul>
          </Bloco>
        )}
      </div>
      <Bloco>
        <button type="button" onClick={() => aoEntregar([v])} className="btn-principal w-full">Entregar o cartão</button>
        {(ativo || ativosDoLote.length > 1) && (
          <div className="mt-2 flex flex-wrap gap-2">
            {doLote.length > 1 && ativosDoLote.length > 0 && <button type="button" onClick={() => aoEntregar(ativosDoLote)} className="btn-mini">Imprimir o lote inteiro</button>}
            {ativo && <button type="button" onClick={() => setMudando(true)} className="btn-mini">Mudar a validade</button>}
            {ativo && <BotaoAcao aoClicar={cancelar} className="btn-mini">Cancelar o vale</BotaoAcao>}
          </div>
        )}
      </Bloco>
      {mudando && (
        <JanelaForm titulo="Mudar a validade" sobre={`Vale ${formatarCodigo(v.codigo)}, hoje vale até ${dataBR(v.validade)}`} acao={async (fd) => prorrogarVale(v.id, String(fd.get("validade") ?? ""))}
          aoSalvar={() => { setMudando(false); router.refresh(); }} onFechar={() => setMudando(false)}>
          <Campo rotulo="Vale até"><input type="date" name="validade" required min={hoje} defaultValue={validadePadrao(3)} className="campo w-full" /></Campo>
        </JanelaForm>
      )}
    </PainelAoLado>
  );
}
