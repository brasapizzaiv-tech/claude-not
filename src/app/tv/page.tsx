import type { Metadata, Viewport } from "next";
import { QuadroRodizio } from "@/components/tv-rodizio";
import { TV } from "@/lib/tv-cores";
import { filaVisivel, separarColunas, type PedidoRodizio } from "@/lib/rodizio";
import { agoraMs, aniversariantesMes, apontamentosTv, cardapioTv, chaveTvOk, eventosTv, feriadosTv, filaTv, recadosTv, temperaturaIvoti, ultimaAtividadeRodizio } from "@/lib/rodizio-server";
import { lerMarca } from "@/lib/marca";
import { TvPaginaCardapio, TvPontos, totalPaginasTv, type AniversarianteTv, type CardapioTv, type RecadoTv } from "@/components/tv-cardapio";
import { paginaDaRotacao, TV_SEM_PEDIDO_MIN } from "@/lib/dia-cardapio";
import type { ApontamentoTv } from "@/lib/checklists-core";
import type { Feriado } from "@/lib/feriados";
import type { Evento } from "@/lib/eventos";
import { cameraNoAr, cameraPausada, destinoCamera } from "@/lib/tv-camera";
import { TvClient } from "./tv-client";
import { deliveryTv, type DeliveryTv } from "@/lib/delivery-tv";
import { TvPaginaDelivery } from "@/components/tv-delivery";
import { TvComemoracao } from "@/components/tv-comemoracao";
import { empresaAtualId } from "@/lib/empresa";

// TV da cozinha: tela cheia, sem menu. A chave da URL é conferida no servidor
// antes de renderizar qualquer coisa; sem ela a página nem carrega a fila.
//
// Dois modos:
//  - normal: a fila já vem renderizada do servidor e o navegador segue
//    atualizando sozinho a cada 3 s (TvClient).
//  - simples (?modo=simples): só HTML, a página inteira recarrega a cada 5 s.
//    É pra navegador de TV antigo (LG webOS etc.), que não roda o código
//    moderno do site — nele o modo normal fica parado em "Nenhum pedido".
//    O modo normal detecta isso: se em 8 s o código não ligou, a própria
//    página pula pro modo simples (script minúsculo em JavaScript antigo).
export const metadata: Metadata = { title: "Rodízio · Cozinha", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, userScalable: false, themeColor: TV.fundo };
export const dynamic = "force-dynamic";

const SIMPLES_INTERVALO_SEG = 5;
const FALLBACK_MS = 8000;

