"use client";

// Nova cotação: por qual contagem e até quando os fornecedores podem responder.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { QuadroJanela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import { deInput } from "@/lib/cotacao-prazo";
import { detalheDaContagem, opcoesDePrazo } from "@/lib/cotacoes-tela";
import { abrirCotacao } from "./actions";
import type { ContagemOpcao } from "./client";

export function JanelaNova({ contagens, padraoHoras, hoje, inicial, onFechar }: { contagens: ContagemOpcao[]; padraoHoras: number | null; hoje: string; inicial: string | null; onFechar: () => void }) {
  const router = useRouter();
  const [prazos] = useState(() => opcoesDePrazo(padraoHoras));
  const [base, setBase] = useState(() => (contagens.some((c) => c.id === inicial) ? inicial! : contagens[0]?.id ?? ""));
  const [todas, setTodas] = useState(() => contagens.findIndex((c) => c.id === inicial) > 3);
  const [prazo, setPrazo] = useState(prazos[0].valor);
  const [outro, setOutro] = useState("");
  const visiveis = todas ? contagens : contagens.slice(0, 4);

  async function criar() {
    const ate = prazo === "outro" ? deInput(outro) : prazo === "padrao" || !prazo ? null : prazo;
    if (prazo === "outro" && !ate) return avisar("Escolha o dia e a hora.");
    const r = await gravar(() => abrirCotacao(base || null, ate));
    if (r) router.push(`/cotacoes/${r.id}`);
    else router.refresh();
  }

  return (
    <QuadroJanela titulo="Nova cotação" onFechar={onFechar} rodape={<><button type="button" onClick={onFechar} className="btn-secundario max-sm:flex-1">Voltar</button><BotaoAcao aoClicar={criar} className="btn-principal max-sm:flex-1">Criar cotação</BotaoAcao></>}>
      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-texto">Comprar com base em qual contagem?</legend>
        <div className="grid gap-2">
          {visiveis.map((c) => <Opcao key={c.id} valor={c.id} escolhida={base} aoEscolher={setBase} nome={c.nome} detalhe={detalheDaContagem(c.produtos, c.data, hoje)} />)}
          {!todas && contagens.length > 4 && <button type="button" onClick={() => setTodas(true)} className="btn-mini justify-self-start">Ver contagens mais antigas</button>}
          <Opcao valor="" escolhida={base} aoEscolher={setBase} nome="Sem contagem" detalhe="Mostra todos os produtos e usa só o estoque ideal" />
        </div>
      </fieldset>
      <div className="mt-4 grid gap-3">
        <Campo rotulo="Aceitar preço até" dica={prazo ? "Na hora marcada, o link dos fornecedores fecha sozinho." : undefined}>
          <select value={prazo} onChange={(e) => setPrazo(e.target.value)} className="campo w-full">{prazos.map((p) => <option key={p.nome} value={p.valor}>{p.nome}</option>)}</select>
        </Campo>
        {prazo === "outro" && <Campo rotulo="Dia e hora"><input type="datetime-local" value={outro} onChange={(e) => setOutro(e.target.value)} className="campo w-full" /></Campo>}
      </div>
    </QuadroJanela>
  );
}

function Opcao({ valor, escolhida, aoEscolher, nome, detalhe }: { valor: string; escolhida: string; aoEscolher: (v: string) => void; nome: string; detalhe: string }) {
  const esta = valor === escolhida;
  return (
    <label className={`block cursor-pointer rounded-controle border px-3.5 py-2.5 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-primaria ${esta ? "border-primaria bg-destaque" : "border-borda-forte hover:bg-superficie-suave"}`}>
      <input type="radio" name="contagem" value={valor} checked={esta} onChange={() => aoEscolher(valor)} className="sr-only" />
      <span className="block text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{nome}</span>
      <span className="block text-[13.5px] text-texto-suave">{detalhe}</span>
    </label>
  );
}
