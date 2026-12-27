import { cookies } from "next/headers";
import type { Metadata } from "next";
import { lerMarca } from "@/lib/marca";
import { createClient } from "@/lib/supabase/server";
import { motivoValido, primeiroNome, TEXTO_GARCOM_NEGADO } from "@/lib/app-equipe-tela";
import { CriarPin, EntrarPin } from "./pin";
import type { PedidoColab } from "./pedidos";
import { InicioDoApp, type Contagem } from "./inicio";
import { TentarDeNovo } from "./tentar-de-novo";
import { SairEu } from "./sair-eu";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ token: string }>;
}): Promise<Metadata> {
  const { token } = await params;
  const { nomeCurto } = await lerMarca();
  return {
    title: { absolute: `${nomeCurto} · Equipe` },
    appleWebApp: { capable: true, statusBarStyle: "default", title: nomeCurto },
    // Manifesto próprio: o app instalado abre no link da pessoa, não no site.
    manifest: `/eu/${token}/manifest.json`,
  };
}

async function Moldura({ children }: { children: React.ReactNode }) {
  const { logoUrl: logoDaEmpresa, nomeCurto } = await lerMarca();
  return (
    <div className="flex min-h-screen items-center justify-center bg-painel-fundo p-6">
      <div className="cartao w-full max-w-sm p-6">
        <div className="mb-5 flex flex-col items-center">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoDaEmpresa} alt="" className="h-14 w-14 object-contain" />
          <p className="mt-2 text-xs font-semibold text-texto-fraco">
            {nomeCurto} · Equipe
          </p>
        </div>
        {children}
        <SairEu />
      </div>
    </div>
  );
}

export default async function AppColaboradorPage({
  params, searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ garcom?: string }>;
}) {
  const { token } = await params;
  const motivo = motivoValido((await searchParams).garcom);
  const supabase = await createClient();
  const { data: status, error } = await supabase.rpc("colaborador_status", { p_token: token });

  // Leitura que falhou não é link inválido nem PIN errado: avisa e deixa tentar.
  const semLeitura = (
    <Moldura><TentarDeNovo>Não consegui abrir agora. Confira a internet e tente de novo.</TentarDeNovo></Moldura>
  );
  if (error) return semLeitura;
  if (!status) {
    return (
      <Moldura>
        <h1 className="text-center text-lg font-bold text-texto">Link inválido</h1>
        <p className="mt-2 text-center text-sm text-texto-suave">Peça um novo link ao responsável.</p>
      </Moldura>
    );
  }

  // Garçom avulso com o link da noite vencido: ele não tem PIN, então aqui não
  // aparece "Crie um PIN", só o que fazer.
  if (motivo === "vencido") {
    return (
      <Moldura>
        <h1 className="text-center text-lg font-bold text-texto">{TEXTO_GARCOM_NEGADO.vencido.titulo}</h1>
        <p className="mt-2 text-center text-sm text-texto-suave">{TEXTO_GARCOM_NEGADO.vencido.texto}</p>
      </Moldura>
    );
  }

  const saudacao = <h1 className="mb-4 text-center font-numero text-2xl font-bold text-texto">Oi, {primeiroNome(status.nome as string)}</h1>;
  if (!status.tem_pin) return <Moldura>{saudacao}<CriarPin token={token} /></Moldura>;

  const pin = (await cookies()).get(`eu_${token}`)?.value ?? "";
  const [home, peds] = pin
    ? await Promise.all([
        supabase.rpc("colaborador_home", { p_token: token, p_pin: pin }),
        supabase.rpc("colaborador_pedidos", { p_token: token, p_pin: pin }),
      ])
    : [null, null];
  if (home?.error) return semLeitura;
  if (!home?.data || home.data.erro) {
    return <Moldura>{saudacao}<EntrarPin token={token} paraGarcom={motivo === "pin"} /></Moldura>;
  }

  return (
    <InicioDoApp
      token={token}
      nome={home.data.nome as string}
      contagens={(home.data.contagens as Contagem[] | null) ?? []}
      pedidos={(peds?.data?.pedidos as PedidoColab[] | undefined) ?? []}
      produtos={(peds?.data?.produtos as { id: string; nome: string }[] | undefined) ?? []}
      pedidosFalharam={!!peds?.error}
      pinAntigo={/^\d{4}$/.test(pin)}
      motivo={motivo}
    />
  );
}
