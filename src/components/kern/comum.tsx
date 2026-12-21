"use client";

import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { Icone } from "@/components/icone";
import { Janela } from "@/components/janela";

// Base das telas da administração do Kern. São as mesmas telas em dois lugares:
// no painel (Delivery → Kern) e na entrada do administrativo deles (/kern). Quem
// decide o que cada um pode é sempre o servidor (/api/marmitas).
export type Entrada = "painel" | "kern";
type Chamar = <T>(rota: string, corpo?: unknown, metodo?: "POST" | "PUT" | "DELETE") => Promise<T>;
const Ctx = createContext<{ entrada: Entrada; chamar: Chamar; avisa: (texto: string, erro?: boolean) => void } | null>(null);

export function useKern() {
  const c = useContext(Ctx);
  if (!c) throw new Error("Tela do Kern fora da KernBase");
  return c;
}
export const mensagem = (e: unknown) => (e instanceof Error ? e.message : "Não deu certo. Tente de novo.");

export function KernBase({ entrada, children }: { entrada: Entrada; children: React.ReactNode }) {
  const [recado, setRecado] = useState<{ texto: string; erro: boolean; n: number } | null>(null);
  const avisa = useCallback((texto: string, erro = false) => setRecado((r) => ({ texto, erro, n: (r?.n ?? 0) + 1 })), []);
  useEffect(() => {
    if (!recado) return;
    const t = setTimeout(() => setRecado(null), recado.erro ? 8000 : 4500);
    return () => clearTimeout(t);
  }, [recado]);

  const chamar = useCallback<Chamar>(async (rota, corpo, metodo) => {
    let r: Response;
    try {
      r = await fetch(`/api/marmitas/${rota}`, {
        method: metodo ?? (corpo ? "POST" : "GET"),
        headers: { "x-entrada": entrada, ...(corpo ? { "content-type": "application/json" } : {}) },
        body: corpo ? JSON.stringify(corpo) : undefined,
        cache: "no-store",
      });
    } catch {
      throw new Error("Sem resposta. Confira a internet e tente de novo.");
    }
    const j = await r.json().catch(() => null);
    if (r.status === 401) {
      // A senha foi trocada ou excluída: volta para a tela de entrada.
      if (entrada === "kern") location.reload();
      throw new Error("Seu acesso terminou. Entre de novo.");
    }
    if (!r.ok || !j) throw new Error((j as { erro?: string } | null)?.erro ?? "Não deu certo agora. Tente de novo em instantes.");
    return j;
  }, [entrada]);

  return (
    <Ctx.Provider value={{ entrada, chamar, avisa }}>
      {children}
      <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[70] flex justify-center px-4">
        {recado && (
          <div key={recado.n} className={`max-w-xl rounded-controle px-5 py-3 text-sm font-semibold shadow-2xl ${recado.erro ? "bg-urgente-fundo text-urgente-texto" : "bg-painel-foco-fundo text-painel-foco-texto"}`}>{recado.texto}</div>
        )}
      </div>
    </Ctx.Provider>
  );
}

/** Busca no servidor ao abrir, quando a rota muda e, se pedido, de tempo em tempo. */
export function useDados<T>(rota: string, cadaMs = 0, aoAtualizar?: (novo: T, antes: T | null) => void) {
  const { chamar } = useKern();
  const [estado, setEstado] = useState<{ rota: string; dados: T | null; erro: string | null }>({ rota, dados: null, erro: null });
  const vez = useRef(0);
  const ultimo = useRef<{ rota: string; dados: T } | null>(null);
  const aviso = useRef(aoAtualizar);
  useEffect(() => { aviso.current = aoAtualizar; });

  // Devolve os dados novos para quem precisa agir em cima deles (imprimir).
  const recarregar = useCallback(async (): Promise<T> => {
    const minha = ++vez.current;
    const dados = await chamar<T>(rota);
    if (minha === vez.current) {
      const antes = ultimo.current?.rota === rota ? ultimo.current.dados : null;
      ultimo.current = { rota, dados };
      setEstado({ rota, dados, erro: null });
      aviso.current?.(dados, antes);
    }
    return dados;
  }, [chamar, rota]);

  useEffect(() => {
    const busca = () => {
      recarregar().catch((e) => setEstado((s) => ({ rota, dados: s.rota === rota ? s.dados : null, erro: mensagem(e) })));
    };
    busca();
    if (!cadaMs) return;
    const seVisivel = () => { if (document.visibilityState === "visible") busca(); };
    const t = setInterval(seVisivel, cadaMs);
    document.addEventListener("visibilitychange", seVisivel);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", seVisivel); };
  }, [recarregar, rota, cadaMs]);

  const daRota = estado.rota === rota;
  return { dados: daRota ? estado.dados : null, erro: daRota ? estado.erro : null, recarregar };
}

