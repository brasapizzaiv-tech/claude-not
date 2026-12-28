import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";
import { adminDaEmpresa } from "@/lib/supabase/admin-empresa";
import * as core from "@/lib/checklists-core";
import { colabChecklist } from "./actions";
import { ChecklistApp } from "./checklist-app";
import { TentarDeNovo } from "../tentar-de-novo";

export const metadata = { title: "Checklists" };
export const dynamic = "force-dynamic";

async function lerListas(empresa: string, setores: string[], dia: string) {
  let falhou = false;
  const db = adminDaEmpresa(empresa, createAdminClient(() => { falhou = true; }));
  const listas = await core.listasDoDia(db, setores, dia);
  return { listas, falhou };
}

// Checklists do dia pelo app da equipe. Só abre pra quem tem setor atribuído e
// entrou com o PIN — conferido no servidor, aqui e em cada ação.
export default async function ChecklistColabPage({
  params, searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ dia?: string; lista?: string }>;
}) {
  const { token } = await params;
  const { dia: diaParam = "", lista = "" } = await searchParams;
  const colab = await colabChecklist(token);

  if (!colab) {
    return (
      <div className="mx-auto max-w-md p-6 text-center">
        <p className="text-texto-suave">Esta tela é só pra quem tem um setor de checklist liberado — ou entre com o PIN de novo.</p>
        <Link href={`/eu/${token}`} className="btn-mini mt-3">← Voltar</Link>
      </div>
    );
  }

  const dia = core.diaValido(diaParam) ? diaParam : core.hojeSP();
  const { listas, falhou } = await lerListas(colab.empresa, colab.setores, dia);

  return (
    <div className="mx-auto min-h-screen max-w-md bg-superficie-suave p-4 pb-24">
      <div className="flex items-center justify-between">
        <Link href={`/eu/${token}`} className="btn-mini">← Voltar</Link>
        <span className="text-xs text-texto-fraco">{colab.nome.split(" ")[0]}</span>
      </div>
      {/* Sem isto, a internet caindo aparecia como "Nenhuma lista pra hoje". */}
      {falhou && <TentarDeNovo className="mt-3">Não consegui ler tudo agora. Pode faltar lista ou marcação aqui.</TentarDeNovo>}
      {(!falhou || listas.length > 0) && (
        <ChecklistApp key={colab.id} token={token} dono={{ id: colab.id, nome: colab.nome.split(" ")[0] }} dia={dia} listas={listas} momentoAgora={core.momentoAgora()} abrir={listas.some((l) => l.modelo.id === lista) ? lista : null} />
      )}
    </div>
  );
}
