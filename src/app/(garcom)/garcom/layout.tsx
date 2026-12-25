import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { sessaoGarcom, destinoSemSessaoGarcom } from "@/lib/garcom-auth";
import { lerMarca } from "@/lib/marca";
import { SemZoom } from "@/components/sem-zoom";
import { CoresDaEmpresa } from "@/components/cores-da-empresa";
import { Dialogos } from "@/components/dialogo";

// Faz o "Adicionar à tela de início" a partir do app do garçom instalar um
// atalho que abre direto em /garcom (e não no site). No iPhone o atalho já usa
// a página atual; estas metas garantem que abra em tela cheia.
export async function generateMetadata(): Promise<Metadata> {
  const { nomeCurto } = await lerMarca();
  return {
    manifest: "/garcom.webmanifest",
    title: `${nomeCurto} Garçom`,
    appleWebApp: { capable: true, title: "Garçom", statusBarStyle: "black-translucent" },
  };
}

// Sem zoom no modo garçom (pinça/toque duplo), igual ao app da equipe: o
// garçom encostava dois dedos e a tela ficava ampliada.
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  // No app do iPhone a página vai até a borda; cada tela cheia reserva o
  // espaço do relógio e do traço com a classe area-segura (globals.css).
  viewportFit: "cover",
};

export default async function GarcomLayout({ children }: { children: React.ReactNode }) {
  // Entra: usuário do sistema com permissão de garçom/salão, ou colaborador
  // marcado como garçom vindo do app pessoal (cookie).
  const s = await sessaoGarcom();
  if (!s) redirect(await destinoSemSessaoGarcom());
  if (!s.podeGarcom) redirect("/dashboard");
  // O app do garçom é escuro SEMPRE, e isso é decisão de uso: celular na mão
  // dentro do salão, muitas vezes à noite. Não segue a escolha de tema da
  // pessoa. Declarando aqui, as telas de dentro usam os mesmos tokens do resto
  // do sistema e já saem nos tons escuros.
  //
  // `display: contents` = a caixa não existe pro layout, só pro CSS herdar.
  return (
    <div data-tema="escuro" className="contents">
      <CoresDaEmpresa />
      <Dialogos />
      <SemZoom />
      {children}
    </div>
  );
}
