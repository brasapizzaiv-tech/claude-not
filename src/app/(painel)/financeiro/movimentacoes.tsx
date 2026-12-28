"use client";

// Movimentações (Etapa 7, dez/2026): os três números do mês, uma lista só e o painel
// "+ Lançar" ao lado. O faturamento entra como linha automática (mesma fonte do DRE).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { confirmar } from "@/components/dialogo";
import { Icone } from "@/components/icone";
import { PainelLancamento, type CategoriaDoPainel, type LancamentoEditavel } from "@/components/painel-lancamento";
import { useSairSemSalvar } from "@/components/usar-sair-sem-salvar";
import { lerDinheiro } from "@/lib/dinheiro";
import { dataBR, moedaBR } from "@/lib/format";
import { rotuloMes } from "@/lib/lancamento";

export type LinhaMov = {
  id: string; dia: string; nome: string; detalhe: string; busca?: string; valor: number; entrada: boolean;
  /** Ainda não pago (ou não recebido). */
  aberta: boolean;
  vencimento?: string | null;
  /** Só o lançamento manual se corrige aqui. */
  editavel: LancamentoEditavel | null;
};

const norm = (s: string) => (s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const semMoeda = (n: number) => Math.abs(n).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
type Lado = "tudo" | "entradas" | "saidas";

function Numero({ rotulo, valor, nota, destaque }: { rotulo: string; valor: number; nota: string; destaque?: boolean }) {
  return (
    <div className={`min-w-0 rounded-cartao px-4 py-4 sm:px-5 ${destaque ? "col-span-2 bg-destaque lg:col-span-1" : "cartao"}`}>
      <p className="text-sm font-semibold text-texto">{rotulo}</p>
      <p className={`numero-grande mt-1 whitespace-nowrap text-[clamp(19px,5.4vw,30px)] lg:text-[clamp(22px,2vw,30px)] ${destaque && valor < 0 ? "text-urgente-texto" : "text-texto"}`}>{valor < 0 ? "−" : ""}R$ {semMoeda(valor)}</p>
      <p className="mt-0.5 text-[13.5px] text-texto-suave">{nota}</p>
    </div>
  );
}

export function Movimentacoes({ mes, nomeDoMes, anterior, proximo, hoje, soma, semTaxaDosCartoes, linhas, categorias }: {
  mes: string; nomeDoMes: string; anterior: string; proximo: string; hoje: string;
  soma: { entrou: number; saiu: number; sobrou: number };
  /** O DRE ainda desconta a taxa das maquininhas, que não é um lançamento. */
  semTaxaDosCartoes: boolean;
  linhas: LinhaMov[];
  categorias: CategoriaDoPainel[];
}) {
  const router = useRouter();
  const [busca, setBusca] = useState("");
  const [lado, setLado] = useState<Lado>("tudo");
  const [painel, setPainel] = useState<null | "novo" | LancamentoEditavel>(null);
  const [recado, setRecado] = useState<{ texto: string; mes: string } | null>(null);
  const [sujo, setSujo] = useState(false);
  useSairSemSalvar(sujo, painel && painel !== "novo" ? painel.descricao || painel.categoria_nome || "um lançamento" : "lançamento novo", { trocaZera: true });

  const contagem = { tudo: linhas.length, entradas: linhas.filter((l) => l.entrada).length, saidas: linhas.filter((l) => !l.entrada).length };
  const filtradas = useMemo(() => {
    const q = norm(busca.trim());
    // Número digitado ("1.250,00", "150") também acha pelo valor.
    const n = /^[\d.,]+$/.test(q) ? lerDinheiro(q) : null;
    return linhas.filter((l) =>
      (lado === "tudo" || l.entrada === (lado === "entradas")) &&
      (!q || norm(`${l.nome} ${l.detalhe} ${l.busca ?? ""}`).includes(q) || (n != null && n > 0 && Math.abs(Math.abs(l.valor) - n) < 0.005)));
  }, [busca, lado, linhas]);
  const filtrando = lado !== "tudo" || busca.trim() !== "";
  const totalFiltrado = filtradas.reduce((s, l) => s + (l.entrada ? l.valor : -l.valor), 0);

  async function abrir(qual: "novo" | LancamentoEditavel) {
    if (painel && sujo && !(await confirmar("Trocar de lançamento?", { detalhe: "O que você digitou no painel se perde.", okTexto: "Trocar" }))) return;
    setRecado(null);
    setPainel(qual);
  }

  const editando = painel && painel !== "novo" ? painel.id : null;
  return (
    <div className="pagina">
      <div className="mb-[18px] flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="titulo-pagina mr-auto sm:mr-0">Movimentações</h1>
        <div className="order-3 flex items-center gap-1 sm:order-none">
          <Link href={`/financeiro?mes=${anterior}`} aria-label="Mês anterior" className="btn-secundario" style={{ width: 46, padding: 0 }}><Icone nome="voltar" tamanho={18} /></Link>
          <span className="min-w-36 px-1 text-center text-[15px] font-semibold text-texto first-letter:uppercase">{nomeDoMes}</span>
          <Link href={`/financeiro?mes=${proximo}`} aria-label="Próximo mês" className="btn-secundario" style={{ width: 46, padding: 0 }}><Icone nome="seguir" tamanho={18} /></Link>
        </div>
        <Link href={`/financeiro/dre?mes=${mes}`} className="btn-secundario order-4 ml-auto sm:order-none">Ver DRE</Link>
        <button type="button" onClick={() => abrir("novo")} aria-expanded={painel === "novo"} className="btn-principal">+ Lançar</button>
      </div>

      <div className="flex gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 lg:gap-3.5">
            <Numero rotulo="Entrou" valor={soma.entrou} nota="faturamento e outras receitas" />
            <Numero rotulo="Saiu" valor={soma.saiu} nota="contas do mês, pagas ou não" />
            <Numero rotulo="Sobrou" valor={soma.sobrou} nota={semTaxaDosCartoes ? "sem a taxa dos cartões; o oficial é o DRE" : "o resultado oficial é o do DRE"} destaque />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input aria-label="Buscar por descrição, categoria, fornecedor ou valor" value={busca} onChange={(e) => setBusca(e.target.value)}
              placeholder="Descrição, categoria ou fornecedor" className="campo min-w-0 flex-1 basis-64" style={{ height: 48 }} />
            {([["tudo", "Tudo"], ["entradas", "Entradas"], ["saidas", "Saídas"]] as const).map(([v, r]) => (
              <button key={v} type="button" aria-pressed={lado === v} onClick={() => setLado(v)} className="filtro">{r} <span className="filtro-contador">{contagem[v]}</span></button>
            ))}
          </div>

          {recado && (!painel || recado.mes !== mes) && (
            <p role="status" className="flex flex-wrap items-center gap-3 rounded-controle bg-ok-fundo px-4 py-2.5 text-sm font-semibold text-ok-texto">
              {recado.texto}
              {recado.mes !== mes && <Link href={`/financeiro?mes=${recado.mes}`} className="link">Ficou em {rotuloMes(recado.mes)}</Link>}
            </p>
          )}

          {filtrando && filtradas.length > 0 && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-texto-suave">
              <span>{filtradas.length} de {linhas.length}</span>
              <span className="font-numero font-bold text-texto">{totalFiltrado < 0 ? "− " : ""}{moedaBR(Math.abs(totalFiltrado))}</span>
              <button type="button" onClick={() => { setBusca(""); setLado("tudo"); }} className="btn-mini ml-auto">Limpar</button>
            </p>
          )}

          {filtradas.length === 0 ? (
            <div className="cartao p-10 text-center text-texto-suave">
              {filtrando ? (
                <>
                  <p>Nada encontrado{busca.trim() ? <> para <b className="text-texto">{busca.trim()}</b></> : null} em {nomeDoMes}.</p>
                  <button type="button" onClick={() => { setBusca(""); setLado("tudo"); }} className="btn-mini mt-3">Limpar</button>
                </>
              ) : <p>Nada em {nomeDoMes} ainda. Toque em “+ Lançar” para começar.</p>}
            </div>
          ) : (
            <ul className="cartao px-3 py-2 sm:px-5">
              {filtradas.map((l) => {
                const sinal = l.entrada ? l.valor : -l.valor;
                return (
                  <li key={l.id} aria-current={editando === l.id || undefined}
                    className={`flex min-h-[66px] items-center gap-3.5 border-t border-borda py-2 first:border-t-0 ${editando === l.id ? "-mx-2 rounded-controle bg-destaque px-2" : ""}`}>
                    <span className="hidden w-[52px] shrink-0 text-[14.5px] text-texto-suave sm:block">{dataBR(l.dia).slice(0, 5)}</span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{l.nome}</p>
                      <p className="text-[13.5px] text-texto-suave">
                        <span className="sm:hidden">{dataBR(l.dia).slice(0, 5)} · </span>{l.detalhe}
                        {l.aberta && <> · <span className="font-semibold text-aviso-texto">{l.entrada ? "a receber" : "a pagar"}{l.vencimento ? `, vence ${dataBR(l.vencimento).slice(0, 5)}` : ""}</span></>}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row sm:items-center sm:gap-3.5">
                      <span className={`whitespace-nowrap text-right font-numero text-[17px] font-bold ${sinal > 0 ? "text-ok-texto" : "text-texto"}`}>{sinal < 0 ? "− " : ""}{semMoeda(l.valor)}</span>
                      <span className="flex justify-end sm:w-[84px]">
                        {l.editavel
                          ? <button type="button" onClick={() => abrir(l.editavel!)} aria-label={`Editar ${l.nome}`} className="btn-mini">Editar</button>
                          : <span className="text-[13.5px] text-texto-fraco">automático</span>}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {painel && (
          <PainelLancamento
            key={painel === "novo" ? "novo" : painel.id}
            mes={mes}
            hoje={hoje}
            categorias={categorias}
            editar={painel === "novo" ? undefined : painel}
            aoSujar={setSujo}
            aoFechar={() => setPainel(null)}
            aoGravar={(texto, mesDele, fechar) => { setRecado({ texto, mes: mesDele }); if (fechar) setPainel(null); router.refresh(); }}
          />
        )}
      </div>
    </div>
  );
}
