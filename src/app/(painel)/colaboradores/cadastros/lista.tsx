"use client";

// Uma lista de cadastro: nome, quantas pessoas usam, renomear e excluir.
import { useState } from "react";
import { confirmar, perguntar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { apagarItemCadastro, salvarItemCadastro, type TabelaCadastro } from "../[id]/actions";

export type ItemCadastro = { id: string; nome: string; pessoas: number };

const quantos = (n: number, desligamento: boolean) =>
  n === 0 ? (desligamento ? "Nenhum desligamento" : "Ninguém") : `${n} ${desligamento ? (n === 1 ? "desligamento" : "desligamentos") : n === 1 ? "pessoa" : "pessoas"}`;

export function ListaCadastro({ tabela, titulo, itens }: { tabela: TabelaCadastro; titulo: string; itens: ItemCadastro[] }) {
  const [novo, setNovo] = useState("");
  const desligamento = tabela === "motivos_demissao";

  async function renomear(i: ItemCadastro) {
    // Não gravou (nome repetido, internet): volta com o que já estava escrito.
    for (let nome: string | null = i.nome; ;) {
      nome = await perguntar(`Novo nome para “${i.nome}”`, nome, { obrigatorio: true, okTexto: "Renomear" });
      if (nome === null || nome.trim() === i.nome || (await gravar(() => salvarItemCadastro(tabela, nome!, i.id)))) return;
    }
  }
  async function excluir(i: ItemCadastro) {
    if (!(await confirmar(`Excluir “${i.nome}”?`, { detalhe: i.pessoas ? "Tem gente usando: ele sai das listas, mas o histórico continua." : undefined, perigo: true, okTexto: "Excluir" }))) return;
    await gravar(() => apagarItemCadastro(tabela, i.id));
  }

  return (
    <section aria-label={titulo} className="cartao">
      <div className="px-[18px] pb-3 pt-4">
        <h2 className="mb-3 font-numero text-lg font-bold text-texto">{titulo}</h2>
        {/* Formulário para o Enter do teclado adicionar também. */}
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); (e.currentTarget.querySelector("button") as HTMLButtonElement | null)?.click(); }}>
          <input value={novo} onChange={(e) => setNovo(e.target.value)} maxLength={80} placeholder="Novo nome" aria-label={`Novo nome em ${titulo}`} className="campo min-w-0 flex-1" />
          <BotaoAcao aoClicar={async () => { if (await gravar(() => salvarItemCadastro(tabela, novo))) setNovo(""); }} disabled={!novo.trim()} className="btn-grafite shrink-0">Adicionar</BotaoAcao>
        </form>
      </div>
      <ul>
        {itens.map((i) => (
          <li key={i.id} className="flex min-h-[60px] items-center gap-1.5 border-t border-borda py-1.5 pl-[18px] pr-3">
            <div className="min-w-0 flex-1">
              <p className="text-[15.5px] font-semibold leading-snug text-texto [overflow-wrap:anywhere]">{i.nome}</p>
              <p className="text-[13.5px] text-texto-suave">{quantos(i.pessoas, desligamento)}</p>
            </div>
            <BotaoAcao aria-label={`Renomear ${i.nome}`} title="Renomear" aoClicar={() => renomear(i)} className="btn-icone"><Icone nome="editar" tamanho={18} /></BotaoAcao>
            <BotaoAcao aria-label={`Excluir ${i.nome}`} title="Excluir" aoClicar={() => excluir(i)} className="btn-icone btn-perigo"><Icone nome="lixeira" tamanho={18} /></BotaoAcao>
          </li>
        ))}
        {!itens.length && <li className="border-t border-borda px-[18px] py-4 text-[15px] text-texto-suave">Nada ainda. Escreva um nome e toque em Adicionar.</li>}
      </ul>
    </section>
  );
}
