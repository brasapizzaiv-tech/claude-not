"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Topo } from "@/components/financeiro-pecas";
import { useAosPoucos, Vazio } from "@/components/lista-com-resumo";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Bloco, CabecaPainel, linhaDaLista, NOME_DA_LINHA, Numeros, usePainelAberto } from "@/components/painel-pecas";
import { Campo, Etiqueta, Filtro, Filtros } from "@/components/pecas";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { moedaBR } from "@/lib/format";
import { estornarPix } from "../../pix-actions";

export type PixLinha = {
  txid: string; valor: number; origem: "Caixa" | "Balcão" | "Delivery"; status: string;
  /** A referência: "Comanda 512". */
  nome: string;
  quando: string; devolvido: number;
  devolucoes: { id: string; valor: number; motivo: string; em: string; status: string }[];
};
type Ver = "todos" | "devolvidos" | "naoPagos";
const GRADE = "grid min-h-[54px] items-center gap-x-3 px-5 py-2 grid-cols-[minmax(0,1fr)_auto] @[640px]:grid-cols-[104px_76px_minmax(0,1fr)_104px_172px]";
/** O que o banco respondeu, quando ainda não terminou (ou não deu certo). */
const SITUACAO_DEV: Record<string, string> = { EM_PROCESSAMENTO: " (o banco está processando)", NAO_REALIZADO: " (o banco não fez)" };
const resta = (l: PixLinha) => Math.round((l.valor - l.devolvido) * 100) / 100;
const quantos = (n: number) => `${n.toLocaleString("pt-BR")} Pix`;

function Situacao({ l }: { l: PixLinha }) {
  if (l.status === "pago") return l.devolvido > 0 ? <Etiqueta tom="urgente">Devolvido {moedaBR(l.devolvido)}</Etiqueta> : <Etiqueta tom="ok">Pago</Etiqueta>;
  return l.status === "cancelado" ? <Etiqueta tom="neutra">Não pagou</Etiqueta> : <Etiqueta tom="info">Esperando</Etiqueta>;
}

export function PixLista({ linhas, dias, banco, teste }: { linhas: PixLinha[]; dias: number; banco: string; teste: boolean }) {
  const { aberto, abrir, fechar, setSujo } = usePainelAberto("a devolução");
  const [ver, setVer] = useState<Ver>("todos");
  const { cabem, mais } = useAosPoucos();
  const cabe: Record<Ver, (l: PixLinha) => boolean> = { todos: () => true, devolvidos: (l) => l.devolvido > 0, naoPagos: (l) => l.status !== "pago" };
  const quantas = (v: Ver) => linhas.filter(cabe[v]).length;
  const vistas = linhas.filter(cabe[ver]), pagos = linhas.filter((l) => l.status === "pago"), escolhido = linhas.find((l) => l.txid === aberto);
  return (
    <div className="pagina">
      <Topo titulo="Pix recebidos" sobre={`QR do caixa, do balcão e do app, pelo ${banco}`}>{teste && <Etiqueta tom="aviso">Banco em modo de teste</Etiqueta>}</Topo>
      <div className="mb-4 flex flex-wrap gap-x-6 gap-y-2">
        <Filtros rotulo="Período" rola className="max-w-full">{[1, 7, 30].map((d) => <Filtro key={d} ativo={dias === d} href={`/salao/caixa/pix?dias=${d}`}>{d === 1 ? "Hoje" : `${d} dias`}</Filtro>)}</Filtros>
        <Filtros rotulo="Mostrar" rola className="max-w-full">
          <Filtro ativo={ver === "todos"} contador={linhas.length} aoClicar={() => setVer("todos")}>Todos</Filtro>
          <Filtro ativo={ver === "devolvidos"} contador={quantas("devolvidos")} aoClicar={() => setVer("devolvidos")}>Devolvidos</Filtro>
          <Filtro ativo={ver === "naoPagos"} contador={quantas("naoPagos")} aoClicar={() => setVer("naoPagos")}>Não pagos</Filtro>
        </Filtros>
      </div>
      <Numeros itens={[
        { nome: "Recebido", valor: moedaBR(pagos.reduce((s, l) => s + l.valor, 0)), sobre: quantos(pagos.length), destaque: true },
        { nome: "Devolvido", valor: moedaBR(pagos.reduce((s, l) => s + l.devolvido, 0)), sobre: quantos(quantas("devolvidos")) },
      ]} />
      <div className="flex gap-4">
        <section aria-label="Pix" className="cartao @container min-w-0 flex-1 self-start overflow-hidden">
          <div aria-hidden className={`${GRADE} rotulo !min-h-10 @max-[640px]:hidden`}><span>Quando</span><span>De onde</span><span>Referência</span><span className="text-right">Valor</span><span /></div>
          {!vistas.length && <Vazio texto={ver === "devolvidos" ? "Nenhum Pix devolvido neste período." : ver === "naoPagos" ? "Todos os Pix deste período foram pagos." : "Nenhum Pix neste período."} />}
          <ul>
            {cabem(vistas).map((l) => (
              <li key={l.txid} className={`relative ${GRADE} ${linhaDaLista(aberto === l.txid)}`}>
                <span className="text-[14.5px] text-texto-suave @max-[640px]:hidden">{l.quando}</span>
                <span className="text-[14.5px] text-texto-suave @max-[640px]:hidden">{l.origem}</span>
                <div className="min-w-0"><button type="button" aria-expanded={aberto === l.txid} onClick={() => abrir(aberto === l.txid ? null : l.txid)} className={NOME_DA_LINHA}>{l.nome}</button><p className="text-[13.5px] text-texto-suave @[640px]:hidden">{l.quando}, {l.origem.toLowerCase()}</p></div>
                <div className="text-right"><span className="font-numero text-[15.5px] font-semibold text-texto">{moedaBR(l.valor)}</span><p className="mt-1 @[640px]:hidden"><Situacao l={l} /></p></div>
                <span className="text-right @max-[640px]:hidden"><Situacao l={l} /></span>
              </li>
            ))}
          </ul>
          {mais(vistas)}
        </section>
        {escolhido && <Painel key={escolhido.txid} l={escolhido} aoMudar={() => setSujo(true)} aoFechar={() => abrir(null)} aoGravar={fechar} />}
      </div>
    </div>
  );
}

