"use client";

// Duas listas lado a lado (massas | molhos). Em cada linha: a chave "Na folha"
// (desligada sai da folha e do app do garçom, mas fica guardada), subir e
// descer (a ordem da folha), renomear e excluir.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Icone } from "@/components/icone";
import { BotaoAcao } from "@/components/enviar";
import { avisar, confirmar, perguntar } from "@/components/dialogo";
import { alternarMassa, criarMassa, excluirMassa, moverMassa, renomearMassa, type GrupoMassa, type LinhaMassa } from "./actions";

type Resposta = { ok: boolean; mensagem?: string };

function Chave({ ligado, aoMudar }: { ligado: boolean; aoMudar: (novo: boolean) => Promise<unknown> }) {
  const [pend, start] = useTransition();
  const [otimista, setOtimista] = useState<boolean | null>(null);
  const on = otimista ?? ligado;
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      disabled={pend}
      onClick={() => {
        const novo = !on;
        setOtimista(novo);
        start(async () => { try { await aoMudar(novo); } finally { setOtimista(null); } });
      }}
      className="inline-flex min-h-11 items-center gap-1.5 rounded-controle px-1.5 text-xs font-semibold text-texto-suave hover:bg-superficie-suave disabled:cursor-wait"
    >
      <span className={`relative inline-block h-5 w-9 shrink-0 rounded-full transition-colors ${on ? "bg-ok-texto" : "bg-borda-forte"}`}>
        <span className={`absolute top-0.5 size-4 rounded-full bg-white shadow-sm transition-all ${on ? "left-[18px]" : "left-0.5"}`} />
      </span>
      <span className={on ? "text-texto" : ""}>{on ? "Na folha" : "Fora da folha"}</span>
    </button>
  );
}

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
              <Chave ligado={l.ativo} aoMudar={(v) => rodar(() => alternarMassa(l.id, v))} />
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
      if (!r.ok) { await avisar("Não consegui salvar.", r.mensagem ?? "Confira a internet e tente de novo."); return false; }
      router.refresh();
      return true;
    } catch {
      await avisar("Não consegui salvar.", "Confira a internet e tente de novo.");
      return false;
    }
  }

  return (
    <div className="mt-5 grid gap-5 lg:grid-cols-2">
      <Grupo grupo="massa" linhas={linhas.filter((l) => l.grupo === "massa")} rodar={rodar} />
      <Grupo grupo="molho" linhas={linhas.filter((l) => l.grupo === "molho")} rodar={rodar} />
    </div>
  );
}
