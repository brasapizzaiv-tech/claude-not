"use client";
// Tablet da cozinha (KDS): pedidos do DELIVERY (o que já foi impresso, com o
// botão "Pronto") e o quadro do RODÍZIO (No forno → Pronto), na mesma tela.
// A MASSA do rodízio (porção da folha da mesa) entra no mesmo quadro, com um
// toque só: "Pronto".
// Cada tablet escolhe o que mostra (Tudo / Delivery / Rodízio) e lembra.
// A página nunca rola: o topo, os avisos e a barra "Desfazer" ficam parados e
// cada coluna rola sozinha, dizendo quantos pedidos ficaram fora da vista.
// Realtime do Supabase (usuário logado) + busca a cada 10 s como reserva.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { Icone } from "@/components/icone";
import { pareceVersaoVelha, recarregarUmaVez } from "@/components/vigia-versao";
import { createClient } from "@/lib/supabase/client";
import { ehMassa, nomeDoPedido, separarColunas, type PedidoRodizio } from "@/lib/rodizio";
import { DESFAZER_SEG, separarDelivery, type PedidoCozinha } from "@/lib/cozinha-delivery";
import { separarRodizio, toqueRepetido, type Toque } from "@/lib/cozinha-tablet";
import { avancarRodizio, cancelarRodizio, deliveryPronto, deliveryVoltarPreparo, filaDeliveryCozinha, filaRodizio, massaPronta, voltarRodizio } from "./actions";
import { TV } from "@/lib/tv-cores";
import { useGuardado } from "@/lib/use-guardado";
import { CartaoDelivery, CartaoRodizio, hhmm } from "./cartoes";
import { Coluna } from "./coluna";
import { ListaProntos, OpcoesRodizio, tituloDelivery, type ProntoDaLista } from "./janelas";

type Modo = "tudo" | "delivery" | "rodizio";
const MODOS: [Modo, string][] = [["tudo", "Tudo"], ["delivery", "Delivery"], ["rodizio", "Rodízio"]];

// Sem resposta boa por mais que isto (duas buscas e meia), a tela avisa.
const SEM_RESPOSTA_SEG = 25;

const relogio = () => Date.now();

type Resposta = { ok: boolean; mensagem?: string };
type Desfazer = { chave: string; texto: string; detalhe: string | null; ate: number; fn: () => Promise<Resposta> };

// Tela cheia lida do navegador sem quebrar a hidratação: a primeira montagem
// sai igual à do servidor ("não") e o valor de verdade entra em seguida.
function assinarTelaCheia(avisar: () => void) {
  document.addEventListener("fullscreenchange", avisar);
  return () => document.removeEventListener("fullscreenchange", avisar);
}
const emTelaCheia = () => !!document.fullscreenElement || window.matchMedia?.("(display-mode: fullscreen)").matches === true;
const semTelaCheia = () => false;

// Alerta de pedido novo (WebAudio, sem arquivo). O navegador só toca depois de
// um toque na página — por isso o botão de som no topo.
let audioCtx: AudioContext | null = null;
function tocarAlerta() {
  try {
    audioCtx ??= new AudioContext();
    if (audioCtx.state === "suspended") audioCtx.resume();
    const t0 = audioCtx.currentTime;
    [0, 0.22, 0.44].forEach((dt, i) => {
      const o = audioCtx!.createOscillator(); const g = audioCtx!.createGain();
      o.type = "sine"; o.frequency.value = i === 2 ? 1320 : 880;
      g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(0.5, t0 + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.18);
      o.connect(g).connect(audioCtx!.destination); o.start(t0 + dt); o.stop(t0 + dt + 0.2);
    });
  } catch { /* sem áudio */ }
}