function Painel({ l, aoMudar, aoFechar, aoGravar }: { l: PixLinha; aoMudar: () => void; aoFechar: () => void; aoGravar: () => void }) {
  const router = useRouter();
  const [valor, setValor] = useState(resta(l).toFixed(2).replace(".", ",")), [motivo, setMotivo] = useState("");
  const v = Math.round(dinheiroOuZero(valor) * 100) / 100;
  const falta = !(v > 0) ? "Escreva o valor" : v > resta(l) + 0.005 ? `Dá para devolver até ${moedaBR(resta(l))}` : motivo.trim().length < 3 ? "Escreva o motivo" : null;
  const onde = { Caixa: "no caixa", "Balcão": "no balcão", Delivery: "no delivery" }[l.origem];

  async function devolver() {
    if (!(await confirmar(`Devolver ${moedaBR(v)} para quem pagou este Pix?`, { detalhe: "Não dá para desfazer.", okTexto: `Devolver ${moedaBR(v)}` }))) return;
    try {
      const r = await estornarPix(l.txid, v, motivo.trim());
      if (!r.ok) { await avisar(r.erro); return; }
      aoGravar();
      router.refresh();
      void avisar(`Devolução de ${moedaBR(v)} enviada.`, `O dinheiro volta para a conta de quem pagou.${r.status === "NAO_REALIZADO" ? " O banco respondeu que não fez: confira no extrato." : r.status === "EM_PROCESSAMENTO" ? " O banco está processando." : ""}`);
    } catch (e) {
      if (String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_")) throw e;
      await avisar("Sem conexão.", "Atualize a página e veja se a devolução saiu antes de tentar de novo.");
    }
  }
  return (
    <PainelAoLado rotuladoPor="titulo-pix" aoFechar={aoFechar}>
      <CabecaPainel id="titulo-pix" titulo={l.nome} sobre={`${l.status === "pago" ? "Pago em" : l.status === "cancelado" ? "Não foi pago. QR de" : "Esperando o pagamento. QR de"} ${l.quando}, ${onde}`} aoFechar={aoFechar} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Bloco><p className="numero-grande text-[30px] leading-tight text-texto">{moedaBR(l.valor)}</p>{l.devolvido > 0 && <p className="mt-1 text-[14.5px] text-texto-suave">{resta(l) > 0.005 ? `Já voltou ${moedaBR(l.devolvido)}. Ficou ${moedaBR(resta(l))}.` : "Voltou inteiro para o cliente."}</p>}</Bloco>
        {l.devolucoes.length > 0 && <Bloco titulo="Já devolvido"><ul className="space-y-2">{l.devolucoes.map((d) => <li key={d.id} className="flex justify-between gap-4 text-[14.5px]"><span className="min-w-0 text-texto-suave [overflow-wrap:anywhere]">{d.em}, {d.motivo}{SITUACAO_DEV[d.status] ?? ""}</span><span className="whitespace-nowrap font-numero font-semibold text-texto">{moedaBR(d.valor)}</span></li>)}</ul></Bloco>}
        {l.status === "pago" && resta(l) > 0.005 && (
          <Bloco titulo="Devolver ao cliente">
            <div className="space-y-3" onChange={aoMudar}>
              <Campo rotulo="Valor"><input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" className="campo w-full text-right font-numero" /></Campo>
              <Campo rotulo="Motivo"><input value={motivo} onChange={(e) => setMotivo(e.target.value)} placeholder="Ex.: cobrado errado" className="campo w-full" /></Campo>
            </div>
            <p className="my-3 text-[13.5px] leading-snug text-texto-suave">O dinheiro volta para a conta de quem pagou, até 90 dias depois. A comanda e o caixa não mudam.</p>
            <BotaoAcao aoClicar={devolver} disabled={!!falta} className="btn-secundario w-full">{falta ?? `Devolver ${moedaBR(v)}`}</BotaoAcao>
          </Bloco>
        )}
      </div>
    </PainelAoLado>
  );
}
