import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { limparMontagem, plantaDaEmpresa } from "@/lib/montar-salao";
import { VerMapaSalao, type ReservaMapa } from "@/components/salao-mapa-ver";
import { colabRecepcao } from "../actions";

export const metadata = { title: "Mapa do salão" };
export const dynamic = "force-dynamic";

const hojeBR = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

// Mapa do salão no app da equipe (só ver). Mesma porta da tela de reservas:
// caixinha "Recepção" + PIN, conferidos no servidor, e filtro pela empresa.
export default async function MapaAppPage({ params, searchParams }: {
  params: Promise<{ token: string }>; searchParams: Promise<Record<string, string>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia : hojeBR();
  const aviso = (texto: string, volta: string) => (
    <div className="mx-auto max-w-md p-6 text-center">
      <p className="text-texto-suave">{texto}</p>
      <Link href={volta} className="btn-mini mt-3">← Voltar</Link>
    </div>
  );

  const colab = await colabRecepcao(token);
  if (!colab) return aviso("Esta tela é só pra quem tem a liberação da Recepção. Entre com o PIN de novo ou peça a liberação ao responsável.", `/eu/${token}`);

  const voltar = `/eu/${token}/reservas?dia=${dia}`;
  const admin = createAdminClient();
  const [{ data: emp }, { data: ms }] = await Promise.all([
    admin.from("empresas").select("slug").eq("id", colab.empresaId).maybeSingle(),
    admin.from("salao_montagens").select("turno, dados").eq("empresa_id", colab.empresaId).eq("data", dia).order("turno"),
  ]);
  const planta = plantaDaEmpresa(emp?.slug as string | undefined);
  const m = ms?.find((x) => x.turno === sp.turno) ?? ms?.at(-1);
  if (!planta || !m) return aviso("O salão deste dia ainda não foi montado.", voltar);

  const { data: rs } = await admin
    .from("reservas").select("id, nome, pessoas, chegada, chegou_em")
    .eq("empresa_id", colab.empresaId).eq("data", dia).eq("turno", m.turno).neq("status", "cancelada").order("criado_em").order("id");
  return (
    <div className="min-h-screen bg-painel-fundo">
      <VerMapaSalao
        key={m.turno} planta={planta} montagem={limparMontagem(planta, m.dados)} reservas={(rs as ReservaMapa[] | null) ?? []}
        dia={dia} turno={m.turno} turnos={(ms ?? []).map((x) => x.turno as string)} base={`/eu/${token}/reservas/mapa`} voltar={voltar}
      />
    </div>
  );
}
