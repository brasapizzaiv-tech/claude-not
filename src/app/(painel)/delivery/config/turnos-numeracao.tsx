"use client";

// Turnos do delivery (migration 0237): a numeração dos pedidos recomeça em 1
// a cada turno. Turno que passa da meia-noite (ex.: noite 16:00 → 06:00)
// conta como o dia em que começou. Horário fora de todos os turnos vira
// "Extra" — por isso o aviso quando sobra buraco.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { Bloco, Cartao } from "@/components/painel-pecas";
import { salvarTurnosDelivery } from "./turnos-actions";

export type TurnoLinha = { nome: string; inicio: string; fim: string };

const min = (h: string) => { const [a, b] = h.split(":").map(Number); return a * 60 + (b || 0); };

/** Minutos do dia cobertos por cada turno (pra achar sobreposição e buraco). */
function cobertura(lista: TurnoLinha[]) {
  const dono = new Array<number>(1440).fill(0);
  for (const t of lista) {
    if (!/^\d{2}:\d{2}$/.test(t.inicio) || !/^\d{2}:\d{2}$/.test(t.fim)) continue;
    const i = min(t.inicio), f = min(t.fim);
    const total = i === f ? 1440 : (f - i + 1440) % 1440;
    for (let k = 0; k < total; k++) dono[(i + k) % 1440]++;
  }
  return { sobra: dono.some((n) => n === 0), sobrepoe: dono.some((n) => n > 1) };
}

export function TurnosNumeracao({ inicial, agora, aoMexer, aoSalvar }: { inicial: TurnoLinha[]; agora: string | null; aoMexer: () => void; aoSalvar: () => void }) {
  const router = useRouter();
  const [lista, setLista] = useState<TurnoLinha[]>(inicial.length ? inicial : [{ nome: "Almoço", inicio: "06:00", fim: "16:00" }]);
  const [msg, setMsg] = useState<string | null>(null);
  const mudou = JSON.stringify(lista) !== JSON.stringify(inicial);
  const { sobra, sobrepoe } = cobertura(lista);
  const muda = (l: TurnoLinha[]) => { setMsg(null); setLista(l); aoMexer(); };
  const set = (i: number, k: keyof TurnoLinha, v: string) => muda(lista.map((t, j) => (j === i ? { ...t, [k]: v } : t)));

  async function salvar() {
    const r = await salvarTurnosDelivery(lista);
    if (!r.ok) { void avisar(r.mensagem); return; }
    aoSalvar();
    setMsg("Salvo. Vale para os próximos pedidos.");
    router.refresh();
  }

  return (
    <Cartao titulo="Numeração dos pedidos" direita={agora ? <span className="text-[13.5px] text-texto-suave">Agora é {agora}</span> : undefined} pe={<>
      <span className="mr-auto max-w-[52ch] text-[13.5px] text-texto-suave">O pedido que já entrou fica com o número que recebeu.</span>
      {msg && <span role="status" className="text-sm font-semibold text-ok-texto">{msg}</span>}
      <BotaoAcao aoClicar={salvar} disabled={!mudou || sobrepoe} className="btn-principal max-sm:w-full">Salvar turnos</BotaoAcao>
    </>}>
      <Bloco>
        <p className="mb-3 text-[15px] text-texto-suave">O número recomeça em 1 a cada turno. O turno que passa da meia-noite conta como o dia em que começou.</p>
        <ul className="grid gap-3 @[560px]:gap-2">
          {lista.map((t, i) => (
            <li key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_44px] items-end gap-2 @[560px]:grid-cols-[minmax(0,1fr)_130px_130px_44px]">
              <label className="col-span-3 block @[560px]:col-span-1"><span className="mb-1 block text-xs font-medium text-texto-suave">Nome do turno</span><input value={t.nome} onChange={(e) => set(i, "nome", e.target.value.slice(0, 30))} autoComplete="off" className="campo w-full" /></label>
              <label className="block min-w-0"><span className="mb-1 block text-xs font-medium text-texto-suave">Começa</span><input type="time" value={t.inicio} onChange={(e) => set(i, "inicio", e.target.value)} className="campo w-full font-numero" /></label>
              <label className="block min-w-0"><span className="mb-1 block text-xs font-medium text-texto-suave">Acaba</span><input type="time" value={t.fim} onChange={(e) => set(i, "fim", e.target.value)} className="campo w-full font-numero" /></label>
              <button type="button" onClick={() => muda(lista.filter((_, j) => j !== i))} disabled={lista.length === 1} aria-label={`Tirar o turno ${t.nome || i + 1}`} className="btn-icone disabled:opacity-40"><Icone nome="fechar" tamanho={16} /></button>
            </li>
          ))}
        </ul>
        <button type="button" onClick={() => muda([...lista, { nome: "", inicio: "", fim: "" }])} className="btn-mini mt-3">Colocar turno</button>
        {sobrepoe ? <p role="status" className="mt-3 rounded-controle bg-urgente-fundo px-3.5 py-3 text-[14.5px] text-urgente-texto">Tem horário em dois turnos ao mesmo tempo. Faça um acabar onde o outro começa.</p>
          : sobra && <p role="status" className="mt-3 rounded-controle bg-destaque px-3.5 py-3 text-[14.5px] text-texto-marca-pilula">Tem horário fora de todos os turnos: o pedido dessa hora entra num turno “Extra”.</p>}
      </Bloco>
    </Cartao>
  );
}
