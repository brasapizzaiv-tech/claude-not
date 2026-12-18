"use client";

// Mapa do salão só pra VER: recepção no painel (/reservas/hoje/mapa) e no app da
// equipe (/eu/{token}/reservas/mapa). Quem monta é /reservas/salao.
import { useMemo, useState } from "react";
import Link from "next/link";
import { dataBR } from "@/lib/format";
import { calcular, mesasDoGrupo, nomesCurtos, rotuloMesa, textoMesas, type Montagem, type Planta } from "@/lib/montar-salao";
import { CORES_GRUPO, DesenhoSalao, MapaSalao, type GrupoMapa } from "@/components/salao-mapa-desenho";

export type ReservaMapa = { id: string; nome: string; pessoas: number; chegada: string | null; chegou_em: string | null };

export function VerMapaSalao({ planta, montagem, reservas, dia, turno, turnos, base, voltar }: {
  planta: Planta; montagem: Montagem; reservas: ReservaMapa[]; dia: string; turno: string;
  /** Turnos que têm mapa neste dia. */
  turnos: string[]; base: string; voltar: string;
}) {
  const [vista, setVista] = useState(planta.vistas[0].chave);
  const [sel, setSel] = useState<string | null>(null);
  const { conta, grupos } = useMemo(() => {
    const todos = [
      ...reservas.map((r) => ({ id: r.id, nome: r.nome, pessoas: r.pessoas, avulso: false, chegada: r.chegada, chegou: !!r.chegou_em })),
      ...montagem.avulsos.map((a) => ({ ...a, avulso: true, chegada: null, chegou: false })),
    ];
    const curto = nomesCurtos(todos);
    return {
      conta: calcular(planta, montagem, todos.map((g) => g.id)),
      grupos: todos.map((g, i) => ({ ...g, curto: curto[g.id], cor: CORES_GRUPO[i % CORES_GRUPO.length] })),
    };
  }, [planta, montagem, reservas]);
  const v = planta.vistas.find((x) => x.chave === vista) ?? planta.vistas[0];
  // Tocou num nome: só ele fica colorido, pra achar a mesa na hora.
  const pintados: GrupoMapa[] = sel ? grupos.filter((g) => g.id === sel) : grupos;

  return (
    <div className="pagina pb-16">
      <div className="flex flex-wrap items-center gap-2">
        <Link href={voltar} className="btn-mini">← Voltar</Link>
        <div className="min-w-0">
          <h1 className="titulo-pagina">Mapa do salão</h1>
          <p className="text-sm text-texto-suave">{turno} · {dataBR(dia)}</p>
        </div>
        {turnos.length > 1 && (
          <div className="ml-auto flex gap-2">
            {turnos.map((t) => (
              <Link key={t} href={`${base}?dia=${dia}&turno=${encodeURIComponent(t)}`} aria-current={t === turno ? "page" : undefined} className={t === turno ? "btn-mini bg-destaque" : "btn-mini"}>{t}</Link>
            ))}
          </div>
        )}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_340px] lg:items-start">
        <section className="cartao p-3" aria-label="Mapa das mesas">
          <div className="mb-2 flex flex-wrap gap-2">
            {planta.vistas.map((x) => (
              <button key={x.chave} type="button" aria-pressed={vista === x.chave} onClick={() => setVista(x.chave)} className={vista === x.chave ? "btn-mini bg-destaque" : "btn-mini"}>{x.rotulo}</button>
            ))}
          </div>
          <MapaSalao vista={v} svg={{ role: "img", "aria-label": `Mapa das mesas: ${v.rotulo}` }}>
            <DesenhoSalao planta={planta} mt={montagem} conta={conta} grupos={pintados} soGrupos={!!sel} />
          </MapaSalao>
        </section>

        <section className="cartao p-3" aria-label="Quem senta onde">
          <p className="rotulo px-2 pb-1">Toque no nome para achar a mesa</p>
          {grupos.length === 0 && <p className="p-3 text-sm text-texto-suave">Nenhuma reserva neste turno.</p>}
          {grupos.map((g) => {
            const ms = textoMesas(mesasDoGrupo(conta, g.id));
            return (
              <button key={g.id} type="button" aria-pressed={sel === g.id} onClick={() => setSel(sel === g.id ? null : g.id)}
                className={`flex min-h-14 w-full items-center gap-3 rounded-controle px-2 py-2 text-left ${sel === g.id ? "bg-destaque" : "hover:bg-superficie-suave"}`}>
                <span className="h-4 w-4 shrink-0 rounded-[5px]" style={{ background: g.cor }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold text-texto">{g.nome}</span>
                  <span className="block text-sm text-texto-suave">{ms ? rotuloMesa(ms) : "Sem mesa"}{g.chegada ? ` · ${g.chegada}` : ""}</span>
                </span>
                {g.chegou && <span className="pilula pilula-ok">chegou</span>}
                <span className="font-numero text-lg font-bold text-texto">{g.pessoas}</span>
              </button>
            );
          })}
        </section>
      </div>
    </div>
  );
}
