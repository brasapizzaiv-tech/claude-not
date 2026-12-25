import type { Metadata, Viewport } from "next";
import { lerMarca } from "@/lib/marca";
import { SemZoom } from "@/components/sem-zoom";
import { CoresDaEmpresa } from "@/components/cores-da-empresa";
import { NomeEmpresaProvider } from "@/components/nome-empresa";
import { Dialogos } from "@/components/dialogo";

// App do cliente (/pedir): manifest próprio (o atalho abre no cardápio, não no
// site), tela cheia no iPhone e zoom travado — regra da casa pra todo app.
export async function generateMetadata(): Promise<Metadata> {
  const { nomeCurto } = await lerMarca();
  return {
    manifest: "/pedir.webmanifest",
    icons: { icon: "/icons/pedir-192.png", apple: "/icons/pedir-192.png" },
    appleWebApp: { capable: true, title: `${nomeCurto} Pedidos`, statusBarStyle: "default" },
  };
}
// A cor da barra do navegador vem do cadastro da empresa, não escrita aqui.
export async function generateViewport(): Promise<Viewport> {
  const { primaria } = await lerMarca();
  return { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, themeColor: primaria };
}

export default async function PedirLayout({ children }: { children: React.ReactNode }) {
  const { nome, nomeCurto } = await lerMarca();
  return (
    <NomeEmpresaProvider nome={nome} curto={nomeCurto}>
      <CoresDaEmpresa />
      <Dialogos />
      <SemZoom />
      {children}
    </NomeEmpresaProvider>
  );
}
