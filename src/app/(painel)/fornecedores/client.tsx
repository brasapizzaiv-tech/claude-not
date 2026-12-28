"use client";

// Fornecedores (dez/2026): a lista de um lado, o fornecedor escolhido do outro.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Filtro, Filtros } from "@/components/pecas";
import { Icone } from "@/components/icone";
import { linkWhatsWeb } from "@/lib/conferencia-cobranca";
import { filtrarFornecedores, noFiltro, temWhatsApp, type FiltroFornecedores } from "@/lib/fornecedores-tela";
import type { Fornecedor } from "@/lib/types";
import { JanelaFornecedor, type CategoriaDre } from "./janela-fornecedor";
import { PainelFornecedor } from "./painel-fornecedor";

export type FornecedorLinha = Fornecedor & { produtos: number };

const GRADE = "grid items-center gap-x-3.5 gap-y-1.5 grid-cols-[minmax(0,1fr)_auto] @[720px]:grid-cols-[minmax(0,1.3fr)_minmax(0,1.2fr)_150px]";
const VAZIO: Record<FiltroFornecedores, string> = {
  ativos: "Nenhum fornecedor ainda. Toque em Novo fornecedor para começar.",
  sempre: "Nenhum fornecedor é sempre convidado. Ligue isso no cadastro de cada um.",
  semzap: "Todos os ativos têm WhatsApp.",
  inativos: "Nenhum fornecedor inativo.",
};

export function FornecedoresClient({ fornecedores, categorias, categoriasProduto, abreNotas, abrePedidos }: {
  fornecedores: FornecedorLinha[];
  categorias: CategoriaDre[];
  categoriasProduto: { id: string; nome: string }[];
  abreNotas: boolean;
  abrePedidos: boolean;
}) {
  const router = useRouter();
  const [filtro, setFiltro] = useState<FiltroFornecedores>("ativos");
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [janela, setJanela] = useState<"novo" | "editar" | null>(null);

  const quantos = (f: FiltroFornecedores) => fornecedores.filter((x) => noFiltro(x, f)).length;
  const lista = filtrarFornecedores(fornecedores, filtro, busca);
  const escolhido = fornecedores.find((f) => f.id === aberto) ?? null;
  const vende = (f: FornecedorLinha) => (f.categoria_ids ?? []).map((id) => categoriasProduto.find((c) => c.id === id)?.nome).filter((n): n is string => !!n);
  const FILTROS: [FiltroFornecedores, string][] = [["ativos", "Ativos"], ["sempre", "Sempre convidados"], ["semzap", "Sem WhatsApp"], ["inativos", "Inativos"]];

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="titulo-pagina mr-auto">Fornecedores</h1>
        <button type="button" onClick={() => setJanela("novo")} className="btn-principal">Novo fornecedor</button>
      </div>

      <div className="mb-3.5 flex flex-wrap items-center gap-2">
        <Filtros rotulo="Quem mostrar" rola className="max-w-full">
          {FILTROS.map(([v, nome]) => <Filtro key={v} ativo={filtro === v} contador={quantos(v)} aoClicar={() => setFiltro(v)}>{nome}</Filtro>)}
        </Filtros>
        <input type="search" aria-label="Buscar por nome, CNPJ ou contato" placeholder="Nome, CNPJ ou contato" value={busca} onChange={(e) => setBusca(e.target.value)} className="campo min-w-0 max-sm:w-full sm:w-80" />
      </div>

      <div className="flex gap-4">
        <div className="@container min-w-0 flex-1">
          {lista.length === 0 ? (
            <div className="cartao p-10 text-center text-texto-suave">
              {busca.trim() ? <><p>Nenhum fornecedor com essa busca. Confira o nome ou veja em Inativos.</p><button type="button" onClick={() => setBusca("")} className="btn-mini mt-3">Limpar</button></> : <p>{VAZIO[filtro]}</p>}
            </div>
          ) : (
            <div className="cartao p-2">
              <div aria-hidden className="flex">
                <div className={`${GRADE} rotulo hidden min-w-0 flex-1 px-3 pb-2 pt-2 @[720px]:grid`}><span>Fornecedor</span><span>O que vende</span><span>Nas cotações</span></div>
                <span className="w-14" />
              </div>
              <ul>
                {lista.map((f) => {
                  const este = aberto === f.id, cats = vende(f);
                  return (
                    <li key={f.id} className={`flex items-center border-t border-borda first:border-t-0 ${este ? "rounded-controle bg-destaque shadow-[inset_0_0_0_1.5px_var(--marca-primaria)]" : ""}`}>
                      <button type="button" aria-expanded={este} onClick={() => setAberto(este ? null : f.id)}
                        className={`${GRADE} min-h-[60px] min-w-0 flex-1 rounded-controle px-3 py-2 text-left ${este ? "" : "hover:bg-superficie-suave"}`}>
                        <span className="min-w-0">
                          <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{f.nome}</span>
                          <span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">
                            {!temWhatsApp(f) && <span className="font-semibold text-urgente-texto">Sem WhatsApp{f.contato ? ", " : ""}</span>}{f.contato}
                          </span>
                        </span>
                        <span className="col-span-2 row-start-2 flex min-w-0 flex-wrap gap-1.5 @[720px]:col-span-1 @[720px]:row-start-auto">
                          {cats.length > 0 ? cats.map((c) => <span key={c} className="pilula pilula-neutra">{c}</span>)
                            : <span className="text-sm text-texto-suave">{f.produtos > 0 ? `${f.produtos} ${f.produtos === 1 ? "produto" : "produtos"}` : f.tipo_nota === "servico" ? "Serviço" : "Nada marcado"}</span>}
                        </span>
                        <span className="text-sm text-texto-suave @max-[720px]:text-right">
                          {!f.ativo ? "Inativo" : f.cotacao_padrao ? <span className="pilula">Sempre convidado</span> : cats.length > 0 || f.produtos > 0 ? "Quando eu convidar" : "Não cota"}
                        </span>
                      </button>
                      <span className="flex w-14 shrink-0 justify-center">
                        {temWhatsApp(f) && <a href={linkWhatsWeb(f.whatsapp, "")} target="_blank" rel="noopener noreferrer" aria-label={`Abrir o WhatsApp de ${f.nome}`} title="WhatsApp" className="btn-icone"><Icone nome="zap" tamanho={18} /></a>}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>

        {escolhido && (
          <PainelFornecedor key={escolhido.id} f={escolhido} despesa={categorias.find((c) => c.id === escolhido.dre_categoria_id)?.nome ?? null}
            abreNotas={abreNotas} abrePedidos={abrePedidos} aoFechar={() => setAberto(null)} aoEditar={() => setJanela("editar")} />
        )}
      </div>

      {(janela === "novo" || (janela === "editar" && escolhido)) && (
        <JanelaFornecedor f={janela === "editar" ? escolhido : null} categorias={categorias} categoriasProduto={categoriasProduto} onFechar={() => setJanela(null)}
          aoSalvar={(id) => {
            if (janela === "novo") { setFiltro("ativos"); setBusca(""); setAberto(id); }
            setJanela(null);
            router.refresh();
          }} />
      )}
    </div>
  );
}
