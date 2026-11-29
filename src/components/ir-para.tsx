"use client";
// "Ir para…" (Etapa 5 do plano dos menus, 29/11/2026): Ctrl+K (ou a lupa do
// menu) abre uma busca por nome de tela — digita "acerto" e vai direto, sem
// passar por menu nenhum. Só lista as telas que a pessoa pode abrir (a lista
// vem filtrada do layout). Setas escolhem, Enter abre, Esc fecha.
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icone } from "@/components/icone";
import type { Destino } from "@/lib/abas-areas";

export const EVENTO_IR_PARA = "ir-para";
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function IrPara({ destinos }: { destinos: Destino[] }) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [q, setQ] = useState("");
  const [sel, setSel] = useState(0);
  const campo = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const abrir = () => { setQ(""); setSel(0); setAberto(true); };
    const aoTeclar = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        abrir();
      }
    };
    window.addEventListener("keydown", aoTeclar);
    window.addEventListener(EVENTO_IR_PARA, abrir);
    return () => { window.removeEventListener("keydown", aoTeclar); window.removeEventListener(EVENTO_IR_PARA, abrir); };
  }, []);
  useEffect(() => { if (aberto) campo.current?.focus(); }, [aberto]);

  const achados = useMemo(() => {
    const termos = semAcento(q).split(/\s+/).filter(Boolean);
    if (!termos.length) return destinos.slice(0, 12);
    const comNota = destinos.map((d) => {
      const nome = semAcento(d.nome), resto = semAcento(`${d.area} ${d.palavras ?? ""}`);
      if (!termos.every((t) => nome.includes(t) || resto.includes(t))) return null;
      // Nome que começa com o que foi digitado vem antes.
      const nota = (nome.startsWith(termos[0]) ? 0 : nome.includes(termos[0]) ? 1 : 2);
      return { d, nota };
    }).filter(Boolean) as { d: Destino; nota: number }[];
    return comNota.sort((a, b) => a.nota - b.nota).slice(0, 12).map((x) => x.d);
  }, [q, destinos]);

  if (!aberto) return null;
  const ir = (d?: Destino) => { if (!d) return; setAberto(false); router.push(d.href); };

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/40 px-4 pt-[12vh]" onMouseDown={(e) => { if (e.target === e.currentTarget) setAberto(false); }}>
      <div role="dialog" aria-modal="true" aria-label="Ir para uma tela" className="cartao w-full max-w-lg p-3">
        <div className="flex items-center gap-2">
          <Icone nome="buscar" tamanho={18} className="ml-1 shrink-0 text-texto-fraco" />
          <input
            ref={campo}
            value={q}
            onChange={(e) => { setQ(e.target.value); setSel(0); }}
            onKeyDown={(e) => {
              if (e.key === "Escape") { e.preventDefault(); setAberto(false); }
              else if (e.key === "ArrowDown") { e.preventDefault(); setSel((s) => Math.min(s + 1, achados.length - 1)); }
              else if (e.key === "ArrowUp") { e.preventDefault(); setSel((s) => Math.max(s - 1, 0)); }
              else if (e.key === "Enter") { e.preventDefault(); ir(achados[sel]); }
            }}
            placeholder="Ir para… (ex.: acerto, fiado, ponto)"
            aria-label="Nome da tela"
            className="campo w-full"
          />
        </div>
        <ul className="mt-2 max-h-[55vh] overflow-y-auto" role="listbox" aria-label="Telas">
          {achados.length === 0 && <li className="px-3 py-4 text-sm text-texto-suave">Nenhuma tela com esse nome. Tente outra palavra.</li>}
          {achados.map((d, i) => (
            <li key={d.href} role="option" aria-selected={i === sel}>
              <button
                type="button"
                onMouseEnter={() => setSel(i)}
                onClick={() => ir(d)}
                className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-controle px-3 text-left text-sm ${i === sel ? "bg-destaque text-texto" : "text-texto-suave hover:bg-superficie-suave"}`}
              >
                <span className="font-semibold text-texto">{d.nome}</span>
                <span className="text-xs text-texto-fraco">{d.area}</span>
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-2 px-1 text-xs text-texto-fraco">↑ ↓ escolhe · Enter abre · Esc fecha · abre de qualquer tela com Ctrl+K</p>
      </div>
    </div>
  );
}
