import type { Metadata, Viewport } from "next";
import Link from "next/link";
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

function SemAcessoGarcom({ nome }: { nome: string | null }) {
  return (
    <main data-tema="escuro" className="area-segura flex min-h-dvh items-center justify-center bg-painel-fundo p-4">
      <CoresDaEmpresa />
      <div className="cartao w-full max-w-sm p-6 text-center">
        <h1 className="font-numero text-xl font-bold text-texto">O modo garçom não abriu</h1>
        <p className="mt-2 text-sm text-texto-suave">
          Este celular está no sistema com {nome ? <>o usuário <b className="text-texto">{nome}</b>, que não tem</> : "um usuário que não tem"} o app do garçom liberado.
        </p>
        <p className="mt-2 text-sm text-texto-suave">
          Abra o app da equipe e toque em &quot;Modo garçom&quot;, ou peça para o responsável liberar o garçom nesse usuário.
        </p>
        <Link href="/dashboard" className="btn-mini mt-4">Ir para o sistema</Link>
      </div>
    </main>
  );
}

export default async function GarcomLayout({ children }: { children: React.ReactNode }) {
  // Entra: usuário do sistema com permissão de garçom/salão, ou colaborador
  // marcado como garçom vindo do app pessoal (cookie).
  const s = await sessaoGarcom();
  if (!s) redirect(await destinoSemSessaoGarcom());
  if (!s.podeGarcom) {
    // Celular logado no sistema com um usuário sem garçom. Se ele já foi usado
    // com o "Modo garçom" do app, renova por lá (que explica, se não der). Senão
    // diz o motivo, em vez de largar a pessoa na tela inicial do sistema.
    const destino = await destinoSemSessaoGarcom();
    if (destino.startsWith("/eu/")) redirect(destino);
    return <SemAcessoGarcom nome={s.nome} />;
  }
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
