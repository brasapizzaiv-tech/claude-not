"use client";
import { Icone } from "@/components/icone";
import { Enviar } from "@/components/enviar";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { haQuanto } from "@/lib/caixa-novo";
import { FormAbrir } from "./abrir-comanda";

const brl = (n: number) =>
  n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export type ComandaMini = {
  id: string; numero: number; total: number;
  contaPedida: boolean; contaPor: string | null;
  abertaEm: string | null; obs: string | null; atencao: string | null;
};
export type Mesa = { nome: string; tipo: "balcao" | "mesa" | "balanca"; comandas: ComandaMini[] };

export function MesasGrid({ mesas, agoraServidor }: { mesas: Mesa[]; agoraServidor: number }) {
  const router = useRouter();
  const [agora, setAgora] = useState(agoraServidor);
  // O mapa se atualiza sozinho a cada 15 s (e na hora em que a pessoa volta pra
  // esta aba). O que está digitado nos campos não se perde.
  useEffect(() => {
    const atualizar = () => { if (!document.hidden) { setAgora(Date.now()); router.refresh(); } };
    const t = setInterval(atualizar, 15000);
    document.addEventListener("visibilitychange", atualizar);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", atualizar); };
  }, [router]);
  const [busca, setBusca] = useState("");
  const [situacao, setSituacao] = useState<"todas" | "livres" | "ocupadas">("todas");
  const [pgto, setPgto] = useState("");
  const [pgtoErro, setPgtoErro] = useState("");
  const pgtoRef = useRef<HTMLInputElement>(null);

  // Nº da comanda → id (todas as comandas abertas do salão).
  const numeroParaId = useMemo(() => {
    const m = new Map<number, string>();
    for (const mesa of mesas) for (const c of mesa.comandas) m.set(c.numero, c.id);
    return m;
  }, [mesas]);

  // Pagamento rápido: aceita o nº digitado OU o QR lido pelo leitor
  // (o QR contém a URL .../salao/comandas/<uuid>). Vai direto ao caixa
  // com a comanda já selecionada.
  function irPagamento() {
    const v = pgto.trim();
    if (!v) return;
    const uuid = v.match(
      /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i,
    );
    let id: string | undefined;
    if (uuid) id = uuid[0];
    else {
      const n = Number(v.replace(/\D/g, ""));
      if (n) id = numeroParaId.get(n);
    }
    if (!id) {
      setPgtoErro(`Comanda “${v}” não encontrada (aberta).`);
      return;
    }
    setPgtoErro("");
    setPgto("");
    router.push(`/salao/caixa?abrir=${id}`);
  }

  const filtradas = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return mesas.filter((m) => {
      if (q && !m.nome.toLowerCase().includes(q)) return false;
      const ocupada = m.comandas.length > 0;
      if (situacao === "livres" && ocupada) return false;
      if (situacao === "ocupadas" && !ocupada) return false;
      return true;
    });
  }, [mesas, busca, situacao]);

  return (
    <div>
      {/* Pagamento rápido: nº da comanda ou leitura do QR pelo leitor */}
      <div className="mb-4">
        {/* Cartão de foco: a ação principal desta tela. Chama atenção
            invertendo o fundo, não colorindo. */}
        <div className="cartao-foco flex items-center gap-3 px-5 py-4" style={{ "--foco": "var(--painel-foco-texto)" } as React.CSSProperties}>
          <Icone nome="cartao" tamanho={22} className="shrink-0 text-painel-foco-rotulo" />
          <input aria-label="Pagamento rápido — digite o nº da comanda ou leia o QR e tecle Enter"
            ref={pgtoRef}
            value={pgto}
            onChange={(e) => {
              setPgto(e.target.value);
              if (pgtoErro) setPgtoErro("");
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") irPagamento();
            }}
            autoFocus
            placeholder="Pagamento rápido — digite o nº da comanda ou leia o QR e tecle Enter"
            className="min-h-11 min-w-0 flex-1 bg-transparent text-lg font-medium placeholder:text-painel-foco-suave"
          />
          <button
            onClick={irPagamento}
            className="btn-principal shrink-0 text-sm"
          >
            Ir ao caixa
          </button>
        </div>
        {pgtoErro && <p role="alert" className="mt-1 px-1 text-sm text-erro">{pgtoErro}</p>}
      </div>

      {/* Filtros */}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        {([["todas", "Todas"], ["ocupadas", "Ocupadas"], ["livres", "Livres"]] as const).map(([v, rot]) => {
          const ativo = situacao === v;
          const n = v === "todas" ? mesas.length : mesas.filter((m) => (m.comandas.length > 0) === (v === "ocupadas")).length;
          return (
            <button
              key={v}
              type="button"
              onClick={() => setSituacao(v)}
              aria-pressed={ativo}
              className={`filtro ${ativo ? "filtro-ativo" : ""}`}
            >
              {rot}
              <span className="filtro-contador">{n}</span>
            </button>
          );
        })}
        <label className="ml-auto flex h-[46px] w-full max-w-[360px] items-center gap-2.5 rounded-controle bg-painel-cartao px-4 shadow-controle">
          <Icone nome="buscar" tamanho={18} className="shrink-0 text-texto-fraco" />
          <span className="sr-only">Buscar por mesa</span>
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            placeholder="Buscar por mesa…"
            className="h-full min-w-0 flex-1 bg-transparent text-sm text-texto placeholder:text-texto-fraco"
          />
        </label>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {filtradas.map((m) => (
          <MesaCard key={m.nome} mesa={m} agora={agora} />
        ))}
      </div>
      {filtradas.length === 0 && (
        <p className="mt-8 text-center text-sm text-texto-fraco">Nenhuma mesa encontrada.</p>
      )}
    </div>
  );
}

