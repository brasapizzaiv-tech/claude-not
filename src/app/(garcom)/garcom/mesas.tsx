"use client";

// Mesas do app do garçom: 3 colunas, quem precisa de alguém primeiro.
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Icone } from "@/components/icone";
import { haQuanto } from "@/lib/caixa-novo";
import { abertaDesde, ehMesa, ordenarMesas, situacaoDaMesa, textoComandas, type MesaDoGarcom, type Situacao } from "@/lib/garcom-mesas";
import { contarItens, totalDe } from "@/lib/garcom-rascunho";
import { BuscaComanda } from "./busca";
import { useRascunhos } from "./rascunho";
import { UltimosPedidos } from "./ultimos";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const ir = (mesa: string) => `/garcom/mesa/${encodeURIComponent(mesa)}`;

const COR: Record<Situacao, string> = {
  atencao: "bg-urgente-solido text-marca-sobre-primaria",
  conta: "bg-painel-foco-fundo text-painel-foco-texto shadow-[inset_0_0_0_3px_var(--marca-primaria)]",
  ocupada: "bg-primaria text-marca-sobre-primaria",
  livre: "bg-painel-cartao text-texto-fraco",
};

function Cartao({ mesa, agora, guardado }: { mesa: MesaDoGarcom; agora: number; guardado: boolean }) {
  const s = situacaoDaMesa(mesa);
  const n = mesa.comandas.length;
  // Balcão e Balança juntam gente diferente: o tempo de lá não diz nada.
  const tempo = haQuanto(abertaDesde(mesa), agora).replace("há ", "");
  const linha = s === "atencao" ? "atenção" : s === "conta" ? "pediu a conta" : s === "livre" ? "livre" : ehMesa(mesa.nome) ? tempo : textoComandas(mesa);
  return (
    <Link href={ir(mesa.nome)} className={`relative flex min-h-[84px] flex-col items-center justify-center gap-1 rounded-[18px] px-1 py-2 text-center ${COR[s]}`}>
      <span className={`font-numero font-bold leading-none tracking-apertada ${/\d/.test(mesa.nome) ? "text-[28px]" : "text-lg"}`}>
        <span className="sr-only">{/^Mesa \d/.test(mesa.nome) ? "Mesa " : ""}</span>{mesa.nome.replace(/^Mesa /, "")}
      </span>
      <span className="text-[13px] font-semibold leading-tight">{linha}</span>
      {n > 0 && ehMesa(mesa.nome) && <span className="text-xs leading-tight">{textoComandas(mesa)}</span>}
      {guardado && (
        <span className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-full bg-painel-fundo text-texto-marca">
          <Icone nome="editar" tamanho={13} titulo="pedido não lançado" />
        </span>
      )}
    </Link>
  );
}

export function MesasGarcom({ mesas, agoraServidor, nome, voltarPara }: { mesas: MesaDoGarcom[]; agoraServidor: number; nome: string | null; voltarPara: string | null }) {
  const router = useRouter();
  const [agora, setAgora] = useState(agoraServidor);
  const [filtro, setFiltro] = useState<"todas" | "ocupadas" | "conta">("todas");
  const [ultimos, setUltimos] = useState(false);
  const guardados = useRascunhos();

  // Atualiza sozinho a cada 30 s e na hora em que o garçom volta para o app.
  useEffect(() => {
    const atualizar = () => { if (!document.hidden) { setAgora(Date.now()); router.refresh(); } };
    const t = setInterval(atualizar, 30_000);
    document.addEventListener("visibilitychange", atualizar);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", atualizar); };
  }, [router]);

  const ordem = useMemo(() => ordenarMesas(mesas), [mesas]);
  const ocupadas = ordem.filter((m) => m.comandas.length > 0);
  const conta = ordem.filter((m) => m.comandas.some((c) => c.conta));
  const lista = filtro === "todas" ? ordem : filtro === "ocupadas" ? ocupadas : conta;
  const comPedido = new Set(guardados.map((g) => g.mesa));

  return (
    <div className="area-segura min-h-screen bg-painel-fundo text-texto">
      <div className="mx-auto flex max-w-5xl flex-col gap-3.5 p-4">
        <div className="flex min-h-11 items-center gap-2.5">
          {voltarPara && <Link href={voltarPara} aria-label="Voltar para o meu app" className="btn-icone">‹</Link>}
          <div className="min-w-0 flex-1">
            <h1 className="font-numero text-[28px] font-bold leading-none tracking-apertada">Mesas</h1>
            {nome && <p className="mt-1 truncate text-[13px] text-texto-suave">{nome}</p>}
          </div>
          <button type="button" onClick={() => setUltimos(true)} className="min-h-11 shrink-0 rounded-controle bg-superficie-suave px-3.5 text-sm font-semibold">Últimos pedidos</button>
        </div>

        <BuscaComanda mesas={mesas} />

        {guardados.map(({ mesa, rascunho }) => {
          const n = contarItens(rascunho.cart);
          return (
            <Link key={mesa} href={ir(mesa)} className="flex min-h-14 items-center gap-3 rounded-controle bg-destaque px-4 py-2 text-texto shadow-[inset_0_0_0_2px_var(--marca-primaria)]">
              <Icone nome="alerta" tamanho={20} className="shrink-0 text-texto-marca" />
              <span className="min-w-0 flex-1 text-[15px] leading-tight"><strong>Pedido não lançado: {mesa}</strong><br />{n} {n === 1 ? "item" : "itens"} · {brl(totalDe(rascunho.cart))}</span>
              <span className="shrink-0 text-sm font-bold text-texto-marca">Abrir</span>
            </Link>
          );
        })}

        <div role="group" aria-label="Quais mesas mostrar" className="flex gap-2">
          {([["todas", "Todas", null], ["ocupadas", "Ocupadas", ocupadas.length], ["conta", "Conta", conta.length]] as const).map(([v, rot, n]) => (
            <button key={v} type="button" aria-pressed={filtro === v} onClick={() => setFiltro(v)} className="filtro !min-h-[46px] !text-sm !font-semibold">
              {rot}{n !== null && <span className="font-numero">{n}</span>}
            </button>
          ))}
        </div>

        {lista.length === 0 ? (
          <p className="cartao px-5 py-8 text-center text-sm text-texto-suave">{filtro === "conta" ? "Nenhuma mesa pediu a conta." : "Nenhuma mesa ocupada agora."}</p>
        ) : (
          <div className="grid grid-cols-3 gap-2.5 sm:grid-cols-4 md:grid-cols-6">
            {lista.map((m) => <Cartao key={m.nome} mesa={m} agora={agora} guardado={comPedido.has(m.nome)} />)}
          </div>
        )}
      </div>
      {ultimos && <UltimosPedidos fechar={() => setUltimos(false)} />}
    </div>
  );
}
