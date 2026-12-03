import Link from "next/link";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { pinConfere } from "@/lib/pin-colaborador";
import { TURNO } from "@/lib/folgas";

export const metadata = { title: "Reservas e folgas" };
export const dynamic = "force-dynamic";

// "Reservas e folgas" no app da equipe (pedido do Rafael, 03/12/2026): quem
// tem a caixinha "Vê reservas e folgas" (migration 0340) e entrou com o PIN vê,
// nos próximos 15 dias, quantas reservas tem por dia e turno e quem vai faltar
// (folgas aprovadas). Só leitura; tudo conferido aqui no servidor.
const DIAS = 15;
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const somarDias = (iso: string, n: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const nomeDia = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit" });

async function colabAgenda(token: string) {
  if (!token) return null;
  const admin = createAdminClient();
  const { data } = await admin.from("colaboradores").select("id, nome, ativo, ve_agenda, pin, empresa_id").eq("token", token).maybeSingle();
  if (!data || !data.ativo || !data.ve_agenda) return null;
  const pin = (await cookies()).get(`eu_${token}`)?.value ?? "";
  if (!data.pin || !(await pinConfere(token, pin))) return null;
  return { nome: data.nome as string, empresaId: data.empresa_id as string };
}

type Turno = { turno: string; reservas: number; pessoas: number; esperando: number };
type Folga = { nome: string; turno: string };

export default async function AgendaAppPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const colab = await colabAgenda(token);
  if (!colab) {
    return (
      <div className="mx-auto max-w-md p-6 text-center">
        <p className="text-texto-suave">Esta tela é só pra quem tem a liberação de Reservas e folgas. Entre com o PIN de novo ou peça a liberação ao responsável.</p>
        <Link href={`/eu/${token}`} className="btn-mini mt-3">← Voltar</Link>
      </div>
    );
  }

  const hoje = hojeSP();
  const ate = somarDias(hoje, DIAS - 1);
  const admin = createAdminClient();
  const [{ data: res }, { data: pedidos }, { data: equipe }] = await Promise.all([
    admin.from("reservas").select("data, turno, pessoas, status").eq("empresa_id", colab.empresaId).gte("data", hoje).lte("data", ate).neq("status", "cancelada").limit(1000),
    admin.from("folgas_pedidos").select("funcionario_id, data, grupo_alvo").eq("empresa_id", colab.empresaId).eq("status", "Aprovado").gte("data", hoje).lte("data", ate).order("data").limit(1000),
    admin.from("folgas_funcionarios").select("id, nome, grupo, grupo2").eq("empresa_id", colab.empresaId).eq("ativo", true),
  ]);

  // Reservas por dia e turno: quantas, quantas pessoas, quantas sem resposta.
  const porDia = new Map<string, Map<string, Turno>>();
  for (const r of (res as { data: string; turno: string; pessoas: number | null; status: string }[]) ?? []) {
    const dia = String(r.data).slice(0, 10);
    const turnos = porDia.get(dia) ?? new Map<string, Turno>();
    const t = turnos.get(r.turno) ?? { turno: r.turno, reservas: 0, pessoas: 0, esperando: 0 };
    t.reservas++;
    t.pessoas += Number(r.pessoas ?? 0);
    if (r.status === "nova" || r.status === "aguardando") t.esperando++;
    turnos.set(r.turno, t);
    porDia.set(dia, turnos);
  }

  // Folgas aprovadas: o turno vem do pedido; sem ele, quem trabalha nos dois
  // turnos folga o dia inteiro e quem trabalha num só, o turno dele (igual ao mural).
  const quem = new Map<number, { nome: string; grupo: string; grupo2: string | null }>();
  for (const f of (equipe as { id: number; nome: string; grupo: string; grupo2: string | null }[]) ?? []) quem.set(f.id, f);
  const turnoDe = (alvo: string | null, f?: { grupo: string; grupo2: string | null }) => {
    if (alvo) return TURNO[alvo] ?? "Dia inteiro";
    if (f?.grupo2) return "Dia inteiro";
    return (f?.grupo && TURNO[f.grupo]) || "Dia inteiro";
  };
  const folgasDia = new Map<string, Folga[]>();
  for (const p of (pedidos as { funcionario_id: number; data: string; grupo_alvo: string | null }[]) ?? []) {
    const f = quem.get(Number(p.funcionario_id));
    if (!f) continue;
    const dia = String(p.data).slice(0, 10);
    folgasDia.set(dia, [...(folgasDia.get(dia) ?? []), { nome: f.nome.trim().split(/\s+/).slice(0, 2).join(" "), turno: turnoDe(p.grupo_alvo, f) }]);
  }

  const dias = Array.from({ length: DIAS }, (_, i) => somarDias(hoje, i));
  const totalRes = [...porDia.values()].reduce((s, m) => s + [...m.values()].reduce((a, t) => a + t.reservas, 0), 0);
  const totalPessoas = [...porDia.values()].reduce((s, m) => s + [...m.values()].reduce((a, t) => a + t.pessoas, 0), 0);
  const totalFolgas = [...folgasDia.values()].reduce((s, l) => s + l.length, 0);

  return (
    <div className="min-h-screen bg-painel-fundo pb-10">
      <div className="mx-auto w-full max-w-xl px-4 pt-3">
        <div className="flex items-center justify-between">
          <Link href={`/eu/${token}`} className="btn-mini">← Voltar</Link>
          <span className="text-xs text-texto-fraco">{colab.nome.split(" ")[0]}</span>
        </div>
        <h1 className="titulo-pagina mt-4">Reservas e folgas</h1>
        <p className="mt-1 text-sm text-texto-suave">Próximos {DIAS} dias.</p>

        <div className="mt-4 grid grid-cols-3 gap-2">
          <div className="rounded-cartao bg-destaque p-3">
            <div className="rotulo">Reservas</div>
            <div className="numero-grande text-2xl text-texto">{totalRes}</div>
          </div>
          <div className="rounded-cartao bg-painel-cartao p-3 shadow-controle">
            <div className="rotulo">Pessoas</div>
            <div className="numero-grande text-2xl text-texto">{totalPessoas}</div>
          </div>
          <div className="rounded-cartao bg-painel-cartao p-3 shadow-controle">
            <div className="rotulo">Folgas</div>
            <div className="numero-grande text-2xl text-texto">{totalFolgas}</div>
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {dias.map((dia, i) => {
            const turnos = [...(porDia.get(dia)?.values() ?? [])].sort((a, b) => a.turno.localeCompare(b.turno));
            const folgas = (folgasDia.get(dia) ?? []).sort((a, b) => a.nome.localeCompare(b.nome));
            const quando = i === 0 ? "Hoje" : i === 1 ? "Amanhã" : null;
            const vazio = turnos.length === 0 && folgas.length === 0;
            return (
              <section key={dia} className={`cartao p-4 ${vazio ? "opacity-70" : ""}`}>
                <h2 className="flex flex-wrap items-center gap-2 font-semibold capitalize text-texto">
                  {nomeDia(dia)}
                  {quando && <span className="pilula normal-case">{quando}</span>}
                </h2>
                {vazio ? (
                  <p className="mt-1 text-sm text-texto-suave">Sem reservas e ninguém de folga.</p>
                ) : (
                  <div className="mt-2 space-y-3">
                    <div>
                      <div className="rotulo mb-1">Reservas</div>
                      {turnos.length === 0 ? (
                        <p className="text-sm text-texto-suave">Nenhuma reserva.</p>
                      ) : (
                        <ul className="space-y-1">
                          {turnos.map((t) => (
                            <li key={t.turno} className="flex flex-wrap items-center justify-between gap-2 text-sm text-texto">
                              <span className="font-medium">{t.turno}</span>
                              <span className="flex items-center gap-2">
                                {t.esperando > 0 && <span className="pilula pilula-urgente">{t.esperando} sem resposta</span>}
                                <span className="font-numero">{t.reservas} {t.reservas === 1 ? "reserva" : "reservas"} · {t.pessoas} {t.pessoas === 1 ? "pessoa" : "pessoas"}</span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div>
                      <div className="rotulo mb-1">De folga</div>
                      {folgas.length === 0 ? (
                        <p className="text-sm text-texto-suave">Ninguém de folga.</p>
                      ) : (
                        <ul className="flex flex-wrap gap-2">
                          {folgas.map((f, k) => (
                            <li key={`${f.nome}-${k}`} className="pilula pilula-neutra">
                              {f.nome} · {f.turno}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
