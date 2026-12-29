"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Foco, Topo } from "@/components/financeiro-pecas";
import { Icone } from "@/components/icone";
import { ListaComResumo, useAosPoucos, Vazio } from "@/components/lista-com-resumo";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Bloco, CabecaPainel, Escolha, linhaDaLista, NOME_DA_LINHA, usePainelAberto } from "@/components/painel-pecas";
import { Campo, Filtro, Filtros } from "@/components/pecas";
import { dinheiroOuZero } from "@/lib/dinheiro";
import { moedaBR } from "@/lib/format";
import { baixarFiadoSemCaixa, receberFiado } from "../../actions";

export type ClienteFiado = {
  id: string; nome: string; telefone: string; saldo: number;
  /** Dia da última compra fiada: "23/12". */
  ultima: string | null;
  historico: { id: string; debito: boolean; valor: number; texto: string }[];
};
const MOTIVOS = ["Troca de serviço", "Cortesia (família e amigos)", "Outro"];
const GRADE = "grid min-h-[56px] items-center gap-x-3 px-5 py-2 grid-cols-[minmax(0,1fr)_auto_20px] @[560px]:grid-cols-[minmax(0,1fr)_130px_130px_20px]";
const semAcento = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const deve = (c: ClienteFiado) => c.saldo > 0.005;
const emCampo = (n: number) => n.toFixed(2).replace(".", ",");

export function FiadoClient({ clientes, formas }: { clientes: ClienteFiado[]; formas: string[] }) {
  const { aberto, abrir, fechar, setSujo } = usePainelAberto("o recebimento");
  const [soAberto, setSoAberto] = useState(true), [busca, setBusca] = useState("");
  const { cabem, mais } = useAosPoucos();
  const q = semAcento(busca.trim()), numeros = busca.replace(/\D/g, "");
  const achados = clientes.filter((c) => !q || semAcento(c.nome).includes(q) || (numeros.length >= 3 && c.telefone.replace(/\D/g, "").includes(numeros)));
  const devendo = achados.filter(deve), vistos = soAberto ? devendo : achados;
  const emAberto = clientes.filter(deve), escolhido = clientes.find((c) => c.id === aberto);

  return (
    <div className="pagina">
      <Topo titulo="Fiado" />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Filtros rotulo="Mostrar" rola className="max-w-full">
          <Filtro ativo={soAberto} contador={devendo.length} aoClicar={() => setSoAberto(true)}>Em aberto</Filtro>
          <Filtro ativo={!soAberto} contador={achados.length} aoClicar={() => setSoAberto(false)}>Todos</Filtro>
        </Filtros>
        <input type="search" aria-label="Buscar por nome ou telefone" placeholder="Nome ou telefone" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 flex-1 basis-56" />
      </div>
      <ListaComResumo
        foco={<Foco nome="A receber" valor={moedaBR(emAberto.reduce((s, c) => s + c.saldo, 0))} sobre={`${emAberto.length} ${emAberto.length === 1 ? "cliente" : "clientes"}.`} />}
        painel={escolhido && <Painel key={escolhido.id} c={escolhido} formas={formas} aoMudar={() => setSujo(true)} aoFechar={() => abrir(null)} aoGravar={fechar} />}>
        <section aria-label="Clientes" className="cartao @container overflow-hidden">
          <div aria-hidden className={`${GRADE} rotulo !min-h-10`}><span>Cliente</span><span className="@max-[560px]:hidden">Última compra</span><span className="text-right">Deve</span><span /></div>
          {!vistos.length && <Vazio texto={q ? "Nenhum cliente com esse nome ou telefone." : soAberto ? "Ninguém deve agora." : "Nenhum cliente comprou fiado ainda."} outros={q && soAberto ? [{ nome: "Todos", n: achados.length, ir: () => setSoAberto(false) }] : []} />}
          <ul>
            {cabem(vistos).map((c) => (
              <li key={c.id} className={`relative ${GRADE} ${linhaDaLista(aberto === c.id)}`}>
                <div className="min-w-0"><button type="button" aria-expanded={aberto === c.id} onClick={() => abrir(aberto === c.id ? null : c.id)} className={NOME_DA_LINHA}>{c.nome}</button>{c.telefone && <p className="text-[13.5px] text-texto-suave">{c.telefone}</p>}</div>
                <span className="text-[14.5px] text-texto-suave @max-[560px]:hidden">{c.ultima}</span>
                <div className="text-right">
                  {deve(c) ? <span className="font-numero text-[15.5px] font-semibold text-texto">{moedaBR(c.saldo)}</span> : <span className="text-[14.5px] text-texto-suave">{c.saldo < -0.005 ? `Crédito ${moedaBR(-c.saldo)}` : "Nada"}</span>}
                  {c.ultima && <p className="text-[13.5px] text-texto-suave @[560px]:hidden">{c.ultima}</p>}
                </div>
                <Icone nome="seguir" tamanho={18} className="text-texto-suave" />
              </li>
            ))}
          </ul>
          {mais(vistos)}
        </section>
      </ListaComResumo>
    </div>
  );
}

