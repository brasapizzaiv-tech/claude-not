import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { pinConfere } from "@/lib/pin-colaborador";
import { COOKIE_GARCOM, valorCookieGarcom } from "@/lib/garcom-auth";
import { modulosDaEmpresa } from "@/lib/modulos-empresa";
import { empresaTem } from "@/lib/permissoes";
import { motivoGarcomNegado } from "@/lib/app-equipe-tela";

// "Modo garçom" do app pessoal: confere PIN (cookie eu_{token}) e a marcação
// faz_garcom, grava o cookie do garçom e manda pra /garcom. Recusou: volta pro
// app com o motivo (?garcom=...), que a tela inicial explica.
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const origem = new URL(req.url).origin;
  const jar = await cookies();
  const pin = jar.get(`eu_${token}`)?.value ?? "";
  const admin = createAdminClient();

  const { data: colab, error } = await admin
    .from("colaboradores")
    .select("id, pin, faz_garcom, ativo, garcom_ate, empresa_id")
    .eq("token", token)
    .maybeSingle();
  if (error) return NextResponse.redirect(`${origem}/eu/${token}?garcom=leitura`);
  const c = colab as { id: string; pin: string | null; faz_garcom: boolean; ativo: boolean; garcom_ate: string | null; empresa_id: string } | null;
  // Link que não existe ou pessoa desligada: a tela do app já diz "Link inválido".
  if (!c || !c.ativo) return NextResponse.redirect(`${origem}/eu/${token}`);
  // O módulo é conferido aqui também: sem isto, a empresa sem salão ficava indo e
  // voltando entre esta rota e o /garcom, sem fim. O mesmo vale pro garçom avulso
  // com o link da noite vencido.
  const mods = await modulosDaEmpresa(c.empresa_id);
  const motivo = motivoGarcomNegado(
    { faz_garcom: c.faz_garcom, garcom_ate: c.garcom_ate, temPin: !!c.pin },
    empresaTem(mods, "garcom") || empresaTem(mods, "salao"),
    !c.pin || (await pinConfere(token, pin)),
    Date.now(),
  );
  if (motivo) return NextResponse.redirect(`${origem}/eu/${token}?garcom=${motivo}`);

  const res = NextResponse.redirect(`${origem}/garcom`);
  res.cookies.set(COOKIE_GARCOM, valorCookieGarcom(token, c.pin), {
    httpOnly: true,
    sameSite: "lax",
    secure: origem.startsWith("https"),
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
