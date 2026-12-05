import type { Metadata, Viewport } from "next";
import { TV } from "@/lib/tv-cores";
import { agoraMs, chaveTvOk } from "@/lib/rodizio-server";
import { dadosSaida } from "@/lib/saida-rodizio-server";
import { exemploSaida, type DadosSaida } from "@/lib/saida-rodizio";
import { QuadroSaida } from "@/components/tv-saida";
import { SaidaClient } from "./saida-client";

// TV da SAÍDA DO RODÍZIO: do lado de fora da cozinha, pros garçons que passam
// pizza e grelhados. Mesma chave da TV da cozinha (…/tv/saida?chave=…).
//
// Dois modos, como na TV da cozinha: normal (o navegador se atualiza sozinho)
// e simples (?modo=simples — só HTML, a página recarrega a cada 8 s, pra TV
// de navegador antigo). O normal cai sozinho pro simples se o código não ligar.
export const metadata: Metadata = { title: "Saída do rodízio", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, userScalable: false, themeColor: TV.fundo };
export const dynamic = "force-dynamic";

const SIMPLES_INTERVALO_SEG = 8;
const FALLBACK_MS = 8000;
const VAZIO: DadosSaida = { agora: "", pedidos: [], mesas: [], semMesa: [], canal: "" };

export default async function TvSaidaPage({ searchParams }: { searchParams: Promise<{ chave?: string; modo?: string; exemplo?: string }> }) {
  const { chave = "", modo = "", exemplo = "" } = await searchParams;
  const { configurada, ok: chaveOk } = chaveTvOk(chave);
  // No computador de quem programa, o exemplo abre sem a chave (são dados de mentira).
  const ok = chaveOk || (process.env.NODE_ENV === "development" && exemplo === "1");
  if (!ok) {
    return (
      <div style={{ minHeight: "100vh", background: TV.fundo, color: TV.fraco, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "system-ui, sans-serif", textAlign: "center", padding: 32 }}>
        <div>
          <p style={{ fontSize: 28, fontWeight: 800, color: TV.texto }}>Saída do rodízio</p>
          <p style={{ marginTop: 8, fontSize: 18 }}>
            {configurada ? "Endereço incompleto: abra o link com a chave (…/tv/saida?chave=…)." : "Falta configurar RODIZIO_TV_CHAVE no servidor."}
          </p>
        </div>
      </div>
    );
  }

  // Exemplo: tela cheia com dados de mentira, pra ver o desenho fora do horário.
  if (exemplo === "1") {
    const agoraEx = agoraMs();
    return (
      <>
        <QuadroSaida dados={exemploSaida(agoraEx)} agora={agoraEx} />
        <div style={{ position: "fixed", left: "42vw", top: "0.8vh", background: TV.aviso, color: "#140d09", fontFamily: "system-ui, sans-serif", fontSize: "1.7vh", fontWeight: 900, letterSpacing: "0.08em", padding: "0.4vh 0.8vw", borderRadius: "1vh", pointerEvents: "none" }}>
          EXEMPLO · dados de mentira
        </div>
      </>
    );
  }

  let dados = VAZIO;
  let falhou = false;
  try { dados = await dadosSaida(); } catch { falhou = true; }
  const agora = agoraMs();

  if (modo === "simples") {
    return (
      <>
        <meta httpEquiv="refresh" content={String(SIMPLES_INTERVALO_SEG)} />
        <QuadroSaida dados={dados} agora={agora} conectado={!falhou} />
      </>
    );
  }
  // JavaScript "antigo" de propósito: precisa rodar no navegador que NÃO roda o resto.
  const fallback =
    `setTimeout(function(){if(!window.__tvOk){var u=location.pathname+location.search;` +
    `location.replace(u+(u.indexOf("?")>-1?"&":"?")+"modo=simples");}},${FALLBACK_MS});`;
  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: fallback }} />
      <SaidaClient chave={chave} inicial={dados} agoraInicial={agora} />
    </>
  );
}