function MesaCard({ mesa, agora }: { mesa: Mesa; agora: number }) {
  const ocupada = mesa.comandas.length > 0;
  const total = mesa.comandas.reduce((s, c) => s + c.total, 0);
  // Mesma linguagem do mapa da tela inicial: cheio = ocupada, contorno = pediu
  // a conta, neutro = livre. Vermelho só quando alguém marcou atenção.
  const pediuConta = mesa.comandas.some((c) => c.contaPedida);
  const quemMarcou = mesa.comandas.find((c) => c.contaPedida)?.contaPor ?? null;
  const atencao = mesa.comandas.flatMap((c) => c.atencao ?? []);
  const obs = [...new Set(mesa.comandas.flatMap((c) => c.obs ?? []))];
  // Quadradinho com o número: cheio = ocupada, contorno = conta pedida, neutro = livre.
  const numero = mesa.tipo === "mesa" && (
    <span
      aria-hidden
      className={`flex h-[30px] min-w-[30px] items-center justify-center rounded-mesa px-1 font-numero text-[13px] font-bold ${
        atencao.length ? "pilula-urgente-solido"
          : pediuConta ? "bg-painel-cartao text-texto shadow-[inset_0_0_0_2px_var(--marca-primaria)]"
            : ocupada ? "bg-primaria text-marca-sobre-primaria shadow-brilho" : "bg-superficie-suave text-texto-fraco"
      }`}
    >
      {mesa.nome.replace(/\D/g, "") || "·"}
    </span>
  );

  // Mesa livre: o cartão inteiro abre a comanda, num toque.
  if (!ocupada && mesa.tipo !== "balanca") {
    return (
      <FormAbrir mesa={mesa.nome} className="flex self-start">
        <Enviar aria-label={`Abrir comanda: ${mesa.nome}`} className="cartao flex min-h-[72px] w-full items-center p-3.5 text-left transition hover:bg-destaque [&>span:first-child]:w-full">
          {numero}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-semibold text-texto">{mesa.nome}</span>
            <span className="block text-xs text-texto-suave">Livre · abrir comanda</span>
          </span>
          <Icone nome="novo" tamanho={18} className="shrink-0 text-texto-fraco" />
        </Enviar>
      </FormAbrir>
    );
  }

  return (
    <div className={`cartao flex flex-col p-3.5 ${atencao.length ? "ring-2 ring-[var(--urgente-solido)]" : pediuConta ? "ring-2 ring-primaria" : ""}`}>
      <div className="mb-2 flex items-center gap-2">
        {ocupada && mesa.tipo !== "balanca" ? (
          <Link
            href={`/salao/mesa/${encodeURIComponent(mesa.nome)}`}
            className="flex min-h-11 min-w-0 items-center gap-2 font-semibold text-texto hover:underline"
            title="Ver detalhes da mesa"
          >
            {/* No celular o cartão é estreito: fica só o quadradinho com o número. */}
            {numero}
            <span className={numero ? "truncate max-sm:sr-only" : "truncate"}>{mesa.nome}</span>
          </Link>
        ) : (
          <span className="truncate font-semibold text-texto">{mesa.nome}</span>
        )}
        <span className={`ml-auto shrink-0 whitespace-nowrap font-numero text-sm tracking-apertada ${ocupada ? "font-semibold text-texto" : "text-texto-fraco"}`}>
          {ocupada ? brl(total) : "Livre"}
        </span>
      </div>

      {(pediuConta || atencao.length > 0 || obs.length > 0) && (
        <div className="mb-2 flex flex-wrap gap-1.5">
          {atencao.map((a) => <span key={a} className="pilula pilula-urgente-solido whitespace-normal"><Icone nome="alerta" tamanho={13} /> {a}</span>)}
          {pediuConta && <span className="pilula whitespace-normal">pediu a conta{quemMarcou ? ` · ${quemMarcou}` : ""}</span>}
          {obs.map((o) => <span key={o} className="pilula pilula-neutra whitespace-normal">Obs.: {o}</span>)}
        </div>
      )}

      {/* A Balança chega a ter centenas no almoço: a lista rola dentro do cartão. */}
      <div className="mb-2 max-h-52 space-y-1 overflow-y-auto">
        {!ocupada && <p className="text-xs text-texto-suave">Sem comandas</p>}
        {mesa.comandas.map((c) => (
          <Link
            key={c.id}
            href={`/salao/comandas/${c.id}`}
            className="flex min-h-11 items-center gap-2 rounded-mesa bg-painel-fundo px-2.5 text-[13px] transition hover:bg-destaque"
          >
            <span className="min-w-0 flex-1 leading-tight">
              <span className="font-semibold text-texto">{c.numero}</span>
              <span className="whitespace-nowrap text-xs text-texto-suave max-sm:block sm:ml-2">{haQuanto(c.abertaEm, agora)}</span>
            </span>
            <span className="font-numero tracking-apertada text-texto">{brl(c.total)}</span>
          </Link>
        ))}
      </div>

      {mesa.tipo === "balanca" ? (
        <Link href="/salao/balanca" className="btn-mini mt-auto w-full">
          <Icone nome="balanca" tamanho={15} /> Pesar
        </Link>
      ) : (
        <FormAbrir mesa={mesa.nome} className="mt-auto">
          <Enviar aria-label={`Mais uma comanda: ${mesa.nome}`} className="btn-mini w-full">+ Comanda</Enviar>
        </FormAbrir>
      )}
    </div>
  );
}
