"use client";

// Janelas do caixa novo que não estão no caminho comum: vincular cliente,
// inserir produto e o resumo do caixa (só dono e Financeiro).
import { useMemo, useState } from "react";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import type { ClienteMini, ContaDoCaixa, ItemMenu } from "../usar-conta";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

export function JanelaCliente({ conta, aoFechar }: { conta: ContaDoCaixa; aoFechar: () => void }) {
  const { buscaCli, setBuscaCli, cliFiltrados, buscandoCli, clienteSel, setClienteSel } = conta;
  function escolher(c: ClienteMini | null) { setClienteSel(c); setBuscaCli(""); aoFechar(); }
  return (
    <QuadroJanela titulo="Vincular cliente" onFechar={aoFechar}>
      {clienteSel && (
        <div className="mb-3 flex items-center gap-2 rounded-controle bg-info-fundo px-3 py-1.5 text-sm text-info-texto">
          <Icone nome="pessoa" tamanho={15} />
          <span className="min-w-0 flex-1 truncate font-semibold">{clienteSel.nome}</span>
          <button type="button" onClick={() => escolher(null)} className="btn-mini">Tirar da conta</button>
        </div>
      )}
      <input aria-label="Buscar cliente por nome, CPF ou CNPJ" value={buscaCli} onChange={(e) => setBuscaCli(e.target.value)} placeholder="Nome, CPF ou CNPJ" className="campo w-full" />
      <div className="mt-2 min-h-40">
        {cliFiltrados.map((c) => (
          <button key={c.id} type="button" onClick={() => escolher(c)} className="flex min-h-12 w-full items-center gap-2 rounded-controle px-3 text-left text-sm hover:bg-superficie-suave">
            <span className="min-w-0 flex-1 truncate font-semibold text-texto">{c.nome}</span>
            {c.cpfCnpj && <span className="text-xs text-texto-suave">{c.cpfCnpj}</span>}
          </button>
        ))}
        {cliFiltrados.length === 0 && <p className="py-8 text-center text-sm text-texto-suave">{buscaCli.trim().length < 2 ? "Digite ao menos 2 letras." : buscandoCli ? "Buscando…" : "Nenhum cliente com esse nome."}</p>}
      </div>
    </QuadroJanela>
  );
}

export function JanelaProduto({ menu, aoInserir, aoFechar }: { menu: ItemMenu[]; aoInserir: (m: ItemMenu, qtd: number) => void; aoFechar: () => void }) {
  const [busca, setBusca] = useState("");
  const [qtd, setQtd] = useState(1);
  const achados = useMemo(() => {
    const q = semAcento(busca.trim());
    return (q ? menu.filter((m) => semAcento(m.nome).includes(q)) : menu).slice(0, 60);
  }, [menu, busca]);
  const inserir = (m: ItemMenu) => { aoInserir(m, qtd); aoFechar(); };
  return (
    <QuadroJanela titulo="Inserir produto" onFechar={aoFechar}>
      <div className="flex items-center gap-2">
        <input aria-label="Buscar produto" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && busca.trim() && achados[0]) { e.preventDefault(); inserir(achados[0]); } }} placeholder="Nome do produto" className="campo min-w-0 flex-1" />
        <button type="button" aria-label="Menos um" onClick={() => setQtd((q) => Math.max(1, q - 1))} className="btn-icone">−</button>
        <span aria-live="polite" className="w-8 text-center font-numero text-lg font-bold text-texto">{qtd}</span>
        <button type="button" aria-label="Mais um" onClick={() => setQtd((q) => Math.min(99, q + 1))} className="btn-icone">+</button>
      </div>
      <p className="mt-2 text-xs text-texto-suave">Toque no produto: entra {qtd === 1 ? "1 unidade" : `${qtd} unidades`} na conta e é gravado junto com o pagamento.</p>
      <div className="mt-2 h-72 overflow-y-auto">
        {achados.map((m) => (
          <button key={m.id} type="button" onClick={() => inserir(m)} className="flex min-h-12 w-full items-center gap-2 rounded-controle px-3 text-left text-sm hover:bg-superficie-suave">
            <span className="min-w-0 flex-1 text-texto">{m.nome}</span>
            <span className="font-numero font-semibold text-texto">{brl(m.preco)}</span>
          </button>
        ))}
        {achados.length === 0 && <p className="py-8 text-center text-sm text-texto-suave">Nenhum produto com esse nome no cardápio.</p>}
      </div>
    </QuadroJanela>
  );
}