/** Enquanto não chegou: carregando, ou o erro com o botão de tentar de novo. */
export function Esperando({ erro, tentar }: { erro: string | null; tentar: () => Promise<unknown> }) {
  if (!erro) return <div role="status" className="cartao flex items-center justify-center gap-2 p-10 text-texto-suave"><Icone nome="esperando" tamanho={18} className="animate-spin" /> Carregando</div>;
  return (
    <div className="cartao flex flex-col items-center gap-3 p-10 text-center">
      <p role="alert" className="text-texto-suave">{erro}</p>
      <button type="button" className="btn-mini" onClick={() => { void tentar().catch(() => {}); }}><Icone nome="atualizar" tamanho={16} /> Tentar de novo</button>
    </div>
  );
}
/** A tela tem dados, mas a última atualização falhou: avisa em vez de mostrar número velho calado. */
export function FaixaErro({ erro }: { erro: string | null }) {
  return erro ? <p role="alert" className="mb-4 rounded-controle bg-aviso-fundo px-4 py-3 text-sm text-aviso-texto">A lista pode estar desatualizada. {erro}</p> : null;
}

/** Painel que abre na lateral para lançar ou editar. */
export function Lateral({ titulo, fechar, salvar, okTexto, children }: { titulo: string; fechar: () => void; salvar?: () => Promise<unknown>; okTexto?: string; children: React.ReactNode }) {
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  return (
    <Janela rotulo={titulo} onFechar={fechar} fundoFecha>
      <form
        className="fixed inset-y-0 right-0 flex w-full max-w-[460px] flex-col overflow-y-auto bg-painel-cartao shadow-2xl"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!salvar || salvando) return;
          setSalvando(true);
          setErro(null);
          try { await salvar(); } catch (x) { setErro(mensagem(x)); } finally { setSalvando(false); }
        }}
      >
        <div className="flex items-center justify-between gap-3 px-5 pt-5">
          <h2 className="font-numero text-[22px] font-bold leading-tight tracking-tight">{titulo}</h2>
          <button type="button" className="btn-icone" aria-label="Fechar" onClick={fechar}><Icone nome="fechar" tamanho={18} /></button>
        </div>
        <div className="flex flex-1 flex-col gap-4 p-5">{children}</div>
        <div className="sticky bottom-0 bg-painel-cartao px-5 pb-5 pt-3">
          {erro && <p role="alert" className="mb-3 rounded-controle bg-urgente-fundo px-3 py-2 text-sm text-urgente-texto">{erro}</p>}
          <div className="flex gap-2.5">
            {salvar && <button type="submit" disabled={salvando} aria-busy={salvando || undefined} className="btn-principal flex-1">{salvando ? <Icone nome="esperando" tamanho={18} className="animate-spin" titulo="Salvando" /> : okTexto}</button>}
            <button type="button" className={`btn-mini min-h-[46px] px-5 ${salvar ? "" : "flex-1"}`} onClick={fechar}>{salvar ? "Cancelar" : "Fechar"}</button>
          </div>
        </div>
      </form>
    </Janela>
  );
}

export function Chave({ ligada, trocar, titulo, detalhe }: { ligada: boolean; trocar: (v: boolean) => void; titulo: string; detalhe?: string }) {
  return (
    <label className="flex min-h-14 cursor-pointer items-center justify-between gap-4 border-t border-borda py-2.5 text-sm">
      <span className="min-w-0"><span className="block font-semibold">{titulo}</span>{detalhe && <span className="text-texto-suave">{detalhe}</span>}</span>
      <span className="relative h-7 w-12 shrink-0">
        <input type="checkbox" role="switch" checked={ligada} onChange={(e) => trocar(e.target.checked)} className="peer absolute inset-0 h-7 w-12 cursor-pointer appearance-none rounded-full bg-texto-fraco checked:bg-ok-texto" />
        <span className="pointer-events-none absolute left-1 top-1 h-5 w-5 rounded-full bg-painel-cartao transition-transform peer-checked:translate-x-5" />
      </span>
    </label>
  );
}

export const botaoEscolha = (on: boolean) => `min-h-11 rounded-controle border px-3.5 text-[13px] font-semibold ${on ? "border-primaria bg-destaque text-texto-marca-pilula" : "border-borda-forte bg-painel-cartao text-texto"}`;
export const TITULO = "font-numero text-[18px] font-bold tracking-tight";

/** Escolha em botões: um só ligado por vez. */
export function Escolha({ rotulo, opcoes, valor, trocar }: { rotulo: string; opcoes: { valor: string; texto: string }[]; valor: string | null; trocar: (v: string) => void }) {
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold">{rotulo}</legend>
      <div className="flex flex-wrap gap-2">
        {opcoes.map((o) => <button key={o.valor} type="button" aria-pressed={valor === o.valor} onClick={() => trocar(o.valor)} className={botaoEscolha(valor === o.valor)}>{o.texto}</button>)}
      </div>
    </fieldset>
  );
}

/** Quem procura "jose" acha "José". */
export const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export function Busca({ valor, trocar }: { valor: string; trocar: (v: string) => void }) {
  return <input type="search" className="campo w-full sm:w-64" placeholder="Buscar pelo nome" aria-label="Buscar pelo nome" value={valor} onChange={(e) => trocar(e.target.value)} />;
}
