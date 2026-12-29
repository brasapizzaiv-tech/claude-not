"use client";

// Prazo para responder a cotação (migration 0247): muda com um toque ou por dia
// e hora. Com a cotação fechada, escolher um prazo reabre (o mesmo link volta a
// funcionar). O prazo de sempre conta a partir do primeiro link mandado.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { QuadroJanela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import { deInput, paraInput } from "@/lib/cotacao-prazo";
import { fraseDoPrazo, textoHoras } from "@/lib/cotacoes-tela";
import { definirPrazoCotacao, salvarPrazoPadraoCotacao } from "./actions";
import type { CotacaoTopo } from "./[id]/cabecalho";

const PADROES = [0, 4, 12, 24, 48, 72];

export const daquiHoras = (h: number) => new Date(Date.now() + h * 3600000).toISOString();
/** Mais tempo: conta do prazo que já existe; se ele passou (ou não existe), conta de agora. */
export const maisHoras = (ate: string | null, h: number) => new Date(Math.max(Date.now(), ate ? new Date(ate).getTime() : 0) + h * 3600000).toISOString();

function amanhaMeioDia() {
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return new Date(new Date(`${hoje}T12:00:00-03:00`).getTime() + 86400000).toISOString();
}

export function JanelaPrazo({ cotacao, padraoHoras, onFechar }: { cotacao: CotacaoTopo; padraoHoras: number | null; onFechar: () => void }) {
  const router = useRouter(), { fechada, ate } = cotacao;
  const [quando, setQuando] = useState(paraInput(ate));
  const [padrao, setPadrao] = useState(padraoHoras ?? 0);
  async function aplicar(iso: string | null) {
    if (await gravar(() => definirPrazoCotacao(cotacao.id, iso))) { onFechar(); router.refresh(); }
  }
  async function mudarPadrao(h: number) {
    const antes = padrao;
    setPadrao(h);
    if (await gravar(async () => { const r = await salvarPrazoPadraoCotacao(h || null); return r.ok ? r : { ok: false as const, mensagem: "Não deu para gravar o prazo das próximas. Tente de novo." }; })) router.refresh();
    else setPadrao(antes);
  }
  return (
    <QuadroJanela titulo={fechada ? "Reabrir a cotação" : "Prazo para responder"} onFechar={onFechar}
      rodape={<><button type="button" onClick={onFechar} className="btn-secundario max-sm:flex-1">Voltar</button><BotaoAcao aoClicar={() => (deInput(quando) ? aplicar(deInput(quando)) : avisar("Escolha o dia e a hora."))} className="btn-principal max-sm:flex-1">{fechada ? "Reabrir até aí" : "Usar esse prazo"}</BotaoAcao></>}>
      <p className="text-[15px] text-texto-suave">{fraseDoPrazo(cotacao)}. {fechada ? "Escolha até quando os fornecedores podem responder de novo: o mesmo link volta a funcionar." : "Na hora marcada, o link dos fornecedores fecha sozinho."}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <BotaoAcao aoClicar={() => aplicar(daquiHoras(2))} className="btn-mini">Daqui a 2 horas</BotaoAcao>
        <BotaoAcao aoClicar={() => aplicar(amanhaMeioDia())} className="btn-mini">Amanhã, 12h</BotaoAcao>
        <BotaoAcao aoClicar={() => aplicar(daquiHoras(24))} className="btn-mini">Daqui a 1 dia</BotaoAcao>
        <BotaoAcao aoClicar={() => aplicar(daquiHoras(48))} className="btn-mini">Daqui a 2 dias</BotaoAcao>
        {(ate || fechada) && <BotaoAcao aoClicar={() => aplicar(null)} className="btn-mini">{fechada ? "Reabrir sem prazo" : "Tirar o prazo"}</BotaoAcao>}
      </div>
      <Campo rotulo="Ou dia e hora" className="mt-4"><input type="datetime-local" value={quando} onChange={(e) => setQuando(e.target.value)} className="campo w-full" /></Campo>
      <Campo rotulo="Prazo das próximas cotações" dica="Conta a partir do primeiro link mandado." className="mt-4 border-t border-borda pt-4">
        <select value={padrao} onChange={(e) => void mudarPadrao(Number(e.target.value))} className="campo w-full">
          {[...new Set([...PADROES, padrao])].sort((a, b) => a - b).map((h) => <option key={h} value={h}>{h ? textoHoras(h) : "Sem prazo"}</option>)}
        </select>
      </Campo>
    </QuadroJanela>
  );
}
