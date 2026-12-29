"use client";

// Peças que se repetem nas telas do Financeiro (dez/2026): o topo com as setas do
// período, o cartão de foco, a barrinha de porcentagem e a chave que troca o endereço.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Chave } from "@/components/chave";
import { Icone } from "@/components/icone";

/** Título da tela à esquerda, comandos à direita. */
export function Topo({ titulo, sobre, children }: { titulo: string; sobre?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-3">
      <div className="mr-auto min-w-0"><h1 className="titulo-pagina">{titulo}</h1>{sobre && <p className="mt-0.5 text-[15px] text-texto-suave">{sobre}</p>}</div>
      {children}
    </div>
  );
}

/** ‹ período ›. Sem `proximo`, a seta da frente fica desligada. */
export function Setas({ anterior, proximo, de = "Mês", children }: { anterior: string | null; proximo: string | null; de?: "Mês" | "Semana"; children: React.ReactNode }) {
  const antes = de === "Mês" ? "Mês anterior" : "Semana anterior", depois = de === "Mês" ? "Próximo mês" : "Próxima semana";
  const seta = (href: string | null, rotulo: string, icone: "voltar" | "seguir") => href
    ? <Link href={href} aria-label={rotulo} className="btn-icone"><Icone nome={icone} tamanho={18} /></Link>
    : <button type="button" disabled aria-label={rotulo} className="btn-icone"><Icone nome={icone} tamanho={18} /></button>;
  return <div className="flex items-center gap-2">{seta(anterior, antes, "voltar")}<span className="min-w-32 text-center text-[15px] font-semibold text-texto">{children}</span>{seta(proximo, depois, "seguir")}</div>;
}

/** O cartão invertido, um por tela: o número que manda e, embaixo, a ação dele. */
export function Foco({ nome, valor, sobre, className = "", children }: { nome: string; valor: React.ReactNode; sobre?: React.ReactNode; className?: string; children?: React.ReactNode }) {
  return (
    <section aria-label={nome} className={`cartao-foco p-5 ${className}`} style={{ "--foco": "var(--painel-foco-texto)" } as React.CSSProperties}>
      <p className="text-[14.5px] font-semibold text-painel-foco-rotulo">{nome}</p>
      <p className="numero-grande mt-0.5 text-[32px] leading-tight [overflow-wrap:anywhere]">{valor}</p>
      {sobre && <p className="mt-1 text-[14.5px] leading-snug">{sobre}</p>}
      {children && <div className="mt-3.5 flex flex-wrap gap-2">{children}</div>}
    </section>
  );
}

/** Quanto do total, de 0 a 1. */
export function Barra({ parte, tom = "marca", className = "" }: { parte: number; tom?: "marca" | "neutra" | "urgente"; className?: string }) {
  const cor = { marca: "bg-primaria", neutra: "bg-texto-fraco", urgente: "bg-urgente-texto" }[tom];
  return <span aria-hidden className={`block h-2 overflow-hidden rounded-full bg-superficie-suave ${className}`}><span className={`block h-full rounded-full ${cor}`} style={{ width: `${Math.max(0, Math.min(100, parte * 100))}%` }} /></span>;
}

/** Chave que mora no endereço da página (a tela recarrega com o outro filtro). */
export function ChaveLink({ ligado, rotulo, href }: { ligado: boolean; rotulo: string; href: string }) {
  const router = useRouter();
  return <Chave ligado={ligado} rotulo={rotulo} aoMudar={() => { router.push(href); }} />;
}

/** De/Até. Mudou uma data, aparece o "Ver" (Enter também vale). `para` leva {de} e {ate}. */
export function Periodo({ de, ate, para }: { de: string; ate: string; para: string }) {
  const router = useRouter();
  const [d, setD] = useState(de), [a, setA] = useState(ate);
  const mudou = d !== de || a !== ate, vale = [d, a].every((x) => /^20\d{2}-\d{2}-\d{2}$/.test(x));
  const [i, f] = d <= a ? [d, a] : [a, d];
  return (
    <form className="flex flex-wrap items-center gap-2 text-[14.5px] text-texto-suave" onSubmit={(e) => { e.preventDefault(); if (vale) router.push(para.replace("{de}", i).replace("{ate}", f)); }}>
      <input type="date" aria-label="De" value={d} onChange={(e) => setD(e.target.value)} className="campo min-w-0" />
      até
      <input type="date" aria-label="Até" value={a} onChange={(e) => setA(e.target.value)} className="campo min-w-0" />
      {mudou && <button className="btn-grafite" disabled={!vale}>Ver</button>}
    </form>
  );
}

/** Botão que abre um arquivo e espera a leitura. O teclado chega no campo, que fica por baixo. */
export function BotaoArquivo({ rotulo, aceita, enviar, className = "btn-secundario" }: { rotulo: string; aceita: string; enviar: (f: File) => Promise<void>; className?: string }) {
  const router = useRouter();
  const [indo, start] = useTransition();
  return (
    <label aria-busy={indo} className={`${className} relative cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primaria ${indo ? "opacity-60" : ""}`}>
      {indo ? "Lendo o arquivo…" : rotulo}
      <input type="file" accept={aceita} disabled={indo} className="sr-only" onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) start(async () => { await enviar(f); router.refresh(); });
      }} />
    </label>
  );
}