function Painel({ c, formas, aoMudar, aoFechar, aoGravar }: { c: ClienteFiado; formas: string[]; aoMudar: () => void; aoFechar: () => void; aoGravar: () => void }) {
  const router = useRouter();
  const [baixa, setBaixa] = useState(false), [valor, setValor] = useState(emCampo(Math.max(0, c.saldo)));
  const [forma, setForma] = useState(formas[0] ?? "Dinheiro"), [motivo, setMotivo] = useState(MOTIVOS[0]), [outro, setOutro] = useState("");
  const v = Math.round(dinheiroOuZero(valor) * 100) / 100, passa = v > c.saldo + 0.005;
  const texto = motivo === "Outro" ? outro.trim() : motivo;
  const falta = !(v > 0) ? "Escreva o valor" : baixa && passa ? `Passa do que deve (${moedaBR(c.saldo)})` : baixa && texto.length < 3 ? "Escreva o motivo" : null;

  async function salvar() {
    if (baixa) {
      if (!(await confirmar(`Dar baixa de ${moedaBR(v)} no saldo de ${c.nome}, sem entrar no caixa?`, { detalhe: `Motivo: ${texto}. Nada entra no caixa nem no faturamento.`, okTexto: "Dar baixa" }))) return;
    } else if (passa && !(await confirmar(`${moedaBR(v)} é mais do que ${c.nome} deve (${moedaBR(c.saldo)}). Receber mesmo assim?`, { okTexto: "Receber" }))) return;
    let r: { ok: boolean; mensagem?: string };
    try {
      r = baixa ? await baixarFiadoSemCaixa(c.id, v, texto) : await receberFiado(c.id, v, forma);
    } catch (e) {
      if (String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_")) throw e;
      // Sem resposta não dá para saber: tentar de novo às cegas podia receber duas vezes.
      await avisar("Sem conexão.", "Atualize a tela e veja no histórico se entrou antes de tentar de novo.");
      return;
    }
    if (!r.ok) { await avisar(r.mensagem || "Não deu certo. Confira a internet e tente de novo."); return; }
    aoGravar();
    router.refresh();
    void avisar(baixa ? `Baixa de ${moedaBR(v)} no saldo de ${c.nome}.` : `Recebido ${moedaBR(v)} de ${c.nome} em ${forma}.`);
  }
  return (
    <PainelAoLado rotuladoPor="titulo-fiado" aoFechar={aoFechar} solto>
      <CabecaPainel id="titulo-fiado" titulo={c.nome} sobre={deve(c) ? `Deve ${moedaBR(c.saldo)}` : c.saldo < -0.005 ? `Tem ${moedaBR(-c.saldo)} de crédito` : "Não deve nada"} aoFechar={aoFechar} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        {deve(c) && (
          <Bloco>
            <div role="group" aria-label="O que fazer" className="mb-3 flex flex-wrap gap-2"><Escolha ligado={!baixa} aoTocar={() => setBaixa(false)}>Receber</Escolha><Escolha ligado={baixa} aoTocar={() => setBaixa(true)}>Dar baixa sem caixa</Escolha></div>
            <div className="grid grid-cols-2 gap-3" onChange={aoMudar}>
              <Campo rotulo="Valor"><input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" className="campo w-full text-right font-numero" /></Campo>
              {baixa
                ? <Campo rotulo="Motivo"><select value={motivo} onChange={(e) => setMotivo(e.target.value)} className="campo w-full">{MOTIVOS.map((m) => <option key={m}>{m}</option>)}</select></Campo>
                : <Campo rotulo="Forma"><select value={forma} onChange={(e) => setForma(e.target.value)} className="campo w-full">{formas.map((f) => <option key={f}>{f}</option>)}</select></Campo>}
              {baixa && motivo === "Outro" && <Campo rotulo="Qual o motivo?" className="col-span-2"><input value={outro} onChange={(e) => setOutro(e.target.value)} maxLength={120} className="campo w-full" /></Campo>}
            </div>
            <BotaoAcao aoClicar={salvar} disabled={!!falta} className="btn-principal mt-3 w-full">{falta ?? `${baixa ? "Dar baixa de" : "Receber"} ${moedaBR(v)}`}</BotaoAcao>
            {baixa && <p className="mt-3 text-[13.5px] leading-snug text-texto-suave">Para troca de serviço ou cortesia: tira do saldo e não entra no caixa nem no faturamento.</p>}
          </Bloco>
        )}
        <Bloco titulo="Histórico">
          <ul tabIndex={0} aria-label="Histórico (role para ver tudo)" className="max-h-80 overflow-y-auto max-[1199px]:max-h-none">
            {c.historico.map((h) => <li key={h.id} className="flex justify-between gap-4 py-1.5 text-[14.5px]"><span className="min-w-0 text-texto-suave [overflow-wrap:anywhere]">{h.texto}</span><span className={`whitespace-nowrap font-numero font-semibold ${h.debito ? "text-texto" : "text-ok-texto"}`}>{h.debito ? "+" : "−"} {moedaBR(h.valor)}</span></li>)}
          </ul>
        </Bloco>
      </div>
    </PainelAoLado>
  );
}
