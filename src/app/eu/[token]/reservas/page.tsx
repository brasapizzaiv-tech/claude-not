import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { ReservasHoje } from "@/app/(painel)/reservas/hoje/mobile";
import { atribuirMesaApp, colabRecepcao, marcarChegouApp, reservasDoDiaApp } from "./actions";

export const metadata = { title: "Reservas de hoje" };
export const dynamic = "force-dynamic";

const hojeBR = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

// Só abre pra quem tem a caixinha "Recepção" e entrou com o PIN. A conferência é
// no servidor, aqui e em cada ação (não é só esconder o botão).
export default async function ReservasAppPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  const { token } = await params;
  const sp = await searchParams;
  const hoje = hojeBR();
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(sp.dia ?? "") ? sp.dia : hoje;
  const [colab, reservas] = await Promise.all([colabRecepcao(token), reservasDoDiaApp(token, dia)]);

  if (!colab || !reservas) {
    return (
      <div className="mx-auto max-w-md p-6 text-center">
        <p className="text-texto-suave">Esta tela é só pra quem tem a liberação da Recepção. Entre com o PIN de novo ou peça a liberação ao responsável.</p>
        <Link href={`/eu/${token}`} className="btn-mini mt-3">← Voltar</Link>
      </div>
    );
  }

  const { count: mapas } = await createAdminClient()
    .from("salao_montagens").select("turno", { count: "exact", head: true }).eq("empresa_id", colab.empresaId).eq("data", dia);

  return (
    <div className="min-h-screen bg-painel-fundo">
      <div className="flex w-full items-center justify-between px-4 pt-3 sm:px-6 lg:px-[30px]">
        <Link href={`/eu/${token}`} className="btn-mini">← Voltar</Link>
        <span className="text-[13.5px] text-texto-suave">{colab.nome.split(" ")[0]}</span>
      </div>
      <ReservasHoje
        dia={dia}
        hoje={hoje}
        reservas={reservas}
        base={`/eu/${token}/reservas`}
        temMapa={!!mapas}
        acoes={{
          marcarChegou: marcarChegouApp.bind(null, token),
          atribuirMesa: atribuirMesaApp.bind(null, token),
        }}
      />
    </div>
  );
}
