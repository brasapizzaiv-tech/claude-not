"use client";

// Quadro do rodízio na TV da cozinha (32", vista de 3–4 m, luz forte).
//
// Recebe a fila pela rota protegida pela chave: o banco avisa "mudou" pelo
// Realtime e a TV busca na hora; de segurança, a fila a cada 30 s e o resto
// a cada 5 min. Feito pra ficar aberto a noite inteira: timers fixos, sem
// acúmulo de listeners, relógio recalculado a partir do estado (nada cresce).
import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { QuadroRodizio } from "@/components/tv-rodizio";
import { TV } from "@/lib/tv-cores";
import { TvComemoracao } from "@/components/tv-comemoracao";
import { TvPaginaCardapio, TvPontos, totalPaginasTv, type AniversarianteTv, type CardapioTv, type RecadoTv } from "@/components/tv-cardapio";
import { paginaDaRotacao, TV_SEM_PEDIDO_MIN } from "@/lib/dia-cardapio";
import type { ApontamentoTv } from "@/lib/checklists-core";
import type { Feriado } from "@/lib/feriados";
import type { Evento } from "@/lib/eventos";
import { cameraPausada } from "@/lib/tv-camera-regras";
import { filaVisivel, separarColunas, type PedidoRodizio } from "@/lib/rodizio";
import { TvPaginaDelivery } from "@/components/tv-delivery";
import type { DeliveryTv } from "@/lib/delivery-tv";

const LEVE_MS = 30_000;      // consulta de segurança da fila
// "SEM CONEXÃO" só depois de duas consultas perdidas (24/12/2026). O limite era
// de 20 s, menor que o intervalo de 30: o aviso acendia com a rede boa.
const SEM_REDE_MS = 75_000;
const COMPLETO_MS = 300_000; // cardápio, recados, feriados, temperatura...

declare global { interface Window { __tvOk?: boolean } }

