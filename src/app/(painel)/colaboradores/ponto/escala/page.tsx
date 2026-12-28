import Link from "next/link";
import { Icone } from "@/components/icone";
import { createClient } from "@/lib/supabase/server";
import { exigirAcesso } from "@/lib/permissoes-server";
import { hojeSP } from "@/lib/assiduidade-server";
import { carregarBasePonto } from "@/lib/ponto-dados";
import { segundaDaSemana } from "@/lib/ponto-relatorio-core";
import { celulaDoDia } from "@/lib/escala-folgas-core";
import { SemanaEscala, type LinhaEscala } from "./client";

export const metadata = { title: "Escala de folgas" };
export const dynamic = "force-dynamic";

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const SEMANAS = 4;
const somar = (d: string, n: number) => { const [a, m, dd] = d.split("-").map(Number); return new Date(Date.UTC(a, m - 1, dd + n)).toISOString().slice(0, 10); };
const dowDe = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const valida = (d: string | undefined) => !!d && DATA.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`));

// ESCALA DE FOLGAS: o dia de folga de cada um na semana (5x2), quatro semanas
// por vez. Grava em ponto_horario_excecoes (dia sem horário), que o espelho, o
// prêmio e os relatórios já entendem como dia que a pessoa não trabalha.
export default async function EscalaFolgasPage({ searchParams }: { searchParams: Promise<{ de?: string }> }) {
  await exigirAcesso("/colaboradores");
  const { de: pedido } = await searchParams;
  const hoje = hojeSP();
  const de = segundaDaSemana(valida(pedido) ? (pedido as string) : hoje);
  const ate = somar(de, SEMANAS * 7 - 1);
  const supabase = await createClient();
  const base = await carregarBasePonto(supabase, de, ate);

  const semanas = Array.from({ length: SEMANAS }, (_, s) => {
    const dias = Array.from({ length: 7 }, (_, i) => somar(de, s * 7 + i)).map((dia) => ({ dia, dow: dowDe(dia), feriado: base.fechados.has(dia) }));
    const linhas: LinhaEscala[] = base.pessoas.map((p) => {
      const normal = base.horarioNormalDe(p.id);
      const ausente = (dia: string) => (base.atestados.get(p.id)?.has(dia) || base.abonos.get(p.id)?.has(dia) ? base.justificativas.get(p.id)?.get(dia) ?? "Ausente" : undefined);
      return {
        id: p.id, nome: p.nome, semHorario: !normal,
        celulas: dias.map(({ dia, dow, feriado }) => celulaDoDia({
          dia, dow, feriado, horario: normal?.(dia, dow) ?? null,
          folgaMarcada: !!base.folgasEscala.get(p.id)?.has(dia), folgaPedida: !!base.folgas.get(p.id)?.has(dia), ausencia: ausente(dia),
          admissao: p.admissao, desligamento: p.desligamento,
        })),
      };
    });
    return { dias, linhas };
  });
  const link = (d: string) => `/colaboradores/ponto/escala?de=${d}`;

  return (
    <div className="pagina">
      <h1 className="titulo-pagina">Escala de folgas</h1>
      <p className="mt-1 max-w-3xl text-[15px] text-texto-suave">Toque no dia para marcar a folga da pessoa; toque de novo para tirar. A folga da escala não conta como falta e não tira o prêmio assiduidade.</p>

      <div className="mt-4 flex flex-wrap items-end gap-2 text-sm">
        <Link href={link(somar(de, -SEMANAS * 7))} aria-label="Quatro semanas antes" className="btn-icone"><Icone nome="voltar" tamanho={18} /></Link>
        <form className="flex items-end gap-2">
          <input type="date" name="de" defaultValue={de} key={de} aria-label="Semana do dia" className="campo px-2" />
          <button className="btn-mini">Ver</button>
        </form>
        <Link href={link(somar(de, SEMANAS * 7))} aria-label="Quatro semanas depois" className="btn-icone"><Icone nome="seguir" tamanho={18} /></Link>
        <Link href="/colaboradores/ponto/escala" className="btn-mini">Esta semana</Link>
      </div>

      {base.pessoas.length === 0 ? (
        <div className="cartao mt-4 p-6 text-sm text-texto-suave">
          <p>Ninguém marcado &quot;Bate ponto no relógio&quot;. Marque no cadastro de cada um para montar a escala.</p>
          <Link href="/colaboradores" className="btn-secundario mt-3">Abrir Colaboradores</Link>
        </div>
      ) : (
        <div className="mt-4 grid items-start gap-4 2xl:grid-cols-2">
          {semanas.map((s) => <SemanaEscala key={s.dias[0].dia} dias={s.dias} linhas={s.linhas} hoje={hoje} />)}
        </div>
      )}
      <p className="mt-3 text-[13.5px] text-texto-suave">Só aparece quem bate ponto. Quem está sem horário recebe o dele em <Link href="/colaboradores/ponto/horarios" className="link">Horários</Link>.</p>
    </div>
  );
}
