"use client";

import { useState } from "react";
import { diaNome, dm, textoPedido, type CardapioDia, type PedidoKern } from "@/lib/kern-painel";
import { Escolha, Lateral, botaoEscolha, semAcento, useDados, useKern } from "./comum";

export type Dia = {
  hoje: string; hora: string; data: string; semana: string | null; soNesteDia: boolean; bloqueio: string | null; cardapio: CardapioDia;
  convenio: string; filiais: string[]; horaLimite: string; horaAbertura: string; horaEntrega: string;
  janela: { alvo: string; aberto: boolean; pedidos: number }; impressora: string | null; ultimaEtiqueta: string | null;
  permissoes: string[]; pedidos: PedidoKern[];
};
type Pessoa = { id: string; nome: string; matricula?: string };
const MAX_PORCOES = 4;

/** Lançar um pedido por alguém, ou editar o que a pessoa pediu. */
export function PedidoLateral({ dia, pedido, filialInicial, fechar, pronto }: { dia: Dia; pedido: PedidoKern | null; filialInicial: string; fechar: () => void; pronto: (texto: string) => void }) {
  const { entrada, chamar } = useKern();
  const { dados: pessoas, erro: erroPessoas } = useDados<Pessoa[]>("colaboradores");
  const [nome, setNome] = useState(pedido?.cliente ?? "");
  const [escolhida, setEscolhida] = useState<Pessoa | null>(null);
  const [matricula, setMatricula] = useState(pedido?.matricula ?? "");
  const [filial, setFilial] = useState(pedido?.filial ?? filialInicial);
  const [pratos, setPratos] = useState<string[]>(pedido?.pratos ?? []);
  const [proteina, setProteina] = useState<string | null>(pedido ? pedido.proteina : null);
  const [salada, setSalada] = useState<string | null>(pedido ? (pedido.salada ? "1" : "") : null);

  const total = pratos.length;
  // Prato de pedido antigo que saiu do cardápio continua na lista, para não sumir da edição.
  const opcoes = [...new Set([...dia.cardapio.pratos, ...pratos])];
  const proteinas = [...new Set([...dia.cardapio.proteinas, ...(pedido?.proteina ? [pedido.proteina] : [])])];
  const nomeSalada = pedido?.salada || dia.cardapio.salada;
  const jaTem = new Set(dia.pedidos.map((p) => p.colaboradorId).filter(Boolean));
  const busca = semAcento(nome.trim());
  const achadas = !pedido && !escolhida && busca.length > 1 ? (pessoas ?? []).filter((p) => semAcento(`${p.nome} ${p.matricula ?? ""}`).includes(busca)).slice(0, 8) : [];

  async function salvar() {
    if (!nome.trim()) throw new Error("Escreva o nome de quem vai comer.");
    if (!filial) throw new Error("Escolha a filial.");
    if (!total) throw new Error("Escolha pelo menos um prato.");
    if (proteinas.length && proteina === null) throw new Error("Escolha a proteína, ou toque em Sem proteína.");
    if (nomeSalada && salada === null) throw new Error("Escolha se vai salada.");
    const corpo = { filial, pratos, proteina: proteina ?? "", salada: salada ? nomeSalada : "" };
    if (pedido) {
      await chamar(`pedidos?id=${pedido.id}`, { ...corpo, cliente: nome.trim(), matricula: matricula.trim(), origem: pedido.origem ?? "" }, "PUT");
      return pronto("Pedido salvo");
    }
    // Digitou o nome inteiro e não tocou na lista: se só uma pessoa tem esse nome, é ela.
    const iguais = (pessoas ?? []).filter((p) => semAcento(p.nome.trim()) === busca);
    const quem = escolhida ?? (iguais.length === 1 ? iguais[0] : null);
    if (!quem && iguais.length > 1) throw new Error("Tem mais de uma pessoa com esse nome. Escolha na lista, pela matrícula.");
    if (!quem && entrada === "kern") throw new Error("Escolha a pessoa na lista que aparece ao digitar. Se não estiver nela, adicione em Funcionários.");
    const r = await chamar<{ numero: number | null }>("pedidos", {
      ...corpo, data: dia.data, cliente: quem?.nome ?? nome.trim(), matricula: quem ? (quem.matricula ?? "") : matricula.trim(), ...(quem ? { colaboradorId: quem.id } : {}),
    });
    const entregaCriada = entrada === "painel" && dia.data === dia.hoje && dia.hora >= "08:35";
    pronto(`Pedido lançado${r.numero != null ? `, nº ${r.numero}` : ""}.${entregaCriada ? " O pedido de entrega de hoje já foi criado: atualize em Ajustes." : ""}`);
  }

  return (
    <Lateral titulo={pedido ? "Editar pedido" : `Lançar pedido, ${diaNome(dia.data)} ${dm(dia.data)}`} fechar={fechar} salvar={salvar} okTexto={pedido ? "Salvar pedido" : "Lançar pedido"}>
      <div>
        <label htmlFor="k-nome" className="mb-1 block text-sm font-semibold">Funcionário</label>
        <input id="k-nome" className="campo w-full" autoComplete="off" placeholder="Digite o nome" value={nome} onChange={(e) => { setNome(e.target.value); setEscolhida(null); }} />
        {erroPessoas && !pedido && <p className="mt-1 text-sm text-urgente-texto">A lista de funcionários não abriu. {erroPessoas}</p>}
        {achadas.length > 0 && (
          <ul className="mt-2 flex flex-col gap-1.5">
            {achadas.map((p) => (
              <li key={p.id}>
                <button type="button" disabled={jaTem.has(p.id)} className="btn-mini w-full !justify-between text-left" onClick={() => { setEscolhida(p); setNome(p.nome); setMatricula(p.matricula ?? ""); }}>
                  <span>{p.nome}</span><span className="font-normal text-texto-suave">{jaTem.has(p.id) ? "já pediu" : p.matricula}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      {(pedido || (entrada === "painel" && !escolhida)) && (
        <div>
          <label htmlFor="k-mat" className="mb-1 block text-sm font-semibold">Matrícula, se tiver</label>
          <input id="k-mat" className="campo w-full" autoComplete="off" value={matricula} onChange={(e) => setMatricula(e.target.value)} />
        </div>
      )}
      <Escolha rotulo="Filial" opcoes={[...new Set([...dia.filiais, ...(pedido ? [pedido.filial] : [])])].map((f) => ({ valor: f, texto: f }))} valor={filial} trocar={setFilial} />
      <fieldset>
        <legend className="mb-1.5 text-sm font-semibold">Pratos, {total} de {MAX_PORCOES} porções</legend>
        <div className="flex flex-wrap gap-2">
          {opcoes.map((n) => {
            const q = pratos.filter((x) => x === n).length, cheio = total >= MAX_PORCOES;
            return (
              <span key={n} className={`inline-flex min-h-11 items-stretch overflow-hidden rounded-controle border text-[13px] font-semibold ${q ? "border-primaria bg-destaque text-texto-marca-pilula" : "border-borda-forte bg-painel-cartao"} ${cheio && !q ? "opacity-50" : ""}`}>
                <button type="button" disabled={cheio} onClick={() => setPratos((l) => [...l, n])} aria-label={`Somar uma porção de ${n}, agora ${q}`} className="px-3.5">{n}{q > 1 ? ` ×${q}` : ""}</button>
                {q > 0 && <button type="button" onClick={() => setPratos((l) => { const i = l.lastIndexOf(n); return l.filter((_, k) => k !== i); })} aria-label={`Tirar uma porção de ${n}`} className="w-11 border-l border-primaria text-lg font-bold">−</button>}
              </span>
            );
          })}
        </div>
      </fieldset>
      {proteinas.length > 0 && <Escolha rotulo="Proteína" opcoes={[...proteinas.map((p) => ({ valor: p, texto: p })), { valor: "", texto: "Sem proteína" }]} valor={proteina} trocar={setProteina} />}
      {nomeSalada && (
        <fieldset>
          <legend className="mb-1.5 text-sm font-semibold">Salada</legend>
          <div className="flex flex-wrap gap-2">
            {[["1", nomeSalada], ["", "Sem salada"]].map(([v, t]) => <button key={t} type="button" aria-pressed={salada === v} onClick={() => setSalada(v)} className={botaoEscolha(salada === v)}>{t}</button>)}
          </div>
        </fieldset>
      )}
      <p className="text-[13px] text-texto-suave">{total ? `Vai ficar: ${textoPedido({ pratos, proteina: proteina ?? "", salada: salada ?? "" })}.` : `Toque no prato para somar uma porção, até ${MAX_PORCOES}.`}</p>
    </Lateral>
  );
}
