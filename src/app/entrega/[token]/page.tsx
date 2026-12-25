import type { Metadata, Viewport } from "next";
import { lerMarca } from "@/lib/marca";
import { empresaAtual } from "@/lib/empresa";
import { SemZoom } from "@/components/sem-zoom";
import { SairDoAparelho } from "@/components/sair-do-aparelho";
import { minhasEntregas, sessaoEntregador } from "./entrega-actions";
import { EntregaClient } from "./entrega-client";

// Manifest por token: o atalho na tela inicial abre em /entrega/{token}, e não no site.
export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const [{ token }, { nomeCurto }] = await Promise.all([params, lerMarca()]);
  return {
    title: `Entregas · ${nomeCurto}`,
    robots: { index: false, follow: false },
    manifest: `/entrega/${encodeURIComponent(token)}/manifest.webmanifest`,
    icons: { icon: "/icons/motelli-entregador-192.png", apple: "/icons/motelli-entregador-192.png" },
    appleWebApp: { capable: true, title: "Entregas", statusBarStyle: "black-translucent" },
  };
}
// App do entregador: escuro sempre, na cor escura da empresa.
export async function generateViewport(): Promise<Viewport> {
  const { escuro } = await lerMarca();
  // viewportFit cover: no app do iPhone a tela vai até embaixo da barra de
  // status e do risco de início; com isso o CSS enxerga env(safe-area-inset-*)
  // e o cabeçalho/barra de abas desviam deles (entrega-client.tsx).
  return { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, viewportFit: "cover", themeColor: escuro };
}
export const dynamic = "force-dynamic";

// App do entregador: entra pelo link pessoal (token), sem login.
export default async function EntregaPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const boy = await sessaoEntregador(token);
  if (!boy) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-painel-fundo p-6 text-center text-texto-suave">
        <div>
          <p className="text-2xl font-bold">Link inválido</p>
          <p className="mt-2 text-sm">Peça o seu link de entregador pra gerência.</p>
          <div className="mt-6"><SairDoAparelho /></div>
        </div>
      </div>
    );
  }
  // O nome da empresa vai pra notificação fixa do GPS, que o entregador vê
  // por horas na barra do celular. Num app que serve vários restaurantes, ali
  // tem que estar o nome de quem ele trabalha.
  const [dados, empresa] = await Promise.all([minhasEntregas(token), empresaAtual()]);
  return (
    <>
      <SemZoom />
      <EntregaClient token={token} boy={boy} inicial={dados!} empresa={empresa?.nome ?? "Entregas"} />
    </>
  );
}
