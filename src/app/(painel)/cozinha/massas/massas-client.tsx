"use client";

// Duas listas lado a lado (massas | molhos). Em cada linha: a chave "Na folha"
// (desligada sai da folha e do app do garçom, mas fica guardada), subir e
// descer (a ordem da folha), renomear e excluir.
import { useState } from "react";
import { Chave } from "@/components/chave";
import { useRouter } from "next/navigation";
import { Icone } from "@/components/icone";
import { BotaoAcao } from "@/components/enviar";
import { avisar, confirmar, perguntar } from "@/components/dialogo";
import { alternarMassa, criarMassa, excluirMassa, moverMassa, renomearMassa, type GrupoMassa, type LinhaMassa } from "./actions";

type Resposta = { ok: boolean; mensagem?: string };

function Grupo({ grupo, linhas, rodar }: { grupo: GrupoMassa; linhas: LinhaMassa[]; rodar: (fn: () => Promise<Resposta>) => Promise<boolean> }) {
  const [novo, setNovo] = useState("");
  const molho = grupo === "molho";
  const titulo = molho ? "Molhos" : "Massas";
  const um = molho ? "o molho" : "a massa";
  const ativas = linhas.filter((l) => l.ativo).length;

  async function adicionar() {
    if (novo.trim().length < 2) return;
    if (await rodar(() => criarMassa(grupo, novo))) setNovo("");
  }

  return (
    <section className="cartao p-4" aria-label={titulo}>
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="rotulo">{titulo}</h2>
        <span className="text-xs text-texto-fraco">{ativas} na folha{linhas.length > ativas ? ` · ${linhas.length - ativas} fora` : ""}</span>
      </div>

      <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); void adicionar(); }}>
        <input
          aria-label={molho ? "Nome do molho novo" : "Nome da massa nova"}
          value={novo}
          onChange={(e) => setNovo(e.target.value.slice(0, 40))}
          placeholder={molho ? "Ex.: Bolonhesa" : "Ex.: Penne"}
          className="campo min-w-0 flex-1"
        />
        <BotaoAcao aoClicar={adicionar} disabled={novo.trim().length < 2} className="btn-secundario shrink-0">+ Adicionar</BotaoAcao>
      </form>

      {linhas.length === 0 ? (
        <p className="rounded-controle bg-superficie-suave p-4 text-sm text-texto-suave">
          {molho ? "Nenhum molho ainda. Escreva o nome acima e toque em “+ Adicionar”." : "Nenhuma massa ainda. Escreva o nome acima e toque em “+ Adicionar”."}
        </p>
      ) : (
        <ul className="divide-y divide-borda">
          {linhas.map((l, i) => (
            <li key={l.id} className="flex flex-wrap items-center gap-1 py-1.5">
              <span className={`min-w-0 flex-1 basis-40 truncate font-semibold ${l.ativo ? "text-texto" : "text-texto-fraco line-through"}`}>{l.nome}</span>
              <Chave ligado={l.ativo} rotulo={l.ativo ? "Na folha" : "Fora da folha"} aoMudar={(v) => rodar(() => alternarMassa(l.id, v))} />
              <BotaoAcao aoClicar={() => rodar(() => moverMassa(l.id, "cima"))} disabled={i === 0} className="btn-icone" aria-label={`Subir ${l.nome}`} title="Subir">↑</BotaoAcao>
              <BotaoAcao aoClicar={() => rodar(() => moverMassa(l.id, "baixo"))} disabled={i === linhas.length - 1} className="btn-icone" aria-label={`Descer ${l.nome}`} title="Descer">↓</BotaoAcao>
              <button
                type="button"
                className="btn-mini"
                onClick={async () => {
                  const nome = await perguntar(`Novo nome d${um}`, l.nome, { obrigatorio: true, okTexto: "Salvar" });
                  if (nome != null && nome.trim() && nome.trim() !== l.nome) await rodar(() => renomearMassa(l.id, nome));
                }}
              >
                Renomear
              </button>
              <button
                type="button"
                className="btn-icone btn-perigo"
                aria-label={`Excluir ${l.nome}`}
                title="Excluir"
                onClick={async () => {
                  if (await confirmar(`Excluir “${l.nome}”?`, { detalhe: "Some da folha e do app do garçom. Se for só por hoje, desligue a chave em vez de excluir.", perigo: true, okTexto: "Excluir" })) {
                    await rodar(() => excluirMassa(l.id));
                  }
                }}
              >
                <Icone nome="lixeira" tamanho={16} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function MassasClient({ linhas }: { linhas: LinhaMassa[] }) {
  const router = useRouter();

  // Toda ação passa por aqui: erro vira aviso na tela, sucesso recarrega a lista.
  async function rodar(fn: () => Promise<Resposta>): Promise<boolean> {
    try {
      const r = await fn();
      if (!r.ok) { void avisar("Não consegui salvar.", r.mensagem ?? "Confira a internet e tente de novo."); return false; }
      router.refresh();
      return true;
    } catch {
      void avisar("Não consegui salvar.", "Confira a internet e tente de novo.");
      return false;
    }
  }

  return (
    <div className="mt-5 grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
      <Grupo grupo="massa" linhas={linhas.filter((l) => l.grupo === "massa")} rodar={rodar} />
      <Grupo grupo="molho" linhas={linhas.filter((l) => l.grupo === "molho")} rodar={rodar} />
    </div>
  );
}