export default async function TvPage({ searchParams }: { searchParams: Promise<{ chave?: string; modo?: string; semcamera?: string; festa?: string }> }) {
  const { chave = "", modo = "", semcamera = "", festa = "" } = await searchParams;
  const { configurada, ok } = chaveTvOk(chave);

  if (!ok) {
    return (
      <div style={{ minHeight: "100vh", background: TV.fundo, color: TV.fraco, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "system-ui, sans-serif", textAlign: "center", padding: 32 }}>
        <div>
          <p style={{ fontSize: 28, fontWeight: 800, color: "#ccc" }}>Quadro do rodízio</p>
          <p style={{ marginTop: 8, fontSize: 18 }}>
            {configurada ? "Endereço incompleto: abra o link com a chave (…/tv?chave=…)." : "Falta configurar RODIZIO_TV_CHAVE no servidor."}
          </p>
        </div>
      </div>
    );
  }

  // Câmera do buffet no ar (horário do almoço): a TV vai pra página dela, que
  // devolve a TV pra cá quando a transmissão desliga. Ver src/lib/tv-camera.ts.
  // ?semcamera=<hora> = a página da câmera voltou porque a TV não conseguiu
  // mostrar a imagem; até essa hora a TV fica na tela de sempre.
  const camera = cameraPausada(semcamera) ? null : await cameraNoAr();
  if (camera) {
    const destino = destinoCamera(camera, chave, modo);
    return (
      <div style={{ minHeight: "100vh", background: TV.fundo, color: TV.fraco, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: "system-ui, sans-serif", fontSize: "4vh" }}>
        <meta httpEquiv="refresh" content={`0;url=${destino}`} />
        <script dangerouslySetInnerHTML={{ __html: `location.replace(${JSON.stringify(destino)});` }} />
        Abrindo a câmera do buffet…
      </div>
    );
  }

  const { nomeCurto: casa } = await lerMarca();
  let inicial: PedidoRodizio[] = [];
  let recados: RecadoTv[] = [];
  let aniversariantes: AniversarianteTv[] = [];
  let cardapio: CardapioTv = { dia: "", buffet: null, saladas: null, kern: null };
  let ultimaAtividade: string | null = null;
  let apontamentos: ApontamentoTv[] = [];
  let feriados: Feriado[] = [];
  let eventos: Evento[] = [];
  let falhou = false;
  try {
    [inicial, recados, aniversariantes, cardapio, ultimaAtividade, apontamentos, feriados, eventos] = await Promise.all([filaTv(), recadosTv(), aniversariantesMes(), cardapioTv(), ultimaAtividadeRodizio(), apontamentosTv(), feriadosTv(), eventosTv()]);
  } catch { falhou = true; }
  const temperatura = await temperaturaIvoti();
  const agora = agoraMs();
  // Sem empresa reconhecida, não mostra delivery (sem filtro ia misturar as empresas).
  const empTv = await empresaAtualId().catch(() => null);
  const delivery = empTv ? await deliveryTv(empTv).catch(() => null) : null;

  if (modo === "simples") return <TvSimples casa={casa} festa={festa === "1"} delivery={delivery} pedidos={inicial} agora={agora} semRede={falhou} recados={recados} temperatura={temperatura} aniversariantes={aniversariantes} cardapio={cardapio} ultimaAtividade={ultimaAtividade} apontamentos={apontamentos} feriados={feriados} eventos={eventos} />;

  // Script em JavaScript "antigo" de propósito (sem let/const/arrow): precisa
  // rodar justamente no navegador que NÃO consegue rodar o resto.
  const fallback =
    `setTimeout(function(){if(!window.__tvOk){var u=location.pathname+location.search;` +
    `location.replace(u+(u.indexOf("?")>-1?"&":"?")+"modo=simples");}},${FALLBACK_MS});`;

  return (
    <>
      <script dangerouslySetInnerHTML={{ __html: fallback }} />
      <TvClient casa={casa} chave={chave} inicial={inicial} agoraInicial={agora} recadosInicial={recados} temperaturaInicial={temperatura} aniversariantesInicial={aniversariantes} cardapioInicial={cardapio} ultimaAtividadeInicial={ultimaAtividade} apontamentosInicial={apontamentos} feriadosInicial={feriados} eventosInicial={eventos} deliveryInicial={delivery} testarFesta={festa === "1"} />
    </>
  );
}