export function TvClient({ casa, chave, inicial, agoraInicial, recadosInicial, temperaturaInicial, aniversariantesInicial, cardapioInicial, ultimaAtividadeInicial, apontamentosInicial = [], feriadosInicial = [], eventosInicial = [], deliveryInicial = null, testarFesta = false }: { casa: string; testarFesta?: boolean; deliveryInicial?: DeliveryTv | null; chave: string; inicial: PedidoRodizio[]; agoraInicial: number; recadosInicial: RecadoTv[]; temperaturaInicial: number | null; aniversariantesInicial: AniversarianteTv[]; cardapioInicial: CardapioTv; ultimaAtividadeInicial: string | null; apontamentosInicial?: ApontamentoTv[]; feriadosInicial?: Feriado[]; eventosInicial?: Evento[] }) {
  const [aniversariantes, setAniversariantes] = useState<AniversarianteTv[]>(aniversariantesInicial);
  const [cardapio, setCardapio] = useState<CardapioTv>(cardapioInicial);
  const [ultimaAtividade, setUltimaAtividade] = useState<string | null>(ultimaAtividadeInicial);
  const [pedidos, setPedidos] = useState<PedidoRodizio[]>(inicial);
  const [recados, setRecados] = useState<RecadoTv[]>(recadosInicial);
  const [apontamentos, setApontamentos] = useState<ApontamentoTv[]>(apontamentosInicial);
  const [feriados, setFeriados] = useState<Feriado[]>(feriadosInicial);
  const [eventos, setEventos] = useState<Evento[]>(eventosInicial);
  const [temperatura, setTemperatura] = useState<number | null>(temperaturaInicial);
  const [delivery, setDelivery] = useState<DeliveryTv | null>(deliveryInicial);
  // Comemoração de META BATIDA: tela cheia por ~22 s, uma vez por meta (o
  // aparelho lembra). ?festa=1 na TV mostra na hora, pra testar.
  const [festaAte, setFestaAte] = useState(0);
  const [festa, setFesta] = useState<{ contador: number; meta: number; rotulo: string } | null>(null);
  // Lembra o que já comemorou e o último número visto de cada meta (na
  // memória da página, além do aparelho: TV sem armazenamento comemorava a
  // cada consulta).
  const festasFeitas = useRef(new Set<string>());
  const ultimoVisto = useRef(new Map<string, number>());
  useEffect(() => {
    // Qualquer meta do turno (buffet/rodízio e delivery), uma vez por dia e
    // por meta (revisão 29/11/2026). Comemora quando a TV VÊ o número passar
    // da meta, ou, se ligou depois, quando bateu há menos de 20 min. Antes a
    // chave era a hora em que bateu, que muda quando um item antigo sai — e a
    // festa repetia; e o buffet (hora da comanda aberta) às vezes nunca saía.
    const dia = new Date(Date.now() - 9 * 3600 * 1000).toISOString().slice(0, 10);
    const chaveDe = (l: { chave: string; meta: number | null }) => `tv_meta_${l.chave}_${l.meta}_${dia}`;
    const jaFez = (k: string) => { if (festasFeitas.current.has(k)) return true; try { return !!localStorage.getItem(k); } catch { return false; } };
    const linha = testarFesta ? null : (delivery?.metas ?? []).find((l) => {
      if (l.meta == null || l.contador < l.meta || jaFez(chaveDe(l))) return false;
      const antes = ultimoVisto.current.get(l.chave);
      const viuPassar = antes != null && antes < l.meta;
      const recente = !!l.batidaEm && Date.now() - Date.parse(l.batidaEm) <= 20 * 60000;
      return viuPassar || recente;
    });
    for (const l of delivery?.metas ?? []) ultimoVisto.current.set(l.chave, l.contador);
    if (!testarFesta && !linha) return;
    if (linha) {
      const k = chaveDe(linha);
      festasFeitas.current.add(k);
      try { localStorage.setItem(k, "1"); } catch { /* sem armazenamento: fica a memória da página */ }
    }
    const t = setTimeout(() => {
      setFesta(linha ? { contador: linha.contador, meta: linha.meta ?? linha.contador, rotulo: linha.rotulo } : null);
      setFestaAte(Date.now() + (delivery?.videoMeta ? 10500 : 22000));
    }, 0);
    return () => clearTimeout(t);
  }, [delivery?.metas, delivery?.videoMeta, testarFesta]);
  const [agora, setAgora] = useState(agoraInicial);
  const [conectado, setConectado] = useState(true);
  const [ultimaOk, setUltimaOk] = useState<number>(0);
  const [canal, setCanal] = useState<string | null>(null);
  const buscarRef = useRef<((completo: boolean) => Promise<void>) | null>(null);
  const buscando = useRef(false);

  // Avisa a página que o código ligou (senão ela pula pro modo simples).
  useEffect(() => { window.__tvOk = true; }, []);

  // Busca a fila; nunca sobrepõe duas buscas. Duas consultas: a LEVE (só a
  // fila) roda quando o banco avisa "mudou" pelo Realtime e, por segurança, a
  // cada 30 s; a COMPLETA (cardápio, recados, feriados...) a cada 5 min.
  // Antes era tudo a cada 3 s: 28 mil chamadas e 22 GB por mês.
  useEffect(() => {
    let vivo = true;
    const buscar = async (completo: boolean) => {
      if (buscando.current) return;
      buscando.current = true;
      try {
        const r = await fetch(`/api/tv/fila?chave=${encodeURIComponent(chave)}${completo ? "" : "&modo=leve"}`, { cache: "no-store", signal: AbortSignal.timeout(completo ? 8000 : 4000) });
        const j = await r.json();
        if (!vivo) return;
        if (j.ok) {
          // Câmera do buffet entrou no ar: a TV vai pra ela (src/lib/tv-camera.ts).
          if (typeof j.camera === "string" && j.camera.startsWith("http://") && !cameraPausada(new URLSearchParams(window.location.search).get("semcamera"))) {
            window.location.replace(j.camera);
            return;
          }
          setPedidos(j.pedidos as PedidoRodizio[]);
          setUltimaAtividade(typeof j.ultimaAtividade === "string" ? j.ultimaAtividade : null);
          if (j.delivery !== undefined) setDelivery((j.delivery as DeliveryTv | null) ?? null);
          if (!j.leve) {
            if (Array.isArray(j.recados)) setRecados(j.recados as RecadoTv[]);
            if (Array.isArray(j.apontamentos)) setApontamentos(j.apontamentos as ApontamentoTv[]);
            if (Array.isArray(j.feriados)) setFeriados(j.feriados as Feriado[]);
            if (Array.isArray(j.eventos)) setEventos(j.eventos as Evento[]);
            if (Array.isArray(j.aniversariantes)) setAniversariantes(j.aniversariantes as AniversarianteTv[]);
            if (j.cardapio) setCardapio(j.cardapio as CardapioTv);
            setTemperatura(typeof j.temperatura === "number" ? j.temperatura : null);
            if (typeof j.canal === "string") setCanal(j.canal);
          }
          setConectado(true);
          setUltimaOk(Date.now());
        } else {
          setConectado(false);
        }
      } catch {
        if (vivo) setConectado(false);
      } finally {
        buscando.current = false;
      }
    };
    buscarRef.current = buscar;
    buscar(true);
    const tLeve = setInterval(() => buscar(false), LEVE_MS);
    const tCompleto = setInterval(() => buscar(true), COMPLETO_MS);
    // Voltou a rede / a aba voltou a ficar visível: busca tudo na hora.
    const tudo = () => buscar(true);
    const acordar = () => { if (document.visibilityState === "visible") tudo(); };
    window.addEventListener("online", tudo);
    document.addEventListener("visibilitychange", acordar);
    return () => {
      vivo = false;
      clearInterval(tLeve);
      clearInterval(tCompleto);
      window.removeEventListener("online", tudo);
      document.removeEventListener("visibilitychange", acordar);
    };
  }, [chave]);

  // O banco avisa "mudou" num canal público do Realtime (migration 0207): a
  // TV busca a fila na hora, sem ficar perguntando. O aviso não traz dado
  // nenhum; a leitura continua pela rota com a chave.
  useEffect(() => {
    if (!canal) return;
    const supabase = createClient();
    let t: ReturnType<typeof setTimeout> | null = null;
    // Canal PRIVADO: aviso vindo do banco só chega assim (migration 0209 libera
    // a leitura do tópico pra qualquer um — o aviso não carrega dado).
    const ch = supabase
      .channel(canal, { config: { private: true } })
      .on("broadcast", { event: "mudou" }, () => {
        // Vários avisos no mesmo segundo (pedido com 3 pizzas) viram uma busca.
        if (t) clearTimeout(t);
        t = setTimeout(() => { t = null; buscarRef.current?.(false); }, 300);
      })
      .subscribe();
    return () => {
      if (t) clearTimeout(t);
      supabase.removeChannel(ch);
    };
  }, [canal]);

  // Versão nova publicada: a TV fica aberta dias sem recarregar, e só os DADOS
  // se atualizavam — o desenho (cores, letras) ficava o da versão em que foi
  // aberta. A cada 5 min confere a versão do site; mudou, recarrega a página.
  useEffect(() => {
    let inicial: string | null = null;
    const olhar = async () => {
      try {
        const r = await fetch("/api/versao", { cache: "no-store", signal: AbortSignal.timeout(5000) });
        const v = String(((await r.json()) as { versao?: string }).versao ?? "");
        if (!v) return;
        if (inicial === null) inicial = v;
        else if (v !== inicial) window.location.reload();
      } catch { /* sem rede: tenta na próxima */ }
    };
    void olhar();
    const t = setInterval(olhar, 5 * 60000);
    return () => clearInterval(t);
  }, []);

  // Relógio de 1 s pro tempo de espera e pra sumir os "pronto" no prazo.
  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const fila = filaVisivel(pedidos, agora);
  // A fila tem prioridade: com pedido aberto, ou até TV_SEM_PEDIDO_MIN depois da
  // última mexida, fica na fila; senão roda as páginas de cardápio.
  const ultimaMs = ultimaAtividade ? Date.parse(ultimaAtividade) : 0;
  const mostrarFila = fila.length > 0 || (ultimaMs > 0 && agora - ultimaMs < TV_SEM_PEDIDO_MIN * 60000);
  const { salgadas, doces, massas } = separarColunas(fila);
  const totalPaginas = totalPaginasTv(apontamentos);
  // Com delivery no turno, a TV alterna: cardápio, delivery, cardápio...
  // Fixo na janela de pedidos; alternando antes dela (ou com pedido sobrando).
  const comDelivery = !!delivery?.ativo && delivery.modo !== "nao";
  const slot = paginaDaRotacao(agora, comDelivery ? totalPaginas * 2 : totalPaginas);
  // À noite a TV não mostra o cardápio do dia: fora do rodízio fica só a tela
  // do delivery (metas), pedido do Rafael (28/11/2026).
  const horaSP = Number(new Date(agora).toLocaleTimeString("en-GB", { timeZone: "America/Sao_Paulo", hour: "2-digit", hour12: false }).slice(0, 2));
  const noite = horaSP >= 16 || horaSP < 6;
  const mostraDelivery = noite ? !!delivery : comDelivery && (delivery?.modo === "fixo" || slot % 2 === 1);
  // À noite com rodízio aberto a TV também mostra o delivery (pedido do Rafael,
  // 28/11/2026): ciclo de 60 s — 40 s no quadro do rodízio, 20 s no delivery.
  // Pizza nova do rodízio (mexida há menos de 30 s) puxa de volta pro quadro.
  const recemMexeu = ultimaMs > 0 && agora - ultimaMs < 30000;
  const vezDoDelivery = noite && !!delivery && mostrarFila && !recemMexeu && Math.floor(agora / 1000) % 60 >= 40;
  const pagina = comDelivery ? Math.floor(slot / 2) : slot;
  const semRede = ultimaOk > 0 ? agora - ultimaOk > SEM_REDE_MS : !conectado;

  return (
    <div style={{ height: "100vh", background: TV.fundo, color: TV.texto, fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif", display: "flex", flexDirection: "column", overflow: "hidden" }}>
      {agora < festaAte && <TvComemoracao contador={festa?.contador ?? delivery?.contador ?? 0} meta={festa?.meta ?? delivery?.meta ?? delivery?.contador ?? 0} rotulo={festa?.rotulo ?? delivery?.rotulo ?? "pizzas"} turno={delivery?.turno ?? "noite"} video={delivery?.videoMeta ?? null} />}
      {((!mostrarFila && mostraDelivery) || vezDoDelivery) && delivery ? (
        <TvPaginaDelivery casa={casa} d={delivery} agora={agora} />
      ) : !mostrarFila ? (
        // Fora do rodízio: tela única — cardápio do dia + hora + saladas + marmitas + aniversários/recados.
        <TvPaginaCardapio casa={casa} key={pagina} cardapio={cardapio} agora={agora} recados={recados} temperatura={temperatura} aniversariantes={aniversariantes} piscar apontamentos={apontamentos} pagina={pagina} feriados={feriados} eventos={eventos} />
      ) : fila.length === 0 ? (
        <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center" }}>
          <p style={{ fontSize: "5.2vh", fontWeight: 800, color: TV.fraco }}>Nenhum pedido</p>
        </div>
      ) : (
        <QuadroRodizio salgadas={salgadas} doces={doces} massas={massas} agora={agora} />
      )}

      {/* rodapé: relógio + conexão */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 24px 14px", fontSize: "1.9vh", color: TV.fraco }}>
        <span style={{ display: "flex", alignItems: "center", gap: 16 }}>{casa} · Rodízio{(() => { const s = (delivery?.metas ?? []).find((m) => m.chave === "rodizio" || m.chave === "buffet"); return s ? <span style={{ color: s.meta != null && s.contador >= s.meta ? TV.ok : TV.laranja, fontWeight: 800 }}>{s.chave === "buffet" ? "buffet" : "rodízio"} hoje {s.contador}{s.meta != null ? ` / meta ${s.meta}` : " pessoas"}</span> : null; })()} {!mostrarFila && <TvPontos pagina={pagina} total={totalPaginas} />}</span>
        <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span
            title={semRede ? "Sem conexão" : "Conectado"}
            style={{ width: 14, height: 14, borderRadius: 7, background: semRede ? TV.atraso : TV.ok, display: "inline-block", boxShadow: semRede ? "0 0 10px #ef4444" : "0 0 10px #22c55e" }}
          />
          {semRede && <span style={{ color: TV.atraso, fontWeight: 700 }}>SEM CONEXÃO</span>}
          <span style={{ fontVariantNumeric: "tabular-nums", fontWeight: 700, color: TV.suave }}>
            {new Date(agora).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" })}
          </span>
        </span>
      </div>
    </div>
  );
}
