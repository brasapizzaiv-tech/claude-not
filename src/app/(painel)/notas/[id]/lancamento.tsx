"use client";

// "Lançar a conta": fornecedor, mês da despesa, vencimento ou parcelas, e o botão.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Chave } from "@/components/chave";
import { Combobox } from "@/components/combobox";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Campo, Etiqueta } from "@/components/pecas";
import { listaDeNotas, notasDoMesmoBoleto, type NotaIrma } from "@/lib/boleto-junto";
import { dataBR, moedaBR } from "@/lib/format";
import type { Parcela } from "@/lib/nota-parcelas";
import { criarEVincularFornecedor, definirCategoriaNota, definirTipoNota, lancarNota, vincularFornecedorNota } from "../actions";
import { JanelaBoleto, textoDoBoleto } from "./janela-boleto";
import { JanelaParcelas } from "./janela-parcelas";

export type CategoriaDre = { id: string; grupo: string; nome: string };
const NOME = "mb-1 text-xs font-medium text-texto-suave";

export function LancamentoNota({ notaId, numero, situacao, semConta, lancadaEm, fornecedor, emitNome, emitCnpj, vencimento, mes, fornecedores, tipo, dreCategoriaId, categorias, parcelas, valorNota, valorBoleto, irmas, semProduto }: {
  notaId: string;
  numero: string | null;
  situacao: string;
  /** Marcada como lançada, mas a conta a pagar não existe (apagada numa limpeza). */
  semConta: boolean;
  lancadaEm: string | null;
  fornecedor: { id: string; nome: string } | null;
  emitNome: string | null;
  emitCnpj: string | null;
  vencimento: string | null;
  mes: string;
  fornecedores: { id: string; nome: string }[];
  tipo: string;
  dreCategoriaId: string | null;
  categorias: CategoriaDre[];
  parcelas: Parcela[];
  valorNota: number;
  valorBoleto: number | null;
  irmas: NotaIrma[];
  semProduto: number;
}) {
  const router = useRouter();
  const [venc, setVenc] = useState(vencimento ?? "");
  const [comp, setComp] = useState(mes);
  const [parcelar, setParcelar] = useState(true);
  const [trocando, setTrocando] = useState(false);
  const [escolhido, setEscolhido] = useState(fornecedor?.id ?? "");
  const [novoNome, setNovoNome] = useState<string | null>(null);
  const [cat, setCat] = useState(dreCategoriaId ?? "");
  const [fixada, setFixada] = useState(false);
  const [janela, setJanela] = useState<"boleto" | "parcelas" | null>(null);

  const lancada = situacao === "lancada" && !semConta;
  const servico = tipo === "servico", temParcelas = parcelas.length > 1, emVezes = temParcelas && parcelar;
  const boleto = textoDoBoleto(valorNota, valorBoleto, irmas);
  const parecem = !emVezes && valorBoleto !== null && !irmas.some((n) => n.junta) ? notasDoMesmoBoleto(valorBoleto, { valor: valorNota }, irmas) : [];
  const falta = !fornecedor ? "Escolha o fornecedor para poder lançar." : servico && !cat ? "Escolha a despesa para poder lançar." : null;

  async function ligar() {
    if (await gravar(() => vincularFornecedorNota(notaId, escolhido || null))) { setTrocando(false); router.refresh(); }
  }
  async function cadastrar() {
    if (await gravar(async () => { const r = await criarEVincularFornecedor(notaId, novoNome!.trim(), emitCnpj); return r.ok ? { ok: true as const } : { ok: false as const, mensagem: r.erro }; })) { setNovoNome(null); setTrocando(false); router.refresh(); }
  }
  async function mudarCategoria(id: string) {
    const antes = cat;
    setCat(id); setFixada(false);
    if (!(await gravar(() => definirCategoriaNota(notaId, id || null)))) setCat(antes);
  }

  return (
    <section aria-labelledby="titulo-lancar" className="cartao px-5 py-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="titulo-lancar" className="font-numero text-lg font-bold text-texto">Lançar a conta</h2>
        {lancada && <Etiqueta tom="ok">Lançada{lancadaEm ? ` ${dataBR(lancadaEm).slice(0, 5)}` : ""}</Etiqueta>}{situacao === "cancelada" && <Etiqueta tom="neutra">Cancelada</Etiqueta>}
      </div>
      <p className="numero-grande mt-1 text-[32px]">{moedaBR(valorNota)}</p>
      {boleto && <p className="text-[14.5px] text-texto-suave">{boleto}</p>}

      <div className="mt-4 grid gap-3.5">
        {fornecedor && !trocando ? (
          <div><p className={NOME}>Fornecedor</p><div className="flex items-center justify-between gap-3"><span className="min-w-0 text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{fornecedor.nome}</span><button type="button" onClick={() => setTrocando(true)} className="btn-mini">Trocar</button></div></div>
        ) : novoNome !== null ? (
          <div>
            <Campo rotulo="Nome do fornecedor novo" dica={emitCnpj ? `Entra com o CNPJ da nota, ${emitCnpj}.` : "A nota não tem CNPJ."}><input value={novoNome} onChange={(e) => setNovoNome(e.target.value)} maxLength={120} className="campo w-full" /></Campo>
            <div className="mt-2 flex flex-wrap gap-2"><BotaoAcao aoClicar={cadastrar} disabled={!novoNome.trim()} className="btn-grafite">Cadastrar e usar</BotaoAcao><button type="button" onClick={() => setNovoNome(null)} className="btn-mini">Voltar</button></div>
          </div>
        ) : (
          <div>
            {!fornecedor && <p className="mb-2 text-[14.5px] text-urgente-texto">Não reconheci o fornecedor{emitCnpj ? ` pelo CNPJ ${emitCnpj}` : ""}. Escolha na lista ou cadastre: nas próximas notas ele já vem.</p>}
            <p className={NOME}><label htmlFor="fornecedor-nota">Fornecedor</label></p>
            <Combobox id="fornecedor-nota" options={fornecedores.map((f) => ({ value: f.id, label: f.nome }))} value={escolhido} onChange={setEscolhido} placeholder="Escolher o fornecedor" className="campo w-full" />
            <div className="mt-2 flex flex-wrap gap-2">
              <BotaoAcao aoClicar={ligar} disabled={!escolhido} className="btn-grafite">Usar este</BotaoAcao>
              <button type="button" onClick={() => setNovoNome(emitNome ?? "")} className="btn-mini">Cadastrar novo</button>
              {fornecedor && <button type="button" onClick={() => { setTrocando(false); setEscolhido(fornecedor.id); }} className="btn-mini">Voltar</button>}
            </div>
          </div>
        )}

        <div className="grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] gap-3">
          <Campo rotulo="Mês da despesa"><input type="month" value={comp} disabled={lancada} onChange={(e) => setComp(e.target.value)} className="campo w-full" /></Campo>
          <Campo rotulo="Tipo">
            <select value={tipo} disabled={lancada} onChange={async (e) => { const t = e.target.value; if (await gravar(() => definirTipoNota(notaId, t))) router.refresh(); }} className="campo w-full"><option value="mercadoria">Mercadoria</option><option value="servico">Serviço</option></select>
          </Campo>
        </div>

        {servico && (
          <div>
            <p className={NOME}><label htmlFor="despesa-nota">Despesa (DRE)</label></p>
            <Combobox id="despesa-nota" options={categorias.map((c) => ({ value: c.id, label: `${c.grupo}: ${c.nome}` }))} value={cat} onChange={mudarCategoria} placeholder="Escolher a despesa" disabled={lancada} className="campo w-full" />
            {cat && fornecedor && <BotaoAcao disabled={fixada} className="btn-mini mt-2" aoClicar={async () => { if (await gravar(() => definirCategoriaNota(notaId, cat, true))) setFixada(true); }}>{fixada ? "As próximas já vêm assim" : "Usar sempre para este fornecedor"}</BotaoAcao>}
          </div>
        )}

        <div className="rounded-controle bg-superficie-suave p-3.5">
          {temParcelas && <Chave largo ligado={parcelar} disabled={lancada} rotulo={`Em ${parcelas.length} vezes`} detalhe="Uma conta a pagar por parcela" aoMudar={(v) => setParcelar(v)} />}
          {emVezes ? (
            <ul className="mt-1">{parcelas.map((p, i) => <li key={i} className="flex items-baseline justify-between gap-3 py-1 text-[15px] text-texto"><span>{p.vencimento ? dataBR(p.vencimento) : "Sem vencimento"}</span><span className="font-numero font-semibold">{moedaBR(p.valor)}</span></li>)}</ul>
          ) : <Campo rotulo="Vence em" className={temParcelas ? "mt-2" : ""}><input type="date" value={venc} disabled={lancada} onChange={(e) => setVenc(e.target.value)} className="campo w-full" /></Campo>}
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={() => setJanela("parcelas")} className="btn-mini">{temParcelas ? "Mudar as parcelas" : "Dividir em parcelas"}</button>
            {!emVezes && <button type="button" onClick={() => setJanela("boleto")} className="btn-mini">Boleto com outro valor</button>}
          </div>
          {parecem.length > 0 && <p className="mt-3 text-[14.5px] text-texto"><Icone nome="alerta" tamanho={16} className="mr-1.5" />Este boleto parece juntar {listaDeNotas([numero, ...parecem.map((n) => n.numero)])}. Se for o mesmo, junte em “Boleto com outro valor”: senão ele aparece uma vez para cada nota.</p>}
        </div>
      </div>

      {semConta && <p className="mt-3.5 rounded-controle bg-urgente-fundo px-3 py-2.5 text-[14.5px] text-urgente-texto">Esta nota está marcada como lançada, mas não tem conta a pagar. Confira o vencimento e lance, só se o pagamento já não estiver lançado por fora.</p>}
      {situacao === "cancelada" && <p className="mt-3.5 text-[14.5px] text-texto-suave">Foi marcada como cancelada por engano? Lance por aqui e ela volta.</p>}
      {!lancada && (
        <>
          <BotaoAcao disabled={!!falta} className="btn-principal mt-4 w-full" aoClicar={async () => {
            if (await gravar(() => lancarNota(notaId, { vencimento: venc || null, competencia: comp || null, parcelar: emVezes }))) router.refresh();
          }}>Lançar no financeiro</BotaoAcao>
          {(falta || (!servico && semProduto > 0)) && <p className="mt-2 text-[13.5px] text-texto-suave">{falta ?? `${semProduto === 1 ? "Um item ainda está" : `${semProduto} itens ainda estão`} sem produto. Dá para lançar assim, mas ${semProduto === 1 ? "ele entra" : "eles entram"} em “Compras”.`}</p>}
        </>
      )}
      {janela === "boleto" && <JanelaBoleto notaId={notaId} numero={numero} valorNota={valorNota} valorBoleto={valorBoleto} irmas={irmas} vencimento={venc || null} onFechar={() => setJanela(null)} />}
      {janela === "parcelas" && <JanelaParcelas notaId={notaId} valorNota={valorNota} vencimento={venc || null} parcelas={parcelas} lancada={lancada} onFechar={() => setJanela(null)} />}
    </section>
  );
}
