"use client";

// TV da saída do rodízio, versão que se atualiza sozinha. O banco avisa
// "mudou" pelo Realtime quando uma pizza é pedida / vai pro forno / fica
// pronta (mesmo canal da TV da cozinha) e a TV busca na hora; as mesas
// (grelhados, observação, troca de mesa) vêm na consulta de 15 s.
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { QuadroSaida } from "@/components/tv-saida";
import type { DadosSaida } from "@/lib/saida-rodizio";

const INTERVALO_MS = 15_000;
// Uma consulta que falha não é queda: só avisa depois de 75 s sem resposta (igual à TV da cozinha).
const SEM_REDE_MS = 75_000;

declare global { interface Window { __tvOk?: boolean } }

export function SaidaClient({ chave, inicial, agoraInicial }: { chave: string; inicial: DadosSaida; agoraInicial: number }) {
  const [dados, setDados] = useState<DadosSaida>(inicial);
  const [agora, setAgora] = useState(agoraInicial);
  const [conectado, setConectado] = useState(true);
  const [ultimaOk, setUltimaOk] = useState(0);
  const buscarRef = useRef<(() => Promise<void>) | null>(null);
  const buscando = useRef(false);

  // Avisa a página que o código ligou (senão ela pula pro modo simples).
  useEffect(() => { window.__tvOk = true; }, []);

  useEffect(() => {
    let vivo = true;
    const buscar = async () => {
      if (buscando.current) return;
      buscando.current = true;
      try {
        const r = await fetch(`/api/tv/saida?chave=${encodeURIComponent(chave)}`, { cache: "no-store", signal: AbortSignal.timeout(6000) });
        const j = await r.json();
        if (!vivo) return;
        if (j.ok) { setDados(j as DadosSaida); setConectado(true); setUltimaOk(Date.now()); } else setConectado(false);
      } catch {
        if (vivo) setConectado(false);
      } finally {
        buscando.current = false;
      }
    };
    buscarRef.current = buscar;
    void buscar();
    const t = setInterval(buscar, INTERVALO_MS);
    const acordar = () => { if (document.visibilityState === "visible") void buscar(); };
    window.addEventListener("online", buscar);
    document.addEventListener("visibilitychange", acordar);
    return () => {
      vivo = false;
      clearInterval(t);
      window.removeEventListener("online", buscar);
      document.removeEventListener("visibilitychange", acordar);
    };
  }, [chave]);

  // Aviso do banco (pizza mexeu): busca na hora. Canal privado (migration 0209).
  const canal = dados.canal;
  useEffect(() => {
    if (!canal) return;
    const supabase = createClient();
    let t: ReturnType<typeof setTimeout> | null = null;
    const ch = supabase
      .channel(canal, { config: { private: true } })
      .on("broadcast", { event: "mudou" }, () => {
        if (t) clearTimeout(t);
        t = setTimeout(() => { t = null; void buscarRef.current?.(); }, 300);
      })
      .subscribe();
    return () => {
      if (t) clearTimeout(t);
      supabase.removeChannel(ch);
    };
  }, [canal]);

  // Versão nova publicada: recarrega (a TV fica dias aberta).
  useEffect(() => {
    let primeira: string | null = null;
    const olhar = async () => {
      try {
        const r = await fetch("/api/versao", { cache: "no-store", signal: AbortSignal.timeout(5000) });
        const v = String(((await r.json()) as { versao?: string }).versao ?? "");
        if (!v) return;
        if (primeira === null) primeira = v;
        else if (v !== primeira) window.location.reload();
      } catch { /* sem rede: tenta na próxima */ }
    };
    void olhar();
    const t = setInterval(olhar, 5 * 60000);
    return () => clearInterval(t);
  }, []);

  // Relógio (tempo de espera e a "pronta" que some depois de 2 min).
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  return <QuadroSaida dados={dados} agora={agora} conectado={ultimaOk > 0 ? agora - ultimaOk <= SEM_REDE_MS : conectado} />;
}