// Modo simples: a mesma tela, sem JavaScript. O tempo de espera e o relógio
// são calculados no servidor a cada recarga.
function TvSimples({ casa, festa = false, delivery, pedidos, agora, semRede, recados, temperatura, aniversariantes, cardapio, ultimaAtividade, apontamentos, feriados, eventos }: { casa: string; pedidos: PedidoRodizio[]; agora: number; semRede: boolean; recados: RecadoTv[]; temperatura: number | null; aniversariantes: AniversarianteTv[]; cardapio: CardapioTv; ultimaAtividade: string | null; apontamentos: ApontamentoTv[]; feriados: Feriado[]; eventos: Evento[]; delivery: DeliveryTv | null; festa?: boolean }) {
  const fila = filaVisivel(pedidos, agora);
  const ultimaMs = ultimaAtividade ? Date.parse(ultimaAtividade) : 0;
  const mostrarFila = fila.length > 0 || (ultimaMs > 0 && agora - ultimaMs < TV_SEM_PEDIDO_MIN * 60000);
  const { salgadas, doces, massas } = separarColunas(fila);
  const totalPaginas = totalPaginasTv(apontamentos);
  // Fixo na janela de pedidos; alternando antes dela (ou com pedido sobrando).
  const comDelivery = !!delivery?.ativo && delivery.modo !== "nao";
  const slot = paginaDaRotacao(agora, comDelivery ? totalPaginas * 2 : totalPaginas);
  // À noite, fora do rodízio, só a tela do delivery (metas) — sem o cardápio do dia (28/11/2026).
  const horaSP = Number(new Date(agora).toLocaleTimeString("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).slice(0, 2));
  const noite = horaSP >= 16 || horaSP < 6;
  const mostraDelivery = noite ? !!delivery : comDelivery && (delivery?.modo === "fixo" || slot % 2 === 1);
  // À noite com rodízio aberto a TV também mostra o delivery (pedido do Rafael,
  // 28/11/2026): ciclo de 60 s — 40 s no quadro do rodízio, 20 s no delivery.
  // Pizza nova do rodízio (mexida há menos de 30 s) puxa de volta pro quadro.
  const recemMexeu = ultimaMs > 0 && agora - ultimaMs < 30000;
  const vezDoDelivery = noite && !!delivery && mostrarFila && !recemMexeu && Math.floor(agora / 1000) % 60 >= 40;
  const pagina = comDelivery ? Math.floor(slot / 2) : slot;
  const hora = new Date(agora).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });

  return (
    <div style={{ height: "100vh", background: TV.fundo, color: TV.texto, fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {/* Meta batida: a página recarrega a cada 5 s, então a festa fica na tela enquanto for recente (45 s). */}
      {(() => {
        // TV antiga (sem JS): comemora nos primeiros 45 s depois de bater, com
        // os números da meta que bateu (antes mostrava sempre os do delivery).
        const bateu = (delivery?.metas ?? []).find((l) => l.meta != null && l.contador >= l.meta && l.batidaEm && agora - Date.parse(l.batidaEm) < 45000);
        if (!festa && !bateu) return null;
        return <TvComemoracao contador={bateu?.contador ?? delivery?.contador ?? 0} meta={bateu?.meta ?? delivery?.meta ?? delivery?.contador ?? 0} rotulo={bateu?.rotulo ?? delivery?.rotulo ?? "pizzas"} turno={delivery?.turno ?? "noite"} />;
      })()}
      <meta httpEquiv="refresh" content={String(SIMPLES_INTERVALO_SEG)} />
      {((!mostrarFila && mostraDelivery) || vezDoDelivery) && delivery ? (
        <TvPaginaDelivery casa={casa} d={delivery} agora={agora} />
      ) : !mostrarFila ? (
        <TvPaginaCardapio casa={casa} cardapio={cardapio} agora={agora} recados={recados} temperatura={temperatura} aniversariantes={aniversariantes} piscar={false} apontamentos={apontamentos} pagina={pagina} feriados={feriados} eventos={eventos} />
      ) : fila.length === 0 ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <p style={{ fontSize: "5.2vh", fontWeight: 800, color: TV.fraco }}>Nenhum pedido</p>
        </div>
      ) : (
        <QuadroRodizio salgadas={salgadas} doces={doces} massas={massas} agora={agora} />
      )}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 24px 14px", fontSize: "1.9vh", color: TV.fraco }}>
        <span style={{ display: "flex", alignItems: "center", gap: 16 }}>{casa} · Rodízio{(() => { const s = (delivery?.metas ?? []).find((m) => m.chave === "rodizio" || m.chave === "buffet"); return s ? <span style={{ color: s.meta != null && s.contador >= s.meta ? TV.ok : TV.laranja, fontWeight: 800 }}>{s.chave === "buffet" ? "buffet" : "rodízio"} hoje {s.contador}{s.meta != null ? ` / meta ${s.meta}` : " pessoas"}</span> : null; })()} {!mostrarFila && <TvPontos pagina={pagina} total={totalPaginas} />}</span>
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ width: 14, height: 14, borderRadius: 7, background: semRede ? TV.atraso : TV.ok, display: "inline-block" }} />
          {semRede && <span style={{ color: TV.atraso, fontWeight: 700 }}>SEM CONEXÃO</span>}
          <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 700, color: TV.suave }}>{hora}</span>
        </span>
      </div>
    </div>
  );
}