export function CozinhaClient({ inicial, inicialDelivery, agoraInicial }: {
  /** Nulo = o servidor não conseguiu ler (a tela avisa em vez de parecer vazia). */
  inicial: PedidoRodizio[] | null;
  inicialDelivery: PedidoCozinha[] | null;
  /** O `Date.now()` que a página leu no servidor: a primeira montagem no navegador usa a mesma hora (o relógio de 1 s assume em seguida). */
  agoraInicial: number;
}) {
  const [pedidos, setPedidos] = useState<PedidoRodizio[]>(inicial ?? []);
  const [delivery, setDelivery] = useState<PedidoCozinha[]>(inicialDelivery ?? []);
  const [agora, setAgora] = useState(agoraInicial);
  const [realtime, setRealtime] = useState(false);
  // Pedidos esperando o servidor: só o botão DELES trava, o resto da tela segue.
  const [presos, setPresos] = useState<ReadonlySet<string>>(new Set());
  const [erro, setErro] = useState<string | null>(null);
  // Conexão: a hora da última leitura que deu certo e se a mais recente falhou.
  const leuNoServidor = inicial !== null && inicialDelivery !== null;
  const [leuAlgum, setLeuAlgum] = useState(leuNoServidor);
  const [ultimoOk, setUltimoOk] = useState(agoraInicial);
  const [falhou, setFalhou] = useState(!leuNoServidor);
  // Barra "Desfazer": uma por Pronto; aparece a mais nova que ainda está no tempo.
  const [desfazer, setDesfazer] = useState<Desfazer[]>([]);
  const [opcoes, setOpcoes] = useState<string | null>(null); // id do pedido do rodízio
  const [verProntos, setVerProntos] = useState(false);
  const ultimoToque = useRef<Toque | null>(null);
  // Preferências deste tablet (o que mostra e o som), lembradas no aparelho.
  // (entram logo depois da primeira montagem, que sai igual à do servidor: ver use-guardado)
  const [modoGuardado, guardarModo] = useGuardado("cozinha_modo");
  const modo: Modo = modoGuardado === "delivery" || modoGuardado === "rodizio" ? modoGuardado : "tudo";
  const [somGuardado, guardarSom] = useGuardado("cozinha_som");
  const som = somGuardado === "1";
  // Tela cheia: some a barra do navegador. O app instalado já abre assim.
  const cheia = useSyncExternalStore(assinarTelaCheia, emTelaCheia, semTelaCheia);
  const buscando = useRef<Promise<void> | null>(null);
  const repetir = useRef(false);
  const vistos = useRef<Set<string> | null>(null);

  // Nunca duas buscas ao mesmo tempo. Quem chega no meio de uma espera ela acabar e
  // buscar de novo: a que já estava no ar pode ter lido antes do toque.
  const recarregar = useCallback(() => {
    if (buscando.current) { repetir.current = true; return buscando.current; }
    buscando.current = (async () => {
      do {
        repetir.current = false;
        try {
          const [r, d] = await Promise.all([filaRodizio(), filaDeliveryCozinha()]);
          // O que veio entra; o que falhou mantém o que estava na tela.
          if (r) setPedidos(r);
          if (d) setDelivery(d);
          setFalhou(!r || !d);
          if (r && d) { setUltimoOk(Date.now()); setLeuAlgum(true); }
        } catch (e) {
          // Publicaram versão nova com o tablet aberto: não é falta de internet.
          if (pareceVersaoVelha(e) || unstable_isUnrecognizedActionError(e)) recarregarUmaVez();
          setFalhou(true);
        }
      } while (repetir.current);
      buscando.current = null;
    })();
    return buscando.current;
  }, []);

  // Realtime: qualquer mudança nas tabelas recarrega (simples e à prova de
  // perder evento). Polling de 10 s cobre se o canal cair.
  useEffect(() => {
    const supabase = createClient();
    const canal = supabase
      .channel("cozinha_kds")
      .on("postgres_changes", { event: "*", schema: "public", table: "pedidos_rodizio" }, () => { recarregar(); })
      .on("postgres_changes", { event: "*", schema: "public", table: "delivery_pedidos" }, () => { recarregar(); })
      .subscribe((status) => setRealtime(status === "SUBSCRIBED"));
    const t = setInterval(recarregar, 10000);
    const acordar = () => { if (document.visibilityState === "visible") recarregar(); };
    document.addEventListener("visibilitychange", acordar);
    const caiu = () => setFalhou(true);
    window.addEventListener("online", recarregar);
    window.addEventListener("offline", caiu);
    return () => {
      supabase.removeChannel(canal);
      clearInterval(t);
      document.removeEventListener("visibilitychange", acordar);
      window.removeEventListener("online", recarregar);
      window.removeEventListener("offline", caiu);
    };
  }, [recarregar]);

  useEffect(() => {
    const t = setInterval(() => setAgora(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  // Tela do tablet não apaga enquanto a página está aberta (quando o aparelho deixa).
  useEffect(() => {
    let trava: { release: () => Promise<void> } | null = null;
    const pedir = async () => {
      try {
        const wl = (navigator as unknown as { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }).wakeLock;
        if (wl && document.visibilityState === "visible") trava = await wl.request("screen");
      } catch { /* aparelho não deixa */ }
    };
    pedir();
    document.addEventListener("visibilitychange", pedir);
    return () => { document.removeEventListener("visibilitychange", pedir); trava?.release().catch(() => {}); };
  }, []);

  const { fila, prontos: prontosRodizio } = separarRodizio(pedidos, agora);
  const { salgadas, doces, massas } = separarColunas(fila);
  const { cozinha, prontos: prontosDelivery, depois } = separarDelivery(delivery, agora);
  const semConexao = falhou || agora - ultimoOk > SEM_RESPOSTA_SEG * 1000;

  // Som quando chega coisa nova pra fazer (não toca na primeira carga).
  useEffect(() => {
    const ids = [
      ...cozinha.map((p) => `d:${p.id}`),
      ...fila.filter((p) => p.status === "pendente").map((p) => `r:${p.id}`),
    ];
    if (vistos.current) {
      const novo = ids.some((id) => !vistos.current!.has(id));
      const importa = ids.some((id) => !vistos.current!.has(id) && (modo === "tudo" || (modo === "delivery" ? id.startsWith("d:") : id.startsWith("r:"))));
      if (novo && importa && som) tocarAlerta();
    }
    vistos.current = new Set([...(vistos.current ?? []), ...ids]);
  }, [cozinha, fila, som, modo]);

  function telaCheia() {
    document.documentElement.requestFullscreen?.().catch(() => setErro("Este navegador não deixa abrir em tela cheia. Use “Instalar app” no menu ⋮."));
  }

  function alternarSom() {
    const v = !som;
    guardarSom(v ? "1" : "0");
    if (v) tocarAlerta(); // toque de teste e libera o áudio no navegador
  }

  // `chave` = "d:" ou "r:" + id: só os botões deste pedido travam.
  async function agir(chave: string, fn: () => Promise<Resposta>, depoisDeOk?: () => void) {
    if (presos.has(chave)) return;
    setErro(null);
    setPresos((s) => new Set(s).add(chave));
    try {
      const r = await fn();
      if (r.ok) depoisDeOk?.();
      else setErro(r.mensagem ?? "Não deu certo. Confira a internet e tente de novo.");
      await recarregar();
    } catch {
      setErro("Não deu certo. Confira a internet e tente de novo.");
    } finally {
      setPresos((s) => { const n = new Set(s); n.delete(chave); return n; });
    }
  }

  // O segundo toque de um toque duplo não pode cair no pedido que subiu pro
  // lugar: passa por aqui antes de chegar nos botões que mudam um pedido.
  function segurarToqueDuplo(e: React.MouseEvent) {
    const pedido = (e.target as Element).closest<HTMLElement>("[data-chave]")?.dataset.chave;
    if (!pedido || e.detail === 0) return; // outro botão, ou veio do teclado
    const t: Toque = { pedido, x: e.clientX, y: e.clientY, em: e.timeStamp };
    if (toqueRepetido(ultimoToque.current, t)) e.stopPropagation();
    ultimoToque.current = t;
  }

  const tirarDaBarra = (chave: string) => setDesfazer((l) => l.filter((d) => d.chave !== chave));
  const oferecerDesfazer = (d: Omit<Desfazer, "ate">) => {
    const quando = relogio();
    setAgora(quando);
    setDesfazer((l) => [...l.filter((x) => x.chave !== d.chave && x.ate > quando), { ...d, ate: quando + DESFAZER_SEG * 1000 }]);
  };

  const voltarDelivery = (p: PedidoCozinha) => () => deliveryVoltarPreparo(p.id);
  const voltarDoRodizio = (p: PedidoRodizio) => () => voltarRodizio(p.id);
  const nomeRodizio = (p: PedidoRodizio) => `Mesa ${p.mesa} · ${p.quantidade > 1 ? `${p.quantidade}× ` : ""}${nomeDoPedido(p)}`;

  function prontoDelivery(p: PedidoCozinha) {
    const chave = `d:${p.id}`;
    agir(chave, () => deliveryPronto(p.id), () => oferecerDesfazer({
      chave, texto: `${tituloDelivery(p)} saiu como pronto`,
      detalhe: p.tipo === "retirada" ? "O cliente é avisado quando esta barra sumir." : null,
      fn: voltarDelivery(p),
    }));
  }
  function avancar(p: PedidoRodizio) {
    const chave = `r:${p.id}`;
    if (!ehMassa(p) && p.status === "pendente") { agir(chave, () => avancarRodizio(p.id, "forno")); return; }
    agir(chave, () => (ehMassa(p) ? massaPronta(p.id) : avancarRodizio(p.id, "pronto")), () => oferecerDesfazer({
      chave, texto: `${nomeRodizio(p)} saiu como pronta`, detalhe: null, fn: voltarDoRodizio(p),
    }));
  }
  const voltar = (chave: string, fn: () => Promise<Resposta>) => () => agir(chave, fn, () => tirarDaBarra(chave));

  const barra = desfazer.filter((d) => d.ate > agora).at(-1);
  const listaProntos: ProntoDaLista[] = [
    ...prontosDelivery.map((p) => ({ chave: `d:${p.id}`, titulo: tituloDelivery(p), detalhe: `${p.tipo === "retirada" ? "Retirada" : "Entrega"} · ${p.nome}`, em: p.pronto_em!, avisado: p.avisado, voltar: voltar(`d:${p.id}`, voltarDelivery(p)) })),
    ...prontosRodizio.map((p) => ({ chave: `r:${p.id}`, titulo: nomeRodizio(p), detalhe: "Rodízio", em: p.pronto_em!, avisado: false, voltar: voltar(`r:${p.id}`, voltarDoRodizio(p)) })),
  ].sort((a, b) => Date.parse(b.em) - Date.parse(a.em));
  const comOpcoes = opcoes ? fila.find((p) => p.id === opcoes) : undefined;

  // ── Colunas ────────────────────────────────────────────────────────────
  const vazio = (texto: string) => (leuAlgum ? texto : "Ainda não deu pra carregar os pedidos.");

  const cartoesRodizio = (lista: PedidoRodizio[], embaixo = false) => lista.map((p) => (
    <CartaoRodizio key={p.id} p={p} agora={agora} preso={presos.has(`r:${p.id}`)} embaixo={embaixo} onAvancar={() => avancar(p)} onOpcoes={() => setOpcoes(p.id)} />
  ));

  // Rodízio com a tela só dele: salgadas e doces sempre (são os dois fornos); a
  // coluna das massas só aparece quando tem massa pedida.
  const rodizioInteiro = () => {
    const grupos: [string, string, PedidoRodizio[]][] = [["Salgadas", TV.destaque, salgadas], ["Doces", TV.rosa, doces]];
    if (massas.length > 0) grupos.push(["Massas", TV.areia, massas]);
    const tres = grupos.length === 3;
    return (
      <Lado n={grupos.length}>
        {grupos.map(([t, cor, lista]) => (
          <Coluna key={t} titulo={t} cor={cor} quantos={lista.length} estreita={tres} vazio={vazio("Nenhum pedido")}>{cartoesRodizio(lista, tres)}</Coluna>
        ))}
      </Lado>
    );
  };

  // Agendados que ainda não foram pra cozinha: só pra saber o que vem. Uma linha
  // só, que corre pro lado, pra não empurrar os pedidos pra baixo.
  const faixaDepois = depois.length > 0 && (
    <div role="group" aria-label="Mais tarde" style={{ display: "flex", alignItems: "center", gap: 8, flex: "none", overflowX: "auto", minHeight: 40 }}>
      <span style={{ flex: "none", fontSize: 16, fontWeight: 700, color: TV.suave }}>
        <Icone nome="relogio" tamanho={16} className="mr-1.5" />Mais tarde {depois.length}
      </span>
      {depois.map((p) => {
        const itens = p.itens.reduce((s, i) => s + i.qtd, 0);
        return (
          <span key={p.id} style={{ flex: "none", background: TV.bloco, border: `1px solid ${TV.borda}`, borderRadius: 999, padding: "6px 12px", fontSize: 16, color: TV.suave, whiteSpace: "nowrap" }}>
            <b style={{ color: TV.texto }}>{p.agendado_para ? hhmm(p.agendado_para) : "—"}</b>
            {" "}· nº {p.numero ?? "—"} · {p.tipo === "retirada" ? "retirada" : "entrega"} · {itens} {itens === 1 ? "item" : "itens"}
          </span>
        );
      })}
    </div>
  );

  const colunaDelivery = (inteira: boolean) => (
    <Coluna titulo="Delivery" faixa={faixaDepois} vazio={vazio("Nenhum pedido do delivery na cozinha")} grade={inteira ? "repeat(auto-fill, minmax(min(310px, 100%), 1fr))" : undefined}>
      {cozinha.map((p) => <CartaoDelivery key={p.id} p={p} agora={agora} preso={presos.has(`d:${p.id}`)} onPronto={() => prontoDelivery(p)} />)}
    </Coluna>
  );

  const conteudo = () => {
    if (modo === "delivery") return <Lado n={1}>{colunaDelivery(true)}</Lado>;
    if (modo === "rodizio") return rodizioInteiro();
    const temD = cozinha.length > 0 || depois.length > 0;
    const temR = fila.length > 0;
    // Só um dos dois tem pedido: ele ocupa a tela toda.
    if (temD && !temR) return <Lado n={1}>{colunaDelivery(true)}</Lado>;
    if (temR && !temD) return rodizioInteiro();
    if (!temD && !temR) {
      return <div style={{ flex: 1, display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center", fontSize: 34, fontWeight: 700, color: TV.suave }}>{vazio("Nenhum pedido")}</div>;
    }
    return (
      <Lado n={2}>
        {colunaDelivery(false)}
        <Coluna titulo="Rodízio" vazio="">{cartoesRodizio(fila)}</Coluna>
      </Lado>
    );
  };

  const contador = (m: Modo) => (m === "delivery" ? cozinha.length : m === "rodizio" ? fila.length : cozinha.length + fila.length);
  const pilula: React.CSSProperties = { minHeight: 52, padding: "0 clamp(12px, 2vw, 20px)", borderRadius: 999, border: 0, fontSize: 18, fontWeight: 600, whiteSpace: "nowrap", background: TV.bloco2, color: TV.texto, cursor: "pointer" };
  const redondo: React.CSSProperties = { ...pilula, width: 52, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center" };
  const estado = semConexao ? { cor: TV.atraso, texto: "sem conexão" } : realtime ? { cor: TV.ok, texto: "ao vivo" } : { cor: TV.aviso, texto: "a cada 10 s" };

  // zIndex: acima do botão do Ajudante (30/40), que cairia em cima do "Desfazer";
  // abaixo da faixa de versão nova (70) e das perguntas do sistema (100).
  return (
    <div onClickCapture={segurarToqueDuplo} style={{ position: "fixed", inset: 0, zIndex: 45, background: TV.fundo, color: TV.texto, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 12, overflow: "hidden" }}>
      <header style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", flex: "none" }}>
        <div role="tablist" aria-label="O que mostrar" style={{ display: "flex", gap: 8 }}>
          {MODOS.map(([m, rot]) => (
            <button
              key={m} type="button" role="tab" aria-selected={modo === m} onClick={() => guardarModo(m)}
              style={{ ...pilula, ...(modo === m ? { background: TV.texto, color: TV.fundo, fontWeight: 700 } : {}) }}
            >
              {rot} {contador(m)}
            </button>
          ))}
        </div>
        <div style={{ marginLeft: "auto", display: "flex", flexWrap: "wrap", justifyContent: "flex-end", alignItems: "center", gap: 8 }}>
          {listaProntos.length > 0 && (
            <button type="button" onClick={() => setVerProntos(true)} aria-haspopup="dialog" style={{ ...pilula, padding: "0 16px" }}>
              <Icone nome="ok" tamanho={18} className="mr-1.5" />Prontos {listaProntos.length}
            </button>
          )}
          {!cheia && <button type="button" onClick={telaCheia} aria-label="Tela cheia" title="Tela cheia" style={redondo}><Icone nome="tela" tamanho={22} /></button>}
          {som
            ? <button type="button" onClick={alternarSom} aria-pressed aria-label="Som ligado" title="Som ligado" style={{ ...redondo, color: TV.ok }}><Icone nome="som" tamanho={22} /></button>
            : <button type="button" onClick={alternarSom} aria-pressed={false} style={{ ...pilula, padding: "0 16px" }}><Icone nome="mudo" tamanho={18} className="mr-1.5" />Ligar som</button>}
          <span style={{ display: "flex", alignItems: "center", gap: 8, marginLeft: 6, fontSize: 16, fontWeight: 600, whiteSpace: "nowrap", color: estado.cor }}>
            <span style={{ width: 12, height: 12, borderRadius: 999, background: estado.cor }} />{estado.texto}
          </span>
          {/* O servidor desenha a hora e o tablet acerta logo depois: na virada do minuto os dois diferem (normal), sem refazer a tela. */}
          <span suppressHydrationWarning className="font-numero" style={{ marginLeft: 8, fontSize: "clamp(24px, 3.4vw, 34px)", lineHeight: 1, fontWeight: 700 }}>{hhmm(new Date(agora).toISOString())}</span>
        </div>
      </header>

      {semConexao && (
        <Faixa texto={leuAlgum ? `Sem conexão. Lista de ${hhmm(new Date(ultimoOk).toISOString())}: pode faltar pedido novo.` : "Sem conexão. Ainda não deu pra carregar os pedidos."} detalhe="Confira a internet. A tela tenta de novo sozinha." />
      )}
      {erro && <Faixa texto={erro} onFechar={() => setErro(null)} />}

      {conteudo()}

      {barra && (
        <div role="status" style={{ display: "flex", alignItems: "center", gap: 14, minHeight: 60, flex: "none", padding: "7px 8px 7px 18px", borderRadius: 16, background: TV.texto, color: TV.fundo }}>
          <span style={{ color: TV.okNoClaro, display: "inline-flex" }}><Icone nome="ok" tamanho={26} /></span>
          <span style={{ flex: 1, minWidth: 0, fontSize: 18, fontWeight: 600, lineHeight: 1.2 }}>
            {barra.texto}{barra.detalhe && <span style={{ fontWeight: 500 }}>. {barra.detalhe}</span>}
          </span>
          <button
            type="button" data-chave={barra.chave} onClick={voltar(barra.chave, barra.fn)} disabled={presos.has(barra.chave)}
            style={{ minHeight: 46, padding: "0 22px", borderRadius: 12, border: 0, background: TV.fundo, color: TV.texto, fontSize: 17, fontWeight: 700, whiteSpace: "nowrap", cursor: "pointer", opacity: presos.has(barra.chave) ? 0.5 : 1 }}
          >
            Desfazer <span aria-hidden="true" style={{ display: "inline-block", minWidth: 34, textAlign: "right", fontVariantNumeric: "tabular-nums", color: TV.suave }}>{Math.max(1, Math.ceil((barra.ate - agora) / 1000))} s</span>
          </button>
        </div>
      )}

      {comOpcoes && (
        <OpcoesRodizio
          p={comOpcoes} agora={agora} onFechar={() => setOpcoes(null)}
          onCancelar={() => { setOpcoes(null); agir(`r:${comOpcoes.id}`, () => cancelarRodizio(comOpcoes.id)); }}
        />
      )}
      {verProntos && <ListaProntos prontos={listaProntos} agora={agora} presos={presos} onFechar={() => setVerProntos(false)} />}
    </div>
  );
}

// Colunas iguais lado a lado; no celular, uma embaixo da outra.
function Lado({ n, children }: { n: number; children: React.ReactNode }) {
  return <div className="flex flex-col gap-4 md:grid" style={{ flex: 1, minHeight: 0, gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gridTemplateRows: "minmax(0, 1fr)" }}>{children}</div>;
}

function Faixa({ texto, detalhe, onFechar }: { texto: string; detalhe?: string; onFechar?: () => void }) {
  return (
    <div role="alert" style={{ display: "flex", alignItems: "center", gap: 12, minHeight: 52, flex: "none", padding: "4px 8px 4px 18px", borderRadius: 16, background: TV.atraso, color: TV.fundo, fontSize: 18, fontWeight: 700, lineHeight: 1.2 }}>
      <Icone nome="alerta" tamanho={22} />
      <span style={{ flex: 1 }}>{texto}{detalhe && <span style={{ fontWeight: 500 }}> {detalhe}</span>}</span>
      {onFechar && (
        <button type="button" onClick={onFechar} aria-label="Fechar aviso" style={{ width: 44, height: 44, border: 0, borderRadius: 12, background: "transparent", color: "inherit", cursor: "pointer" }}>
          <Icone nome="fechar" tamanho={20} />
        </button>
      )}
    </div>
  );
}
