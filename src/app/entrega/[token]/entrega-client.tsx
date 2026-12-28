"use client";

import { TelaCheia } from "@/components/janela";
import { Icone, type NomeIcone } from "@/components/icone";
import { dinheiroOuZero } from "@/lib/dinheiro";

// App do entregador (celular, por link pessoal). Abas: Entregas · Ganhos ·
// Histórico · GPS. Copiado do que funciona no Suit Express: pendente/entregue,
// leitor de QR do cupom pra "pegar" o pedido, "saí com essas", "entreguei"
// com o que recebeu, meus ganhos por forma, histórico por dia, localização.
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { LeitorQr } from "@/components/leitor-qr";
import { historicoEntregas, marcarEntregue, meusGanhos, minhasEntregas, pegarEntrega, sairComEntregas, type Boy, type CodigoNaPorta, type EntregaBoy } from "./entrega-actions";
import { SairDoAparelho } from "@/components/sair-do-aparelho";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }) : "");
const hojeSP = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
// 4 s (eram 15): a 40 km/h, 15 s são 170 m, e o mapa do painel pulava de esquina
// em esquina. O GPS já fica ligado o tempo todo; só o envio é mais seguido.
const GPS_INTERVALO_MS = 4000;

// Dentro do app nativo (Capacitor) existe window.Capacitor; aí o GPS vai pelo
// plugin de segundo plano (serviço nativo, funciona com a tela apagada).
//
// ATENÇÃO (03/10/2026): esta página é carregada de longe (o app abre o site),
// e o que o app injeta nela é só a PONTE nativa — `nativeCallback` /
// `nativePromise` — não o `registerPlugin` do @capacitor/core. A versão
// anterior procurava `registerPlugin`, nunca achava, e caía no modo
// "Navegador" em silêncio: no iPhone e no Android, o GPS nativo nunca tinha
// sido usado de verdade. Por isso o plugin é chamado direto pela ponte.
type CapGlobal = {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  nativeCallback?: (plugin: string, metodo: string, opts: unknown, cb: (dados: unknown, erro?: unknown) => void) => string;
  nativePromise?: (plugin: string, metodo: string, opts?: unknown) => Promise<unknown>;
};
type BgLoc = { latitude: number; longitude: number; accuracy?: number };
type BgErr = { code?: string; message?: string };
type BgGeo = {
  addWatcher: (opts: { backgroundMessage?: string; backgroundTitle?: string; requestPermissions?: boolean; stale?: boolean; distanceFilter?: number }, cb: (loc: BgLoc | undefined, err?: BgErr) => void) => Promise<string>;
  removeWatcher: (o: { id: string }) => Promise<void>;
  openSettings: () => Promise<void>;
};
function capacitorNativo(): CapGlobal | null {
  const c = (typeof window !== "undefined" ? (window as unknown as { Capacitor?: CapGlobal }).Capacitor : undefined) ?? null;
  return c && typeof c.nativeCallback === "function" && typeof c.nativePromise === "function" && c.isNativePlatform?.() ? c : null;
}
// O plugin @capacitor-community/background-geolocation, falado pela ponte:
// `addWatcher` é um método de "callback" (o id do watcher é o id do callback),
// `removeWatcher` e `openSettings` são promessas.
function pluginGps(cap: CapGlobal): BgGeo {
  const P = "BackgroundGeolocation";
  return {
    addWatcher: (opts, cb) => Promise.resolve(cap.nativeCallback!(P, "addWatcher", opts, (dados, erro) => cb(dados as BgLoc | undefined, erro as BgErr | undefined))),
    removeWatcher: (o) => cap.nativePromise!(P, "removeWatcher", o).then(() => undefined),
    openSettings: () => cap.nativePromise!(P, "openSettings").then(() => undefined),
  };
}

type Dados = NonNullable<Awaited<ReturnType<typeof minhasEntregas>>>;
type Aba = "entregas" | "ganhos" | "historico" | "gps";

export function EntregaClient({ token, boy, inicial, empresa }: { token: string; boy: Boy; inicial: Dados; empresa: string }) {
  const [aba, setAba] = useState<Aba>("entregas");
  const [dados, setDados] = useState<Dados>(inicial);
  const [proc, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [entregando, setEntregando] = useState<EntregaBoy | null>(null);
  const [scan, setScan] = useState(false);
  const [refManual, setRefManual] = useState("");

  const recarregar = useCallback(async () => {
    try { const d = await minhasEntregas(token); if (d) setDados(d); } catch { /* sem rede */ }
  }, [token]);
  useEffect(() => {
    const t = setInterval(recarregar, 10000);
    const acordar = () => { if (document.visibilityState === "visible") recarregar(); };
    document.addEventListener("visibilitychange", acordar);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", acordar); };
  }, [recarregar]);

  function rodar(fn: () => Promise<{ ok: boolean; mensagem?: string }>, okMsg?: string) {
    setMsg(null);
    start(async () => {
      let r: { ok: boolean; mensagem?: string };
      try { r = await fn(); }
      catch { setMsg("Sem resposta. Confira a internet e veja na lista se ficou marcado antes de tentar de novo."); return; }
      if (!r.ok) setMsg(r.mensagem ?? "Não deu certo. Confira a internet e tente de novo.");
      else if (okMsg) setMsg(okMsg);
      await recarregar();
      if (r.ok) setTimeout(() => setMsg(null), 3000);
    });
  }
  function pegar(ref: string) {
    if (!ref.trim()) return;
    rodar(() => pegarEntrega(token, ref), "✓ Pedido vinculado a você.");
    setRefManual(""); setScan(false);
  }
  function sair() {
    const ids = [...sel];
    rodar(() => sairComEntregas(token, ids), `Saiu com ${ids.length} entrega${ids.length > 1 ? "s" : ""}.`);
    setSel(new Set());
  }

  // ---------- GPS ----------
  const [gpsOn, setGpsOn] = useState(false);
  // Aviso de localização (política da Play, "Prominent Disclosure"): a janela de
  // permissão do sistema só pode abrir LOGO DEPOIS do aviso aceito, toda vez.
  // Por isso o GPS liga de dois jeitos:
  // - sem pedir permissão (pedir=false): religar sozinho ao abrir o app, ou o
  //   toque em "Ligar" de quem já deu a permissão antes. Se o sistema disser
  //   que não tem permissão, desliga e (no toque) mostra o aviso;
  // - pedindo permissão (pedir=true): SÓ pelo botão "Aceitar e ligar" do aviso.
  // Recusas da Play: 06/10/2026 (dava pra chegar na permissão sem o aviso) e
  // 11/10/2026 (o aviso era lembrado por aparelho e o app religava sozinho
  // pedindo a permissão de novo, sem aviso na frente).
  const [avisoGps, setAvisoGps] = useState(false);
  const [pedir, setPedir] = useState(false);
  const peloToque = useRef(false);
  const [gps, setGps] = useState<{ lat: number; lng: number; precisao: number | null; em: number } | null>(null);
  const [gpsErro, setGpsErro] = useState<string | null>(null);
  const ultimoEnvio = useRef(0);
  const wake = useRef<{ release: () => Promise<void> } | null>(null);
  // "entrega_gps_ok" = já recebeu posição neste aparelho, ou seja, a permissão
  // foi dada. Sem isso, o toque em "Ligar" mostra o aviso antes de qualquer coisa.
  const permissaoOk = () => { try { return localStorage.getItem("entrega_gps_ok") === "1"; } catch { return false; } };
  const marcarPermissao = (v: boolean) => { try { localStorage.setItem("entrega_gps_ok", v ? "1" : "0"); } catch { /* sem storage */ } };
  useEffect(() => {
    // Lembrado por aparelho; liga depois da hidratação (por isso o timeout).
    let ligado = false;
    try { ligado = localStorage.getItem("entrega_gps") === "1"; localStorage.removeItem("entrega_gps_aviso"); } catch { /* sem storage */ }
    const t = setTimeout(() => { if (ligado && permissaoOk()) { peloToque.current = false; setPedir(false); setGpsOn(true); } }, 0);
    return () => clearTimeout(t);
  }, []);
  // No Android, a ponte do Capacitor às vezes NÃO é injetada na página (ela vem
  // de um domínio de allowNavigation, não do app), mas o canal nativo
  // `androidBridge` existe. Então a própria página carrega a ponte
  // (public/app/capacitor-native-bridge.js) e avisa pra tudo recalcular.
  const [ponte, setPonte] = useState(0);
  // Dentro do app (mesmo antes da ponte carregar). Aí o GPS NUNCA vai pelo
  // navegador: o WebView pediria a permissão do Android por conta própria.
  const [dentroDoApp, setDentroDoApp] = useState(false);
  useEffect(() => {
    const w = window as unknown as { Capacitor?: unknown; androidBridge?: unknown; webkit?: { messageHandlers?: { bridge?: unknown } } };
    const app = !!(w.Capacitor || w.androidBridge || w.webkit?.messageHandlers?.bridge);
    const t = setTimeout(() => setDentroDoApp(app), 0);
    if (w.Capacitor || !app) return () => clearTimeout(t);
    if (document.querySelector('script[data-ponte-capacitor]')) return () => clearTimeout(t);
    const s = document.createElement("script");
    s.src = "/app/capacitor-native-bridge.js";
    s.dataset.ponteCapacitor = "1";
    s.onload = () => setPonte((n) => n + 1);
    document.head.appendChild(s);
    return () => clearTimeout(t);
  }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const nativo = useMemo(() => capacitorNativo() !== null, [ponte]);
  useEffect(() => {
    if (!gpsOn) { wake.current?.release().catch(() => {}); wake.current = null; return; }
    // Sem permissão: desliga. Se foi o toque da pessoa (e ainda não viu o aviso
    // agora), mostra o aviso; ela aceita e aí sim o sistema pergunta.
    const semPermissao = () => {
      marcarPermissao(false);
      setGpsOn(false);
      if (peloToque.current && !pedir) { setGpsErro(null); setAvisoGps(true); return; }
      try { localStorage.setItem("entrega_gps", "0"); } catch { /* sem storage */ }
      setGpsErro(pedir ? "Sem permissão de localização. Toque em \"Ligar rastreamento\" e escolha \"Permitir o tempo todo\" (ou libere nas configurações do app)." : "O rastreamento foi desligado: falta a permissão de localização. Toque em \"Ligar rastreamento\".");
    };
    const recebeu = (p: { lat: number; lng: number; precisao: number | null; em: number }) => {
      setGps(p); setGpsErro(null); marcarPermissao(true);
      if (p.em - ultimoEnvio.current >= GPS_INTERVALO_MS) {
        ultimoEnvio.current = p.em;
        // MSG-04: rota fixa (não quebra depois de publicar versão nova).
        fetch("/api/entrega/posicao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, lat: p.lat, lng: p.lng, precisao: p.precisao }), keepalive: true }).catch(() => {});
      }
    };
    // ---- app nativo: plugin de segundo plano ----
    const cap = capacitorNativo();
    if (cap) {
      let watcherId: string | null = null; let vivo = true;
      const bg = pluginGps(cap);
      bg.addWatcher(
        // O nome da EMPRESA na notificação, não o do app: quem fica horas com
        // isso na barra é o entregador, e ele trabalha pra um restaurante, não
        // pra um aplicativo.
        { backgroundTitle: empresa, backgroundMessage: "Rastreando sua posição pro restaurante.", requestPermissions: pedir, stale: false, distanceFilter: 5 },
        (loc, err) => {
          if (!vivo) return;
          if (err) { if (err.code === "NOT_AUTHORIZED") semPermissao(); else setGpsErro(err.message ?? "Sem sinal de GPS agora."); return; }
          if (!loc) return;
          recebeu({ lat: loc.latitude, lng: loc.longitude, precisao: loc.accuracy ?? null, em: Date.now() });
        },
      ).then((id) => { if (vivo) watcherId = id; else bg.removeWatcher({ id }).catch(() => {}); }).catch((e: unknown) => setGpsErro(e instanceof Error ? e.message : "Não consegui ligar o GPS nativo."));
      return () => { vivo = false; if (watcherId) bg.removeWatcher({ id: watcherId }).catch(() => {}); };
    }
    // Dentro do app, espera a ponte nativa (nunca cai no GPS do navegador).
    if (dentroDoApp) {
      const t = setTimeout(() => setGpsErro("O GPS do app não respondeu. Feche e abra o app de novo (ou atualize na Play Store)."), 8000);
      return () => clearTimeout(t);
    }
    // ---- navegador: só com a tela ligada ----
    const geo = navigator.geolocation;
    if (!geo) { const t = setTimeout(() => setGpsErro("Este celular não tem GPS disponível no navegador."), 0); return () => clearTimeout(t); }
    let id: number | null = null; let vivo = true;
    (async () => {
      // Sem pedir: só segue se o navegador já tiver liberado (senão abriria a pergunta dele).
      if (!pedir) {
        let estado = "prompt";
        try { estado = (await navigator.permissions?.query({ name: "geolocation" as PermissionName }))?.state ?? "prompt"; } catch { /* sem a API */ }
        if (!vivo) return;
        if (estado !== "granted") { semPermissao(); return; }
      }
      id = geo.watchPosition(
        (pos) => recebeu({ lat: pos.coords.latitude, lng: pos.coords.longitude, precisao: pos.coords.accuracy ?? null, em: Date.now() }),
        (e) => { if (e.code === 1) semPermissao(); else setGpsErro("Sem sinal de GPS agora."); },
        { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
      );
      // Tela ligada enquanto rastreia (o navegador não manda posição com a tela apagada).
      try { const n = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } }; wake.current = (await n.wakeLock?.request("screen")) ?? null; } catch { /* sem wake lock */ }
    })();
    return () => { vivo = false; if (id != null) geo.clearWatch(id); wake.current?.release().catch(() => {}); wake.current = null; };
  }, [gpsOn, token, empresa, ponte, pedir, dentroDoApp]);
  // O aviso diz o que é coletado, pra quê, com quem é compartilhado e que vale
  // "mesmo com o app fechado ou sem uso", com botão de aceite.
  function ligarGps(v: boolean) {
    setGpsOn(v);
    try { localStorage.setItem("entrega_gps", v ? "1" : "0"); } catch { /* sem storage */ }
  }
  function alternarGps() {
    if (gpsOn) return ligarGps(false);
    setGpsErro(null);
    peloToque.current = true;
    // Nunca deu a permissão neste aparelho: aviso primeiro, sempre.
    if (!permissaoOk()) { setAvisoGps(true); return; }
    setPedir(false);
    ligarGps(true);
  }
  function aceitarAvisoGps() {
    setAvisoGps(false);
    peloToque.current = true;
    setPedir(true);
    ligarGps(true);
  }

  // ---------- Ganhos / Histórico ----------
  const hoje = hojeSP();
  const [mes, setMes] = useState(hoje.slice(0, 7));
  const [ganhos, setGanhos] = useState<Awaited<ReturnType<typeof meusGanhos>>>(null);
  useEffect(() => {
    if (aba !== "ganhos") return;
    const [a, m] = mes.split("-").map(Number);
    meusGanhos(token, a, m).then(setGanhos).catch(() => setGanhos(null));
  }, [aba, mes, token]);
  const [dia, setDia] = useState(hoje);
  const [hist, setHist] = useState<EntregaBoy[] | null>(null);
  useEffect(() => {
    if (aba !== "historico") return;
    historicoEntregas(token, dia).then(setHist).catch(() => setHist(null));
  }, [aba, dia, token]);
  const addDias = (iso: string, n: number) => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10); };

  const aCaminho = dados.minhas.filter((p) => p.status === "saiu");
  const esperando = dados.minhas.filter((p) => p.status !== "saiu");
  const mapaUrl = (p: EntregaBoy) => p.lat != null && p.lng != null
    ? `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.endereco)}`;

  const Card = ({ p, acoes }: { p: EntregaBoy; acoes?: React.ReactNode }) => (
    <div className="rounded-cartao border border-borda-forte bg-painel-cartao p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-lg font-bold">#{p.numero ?? "—"} · {p.nome}</div>
          <div className="text-sm text-texto-suave">{p.endereco}</div>
          {p.referencia && <div className="flex items-start gap-1.5 text-sm text-aviso-texto"><Icone nome="local" tamanho={14} className="mt-0.5" /> {p.referencia}</div>}
          {p.observacao && <div className="flex items-start gap-1.5 text-sm text-texto-suave"><Icone nome="editar" tamanho={14} className="mt-0.5" /> {p.observacao}</div>}
          {p.codigo_ifood && <div className="mt-0.5 text-sm font-semibold text-aviso-texto">iFood: peça o código de entrega ao cliente</div>}
        </div>
        <div className="text-right">
          <div className="text-lg font-bold">{brl(p.pago ? p.total : p.cobrar)}</div>
          <div className={`text-xs font-semibold ${p.pago || p.cobrar <= 0 ? "text-ok-texto" : "text-aviso-texto"}`}>{p.pago ? "já pago" : p.cobrar <= 0 ? "nada a receber" : `receber · ${p.cobrar_como ?? p.forma_pagamento ?? "?"}`}</div>
          {!p.pago && p.cupom ? <div className="text-xs text-texto-suave">cupom {p.cupom}: não cobrar</div> : null}
          {!p.pago && p.cobrar > 0 && p.troco_para ? <div className="text-xs text-texto-suave">troco p/ {brl(p.troco_para)}</div> : null}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap gap-2 text-sm">
        <a href={mapaUrl(p)} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-controle bg-superficie-suave px-3 font-semibold text-info-texto"><Icone nome="mapa" tamanho={14} /> Mapa</a>
        {p.telefone && <a href={`https://wa.me/55${p.telefone.replace(/\D/g, "")}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 rounded-controle bg-superficie-suave px-3 font-semibold text-ok-texto"><Icone nome="zap" tamanho={14} /> WhatsApp</a>}
        {p.telefone && <a href={`tel:${p.telefone.replace(/\D/g, "")}`} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-controle bg-superficie-suave px-3 font-semibold text-texto"><Icone nome="telefone" tamanho={15} titulo="Ligar" /></a>}
        <span className="ml-auto self-center text-xs text-texto-fraco">{p.saiu_em ? `saiu ${hhmm(p.saiu_em)}` : p.previsao_em ? `prev. ${hhmm(p.previsao_em)}` : ""}</span>
      </div>
      {acoes}
    </div>
  );

  return (
    // O app do entregador é escuro SEMPRE: ele usa na rua, muitas vezes de
    // noite. Não segue a escolha de tema da pessoa.
    <div data-tema="escuro" className="min-h-screen bg-painel-fundo text-texto" style={{ paddingBottom: "calc(6rem + env(safe-area-inset-bottom, 0px))" }}>
      {/* Área segura do iPhone: o app nativo desenha embaixo da barra de status
          (hora, bateria) e do risco de início; cabeçalho e barra de abas
          empurram o conteúdo pra fora delas. No navegador e no Android dá 0. */}
      <header className="sticky top-0 z-10 flex items-center justify-between border-b border-borda bg-painel-fundo/95 px-4 pb-3 backdrop-blur" style={{ paddingTop: "calc(0.75rem + env(safe-area-inset-top, 0px))" }}>
        <div>
          <div className="text-xs text-texto-fraco">{empresa} · Entregas</div>
          <div className="font-bold">{boy.nome}</div>
        </div>
        <button onClick={() => setScan(true)} className="btn-principal text-sm"><span className="inline-flex items-center gap-1.5"><Icone nome="camera" tamanho={14} /> Ler cupom</span></button>
      </header>

      {msg && <div role="status" className="mx-4 mt-3 rounded-cartao bg-superficie-suave px-3 py-2 text-sm">{msg}</div>}

      {aba === "entregas" && (
        <main className="space-y-4 p-4">
          {aCaminho.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-info-texto"><span className="inline-flex items-center gap-1.5"><Icone nome="entrega" tamanho={15} /> A caminho ({aCaminho.length})</span></h2>
              <div className="space-y-2">
                {aCaminho.map((p) => (
                  <Card key={p.id} p={p} acoes={
                    <button onClick={() => setEntregando(p)} disabled={proc} className="btn-principal mt-2 w-full">✓ Entreguei</button>
                  } />
                ))}
              </div>
            </section>
          )}
          <section>
            <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-texto-suave"><span className="inline-flex items-center gap-1.5"><Icone nome="pacote" tamanho={15} /> Comigo, esperando sair ({esperando.length})</span></h2>
            {esperando.length === 0 && <p className="text-sm text-texto-fraco">Nada esperando. Leia o QR do cupom ou pegue uma pronta abaixo.</p>}
            <div className="space-y-2">
              {esperando.map((p) => (
                <label key={p.id} className="block">
                  <Card p={p} acoes={
                    <div className="mt-2 flex items-center gap-2 text-sm">
                      <input type="checkbox" checked={sel.has(p.id)} onChange={(e) => setSel((s) => { const n = new Set(s); if (e.target.checked) n.add(p.id); else n.delete(p.id); return n; })} className="h-5 w-5" />
                      <span>{p.status === "pronto" ? "Pronto na bancada" : "Ainda na cozinha"} — marcar pra sair</span>
                    </div>
                  } />
                </label>
              ))}
            </div>
            {esperando.length > 0 && (
              <button onClick={sair} disabled={proc || sel.size === 0} className="btn-principal mt-3 w-full text-base disabled:opacity-40">
                <Icone nome="entrega" tamanho={16} className="mr-1.5" /> Saí com {sel.size || ""} entrega{sel.size === 1 ? "" : "s"}
              </button>
            )}
          </section>
          {dados.disponiveis.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-ok-texto"><span className="inline-flex items-center gap-1.5"><Icone nome="certo" tamanho={15} /> Prontas sem entregador ({dados.disponiveis.length})</span></h2>
              <div className="space-y-2">
                {dados.disponiveis.map((p) => (
                  <Card key={p.id} p={p} acoes={
                    <button onClick={() => pegar(p.id)} disabled={proc} className="mt-2 w-full rounded-cartao border border-ok-texto/40 py-2.5 font-bold text-ok-texto disabled:opacity-50"><span className="inline-flex items-center justify-center gap-1.5"><Icone nome="pessoa" tamanho={15} /> Peguei essa</span></button>
                  } />
                ))}
              </div>
            </section>
          )}
          {dados.entreguesHoje.length > 0 && (
            <section>
              <h2 className="mb-2 text-sm font-bold uppercase tracking-wide text-texto-fraco"><span className="inline-flex items-center gap-1.5"><Icone nome="certo" tamanho={15} /> Entregues hoje ({dados.entreguesHoje.length})</span></h2>
              <div className="space-y-1 text-sm text-texto-suave">
                {dados.entreguesHoje.map((p) => (
                  <div key={p.id} className="flex justify-between rounded-controle bg-painel-cartao px-3 py-2">
                    <span>#{p.numero} {p.nome} · {hhmm(p.entregue_em)}</span>
                    <span>{p.recebido_forma === "Já pago" ? "já pago" : `${p.recebido_forma ?? ""} ${p.recebido_valor != null ? brl(p.recebido_valor) : ""}`}{p.taxa_motoboy != null ? ` · +${brl(p.taxa_motoboy)}` : ""}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </main>
      )}

      {aba === "ganhos" && (
        <main className="space-y-4 p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold">Meus ganhos</h2>
            <input type="month" value={mes} onChange={(e) => setMes(e.target.value)} className="rounded-controle border border-borda-forte bg-painel-cartao px-2 py-1.5 text-sm" />
          </div>
          {!ganhos ? <p className="text-sm text-texto-fraco">Carregando…</p> : (
            <>
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded-cartao bg-painel-cartao p-3"><div className="text-xs text-texto-fraco">Entregas</div><div className="text-2xl font-bold">{ganhos.entregas}</div></div>
                <div className="rounded-cartao bg-painel-cartao p-3"><div className="text-xs text-texto-fraco">Ganhos (teles + fixos{ganhos.acrescimos > 0 ? " + acréscimos" : ""})</div><div className="text-2xl font-bold text-ok-texto">{brl(ganhos.teles + ganhos.fixos + (ganhos.acrescimos ?? 0))}</div></div>
              </div>
              <div className="text-xs text-texto-fraco">Teles {brl(ganhos.teles)} · fixos já acertados {brl(ganhos.fixos)}{ganhos.acrescimos > 0 ? ` · acréscimos ${brl(ganhos.acrescimos)}` : ""}</div>
              <div>
                <div className="mb-1 text-xs font-bold uppercase tracking-wide text-texto-fraco">Recebido na porta</div>
                <div className="grid grid-cols-3 gap-2">
                  {(["Cartão", "Pix", "Dinheiro"] as const).map((f) => (
                    <div key={f} className="rounded-cartao bg-painel-cartao p-3"><div className="text-xs text-texto-fraco">{f}</div><div className="text-lg font-bold">{brl(ganhos.porForma[f] ?? 0)}</div></div>
                  ))}
                </div>
              </div>
              <div>
                <div className="mb-1 text-xs font-bold uppercase tracking-wide text-texto-fraco">Pagamentos efetuados</div>
                {ganhos.acertos.length === 0 && <p className="text-sm text-texto-fraco">Nenhum acerto neste mês.</p>}
                {ganhos.acertos.map((a) => (
                  <div key={a.data} className="flex justify-between rounded-controle bg-painel-cartao px-3 py-2 text-sm">
                    <span>{a.data.split("-").reverse().join("/")} · {a.teles_qtd} tele{a.teles_qtd === 1 ? "" : "s"}</span>
                    <span className="font-bold text-ok-texto">{brl(a.total)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </main>
      )}

      {aba === "historico" && (
        <main className="space-y-3 p-4">
          <div className="flex items-center justify-between">
            <button aria-label="Anterior" onClick={() => setDia(addDias(dia, -1))} className="min-h-11 min-w-11 rounded-controle bg-painel-cartao px-3">‹</button>
            <span className="font-bold">{new Date(dia + "T12:00:00-03:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", timeZone: "America/Sao_Paulo" })}</span>
            <button aria-label="Próximo" onClick={() => setDia(addDias(dia, 1))} disabled={dia >= hoje} className="min-h-11 min-w-11 rounded-controle bg-painel-cartao px-3 disabled:opacity-30">›</button>
          </div>
          {!hist ? <p className="text-sm text-texto-fraco">Carregando…</p> : hist.length === 0 ? <p className="py-10 text-center text-texto-fraco">Nenhuma entrega nesse dia.</p> : (
            <div className="space-y-2">
              {hist.map((p) => (
                <div key={p.id} className="rounded-cartao bg-painel-cartao px-3 py-2 text-sm">
                  <div className="flex justify-between font-semibold"><span>#{p.numero} {p.nome}</span><span>{p.status === "entregue" ? `✓ ${hhmm(p.entregue_em)}` : p.status}</span></div>
                  <div className="text-texto-suave">{p.endereco}</div>
                  <div className="text-texto-fraco">{p.recebido_forma ? `${p.recebido_forma}${p.recebido_valor ? ` ${brl(p.recebido_valor)}` : ""}` : ""}{p.taxa_motoboy != null ? ` · tele ${brl(p.taxa_motoboy)}` : ""}</div>
                </div>
              ))}
            </div>
          )}
        </main>
      )}

      {aba === "gps" && (
        <main className="space-y-4 p-4">
          <div className="rounded-cartao bg-painel-cartao p-4">
            <div className="mb-1 flex items-center gap-2 text-lg font-bold"><Icone nome="local" tamanho={18} /> Localização</div>
            <p className="mb-3 text-sm text-texto-suave">
              {nativo
                ? <>Com o rastreamento ligado o restaurante vê onde você está no mapa — <b>mesmo com a tela apagada</b> (fica uma notificação fixa enquanto estiver ativo). Na primeira vez, escolha <b>“Permitir o tempo todo”</b> (no iPhone, <b>“Permitir Sempre”</b>).</>
                : <>Com o rastreamento ligado o restaurante vê onde você está no mapa. Pelo navegador só funciona com este app <b>aberto na tela</b> (a tela fica acesa sozinha). Instale o app Motelli Entregador pra rastrear em segundo plano.</>}
            </p>
            <button onClick={alternarGps} className={`w-full rounded-cartao py-3 text-base font-bold ${gpsOn ? "bg-ok-texto text-painel-cartao" : "bg-superficie-suave text-texto"}`}>
              {gpsOn ? <span className="inline-flex items-center gap-1.5"><Icone nome="certo" tamanho={14} /> Rastreamento ATIVO — tocar pra desligar</span> : "Ligar rastreamento"}
            </button>
            {gpsErro && <p role="alert" className="mt-2 text-sm text-urgente-texto">{gpsErro}</p>}
          </div>
          {avisoGps && (
            <TelaCheia rotuladaPor="aviso-gps-titulo" onFechar={() => { setAvisoGps(false); ligarGps(false); }} className="z-50 flex items-end justify-center overflow-y-auto bg-black/60 p-4 sm:items-center" style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom, 0px))" }}>
              <div className="w-full max-w-md rounded-cartao bg-painel-cartao p-5">
                <div id="aviso-gps-titulo" className="mb-2 flex items-center gap-2 text-lg font-bold"><Icone nome="local" tamanho={18} /> Sua localização</div>
                <p className="text-sm text-texto">
                  O Motelli Entregador coleta <b>dados de localização</b> para mostrar ao restaurante <b>{empresa}</b> onde você está durante as entregas e calcular o tempo até o cliente, <b>mesmo quando o app está fechado ou não está em uso</b>.
                </p>
                <p className="mt-2 text-sm text-texto">
                  Isso só acontece enquanto o rastreamento estiver ligado. Uma notificação fixa avisa que ele está ativo, e você desliga quando quiser nesta tela.
                </p>
                <p className="mt-2 text-sm text-texto-suave">
                  A posição vai só para o restaurante que cadastrou você e é apagada após 90 dias. Na próxima tela, escolha <b>“Permitir o tempo todo”</b> (no iPhone, <b>“Permitir Sempre”</b>).
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button onClick={() => { setAvisoGps(false); ligarGps(false); }} className="rounded-cartao bg-superficie-suave py-3 font-semibold text-texto">Agora não</button>
                  <button onClick={aceitarAvisoGps} className="btn-principal">Aceitar e ligar</button>
                </div>
              </div>
            </TelaCheia>
          )}
          <div className="grid grid-cols-2 gap-2 text-sm">
            <div className="rounded-cartao bg-painel-cartao p-3"><div className="text-xs text-texto-fraco">Modo</div><div className="font-bold">{nativo ? "App (2º plano)" : "Navegador"} · {GPS_INTERVALO_MS / 1000} s</div></div>
            <div className="rounded-cartao bg-painel-cartao p-3"><div className="text-xs text-texto-fraco">Precisão</div><div className="font-bold">{gps?.precisao != null ? `${Math.round(gps.precisao)} m` : "—"}</div></div>
            <div className="rounded-cartao bg-painel-cartao p-3"><div className="text-xs text-texto-fraco">Latitude</div><div className="font-bold">{gps ? gps.lat.toFixed(5) : "—"}</div></div>
            <div className="rounded-cartao bg-painel-cartao p-3"><div className="text-xs text-texto-fraco">Longitude</div><div className="font-bold">{gps ? gps.lng.toFixed(5) : "—"}</div></div>
            <div className="col-span-2 rounded-cartao bg-painel-cartao p-3"><div className="text-xs text-texto-fraco">Última atualização</div><div className="font-bold">{gps ? new Date(gps.em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "—"}</div></div>
          </div>
          {/* Voltar pra tela do código (celular emprestado, código errado). */}
          <div className="pt-4 text-center"><SairDoAparelho aoSair={async () => { ligarGps(false); await new Promise((r) => setTimeout(r, 800)); }} /></div>
        </main>
      )}

      {/* barra de abas */}
      <nav className="fixed inset-x-0 bottom-0 grid grid-cols-4 border-t border-borda bg-painel-fundo text-xs" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
        {([["entregas", "entrega", "Entregas"], ["ganhos", "dinheiro", "Ganhos"], ["historico", "relogio", "Histórico"], ["gps", "local", "GPS"]] as [Aba, NomeIcone, string][]).map(([k, i, l]) => (
          <button key={k} onClick={() => setAba(k)} className={`flex min-h-11 flex-col items-center py-2.5 ${aba === k ? "font-semibold text-texto-marca" : "text-texto-fraco"}`}>
            <Icone nome={i} tamanho={21} />
            <span className="mt-0.5">{l}</span>
          </button>
        ))}
      </nav>

      {/* modal: entreguei */}
      {entregando && (
        <ModalEntregue
          p={entregando}
          proc={proc}
          onFechar={() => setEntregando(null)}
          onOk={(forma, valor) => { const p = entregando; setEntregando(null); rodar(() => marcarEntregue(token, p.id, { forma, valor }), "Entrega concluída!"); }}
          // iFood com entrega da casa: a janela fica aberta enquanto o iFood
          // confere o código; só fecha quando a entrega foi aceita.
          conferir={async (forma, valor, codigo) => {
            const p = entregando;
            let r: Awaited<ReturnType<typeof marcarEntregue>>;
            try { r = await marcarEntregue(token, p.id, { forma, valor }, codigo); }
            catch { return { ok: false, mensagem: "Sem resposta. Confira a internet e tente de novo." }; }
            if (!r.ok) return r;
            setEntregando(null);
            setMsg("Entrega concluída!");
            await recarregar();
            setTimeout(() => setMsg(null), 3000);
            return r;
          }}
        />
      )}
      {/* modal: ler QR */}
      {scan && <ModalScan onFechar={() => setScan(false)} onLido={pegar} refManual={refManual} setRefManual={setRefManual} />}
    </div>
  );
}

type RespostaEntrega = { ok: true } | { ok: false; mensagem: string; motivo?: "errado" | "ifood" };

function ModalEntregue({ p, proc, onFechar, onOk, conferir }: {
  p: EntregaBoy; proc: boolean; onFechar: () => void; onOk: (forma: string, valor: number) => void;
  conferir: (forma: string, valor: number, codigo: CodigoNaPorta) => Promise<RespostaEntrega>;
}) {
  const semCobrar = p.pago || p.cobrar <= 0; // pago antes, ou o cupom do app cobriu tudo
  const [forma, setForma] = useState(semCobrar ? "Já pago" : (p.forma_pagamento && ["Dinheiro", "Cartão", "Pix"].includes(p.forma_pagamento) ? p.forma_pagamento : "Dinheiro"));
  const [valor, setValor] = useState(String(p.cobrar.toFixed(2)).replace(".", ","));
  // iFood com entrega da casa: o cliente fala o código de entrega (aparece no
  // app do iFood dele) e o iFood confere antes de fechar. `semCodigo` é a
  // saída pra não ficar preso na porta: entrega e deixa marcado pra loja.
  const [codigo, setCodigo] = useState("");
  const [erro, setErro] = useState<{ mensagem: string; motivo?: "errado" | "ifood" } | null>(null);
  const [semCodigo, setSemCodigo] = useState(false);
  // "Entregar sem o código" só aparece depois de uma tentativa: um código que
  // não conferiu ou o iFood sem responder (nesta janela ou numa anterior).
  const [tentou, setTentou] = useState(p.codigo_ifood_tentou);
  const [conferindo, setConferindo] = useState(false);
  const numeros = codigo.replace(/\D/g, "");
  const recebido = () => dinheiroOuZero(valor);
  async function mandar(dados: CodigoNaPorta) {
    if (conferindo) return;
    setErro(null); setConferindo(true);
    const r = await conferir(forma, recebido(), dados);
    setConferindo(false);
    if (r.ok) return; // a janela já fechou
    setSemCodigo(false);
    if (dados.codigo && r.motivo) setTentou(true);
    setErro({ mensagem: r.mensagem, motivo: r.motivo });
  }
  const fechar = () => { if (!conferindo) onFechar(); };
  return (
    <TelaCheia rotulo={`Entreguei #${p.numero}`} onFechar={fechar} onClick={fechar} className="z-20 flex items-end bg-black/70" style={{ paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      <div className="max-h-full w-full overflow-y-auto rounded-t-cartao bg-painel-cartao p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-1 text-lg font-bold">Entreguei #{p.numero} · {p.nome}</div>
        <div className="mb-3 text-sm text-texto-suave">Total {brl(p.total)}{p.pago ? " · já estava pago" : p.cupom ? ` · cupom ${p.cupom} · ${p.cobrar > 0 ? `receber ${brl(p.cobrar)}` : "nada a receber"}` : ""}</div>
        <div className="mb-3 grid grid-cols-2 gap-2">
          {["Dinheiro", "Cartão", "Pix", "Já pago"].map((f) => (
            <button key={f} onClick={() => setForma(f)} className={`rounded-cartao border py-3 font-semibold ${forma === f ? "border-ok-texto/40 bg-ok-texto text-painel-cartao" : "border-borda-forte text-texto-suave"}`}>{f}</button>
          ))}
        </div>
        {/* SEC-19: "Já pago" num pedido que o sistema não tem como pago fecha com R$ 0 na mão dele;
            o caixa dos motoboys mostra "confira" no fechamento. Aqui só avisa antes. */}
        {forma === "Já pago" && !semCobrar && (
          <p role="alert" className="mb-3 rounded-controle bg-aviso-fundo px-3 py-2 text-sm font-semibold text-aviso-texto">
            O sistema não tem este pedido como pago. Só marque &quot;Já pago&quot; se o cliente pagou antes (Pix pelo app, fiado, convênio). O caixa vai conferir.
          </p>
        )}
        {forma !== "Já pago" && (
          <div className="mb-3">
            <label className="text-xs text-texto-fraco">Valor recebido (R$)</label>
            <input value={valor} onChange={(e) => setValor(e.target.value)} inputMode="decimal" className="w-full rounded-cartao border border-borda-forte bg-painel-fundo px-3 py-3 text-xl font-bold" />
          </div>
        )}
        {!p.codigo_ifood ? (
          <button onClick={() => onOk(forma, recebido())} disabled={proc} className="btn-principal w-full">✓ Confirmar entrega</button>
        ) : semCodigo ? (
          <div className="rounded-cartao border border-borda-forte p-3">
            <p className="font-bold">Entregar sem conferir o código?</p>
            <p className="mt-1 text-sm text-texto-suave">Use só se o cliente não tiver o código ou se o iFood não responder. O pedido fica marcado como &quot;entregue sem código&quot; pra loja ver.</p>
            <button onClick={() => mandar({ semCodigo: erro?.motivo === "ifood" ? "ifood" : "cliente" })} disabled={conferindo} className="mt-3 min-h-11 w-full rounded-cartao bg-aviso-fundo py-3 text-base font-bold text-aviso-texto disabled:opacity-50">{conferindo ? "Enviando…" : "Entregar sem código"}</button>
            <button onClick={() => setSemCodigo(false)} disabled={conferindo} className="btn-mini mt-2 w-full">← Voltar pro código</button>
          </div>
        ) : (
          <>
            <div className="mb-3">
              <label htmlFor="codigo-ifood" className="text-xs font-semibold text-texto-suave">Código de entrega do iFood</label>
              <input id="codigo-ifood" value={codigo} onChange={(e) => { setCodigo(e.target.value.replace(/\D/g, "").slice(0, 8)); setErro(null); }} inputMode="numeric" autoComplete="off" placeholder="0000" aria-describedby="codigo-ifood-ajuda" aria-invalid={erro?.motivo === "errado"} className="w-full rounded-cartao border border-borda-forte bg-painel-fundo px-3 py-3 text-center font-numero text-3xl font-bold tracking-[0.3em]" />
              <p id="codigo-ifood-ajuda" className="mt-1 text-xs text-texto-fraco">Peça ao cliente: o código aparece no app do iFood dele, no pedido.{tentou ? "" : " Se a tentativa não conferir, aparece \"Entregar sem o código\"."}</p>
            </div>
            {erro && (
              <p role="alert" className="mb-3 rounded-controle bg-aviso-fundo px-3 py-2 text-sm font-semibold text-aviso-texto">
                {erro.mensagem}{erro.motivo === "ifood" ? " Se continuar assim, toque em \"Entregar sem o código\"." : ""}
              </p>
            )}
            <button onClick={() => mandar({ codigo: numeros })} disabled={conferindo || numeros.length < 4} className="btn-principal w-full">{conferindo ? "Conferindo com o iFood…" : "✓ Conferir código e entregar"}</button>
            {tentou && <button onClick={() => setSemCodigo(true)} disabled={conferindo} className="btn-mini mt-2 w-full">Entregar sem o código</button>}
          </>
        )}
        <button onClick={fechar} disabled={conferindo} className="btn-mini mt-2 w-full">Cancelar</button>
      </div>
    </TelaCheia>
  );
}

// Leitor de QR do cupom: a câmera é o leitor único do sistema (components/leitor-qr).
// Sem câmera/permissão, digita o nº do pedido.
function ModalScan({ onFechar, onLido, refManual, setRefManual }: { onFechar: () => void; onLido: (ref: string) => void; refManual: string; setRefManual: (v: string) => void }) {
  const lidoRef = useRef(false);
  // Aviso da câmera antes da permissão do sistema (mesma regra da Play do GPS):
  // enquanto a câmera nunca abriu neste aparelho, o modal começa explicando e
  // só pede a câmera no toque em "Abrir câmera".
  const [liberado, setLiberado] = useState(() => { try { return localStorage.getItem("entrega_camera_ok") === "1"; } catch { return false; } });
  const digitar = (
    <div className="flex gap-2">
      <input aria-label="Nº do pedido (ex.: 412)" value={refManual} onChange={(e) => setRefManual(e.target.value)} inputMode="numeric" placeholder="Nº do pedido (ex.: 412)" className="min-h-11 flex-1 rounded-cartao border border-borda-forte bg-painel-cartao px-3 py-3 text-lg text-white" />
      <button onClick={() => onLido(refManual)} className="btn-principal">Pegar</button>
    </div>
  );
  if (liberado) {
    return (
      <LeitorQr
        titulo="Ler o QR do cupom"
        mensagem="Aponte pro QR do cupom…"
        fechar={onFechar}
        aoAbrirCamera={() => { try { localStorage.setItem("entrega_camera_ok", "1"); } catch { /* sem storage */ } }}
        aoFalharCamera={(nome) => { if (nome === "NotAllowedError") { try { localStorage.removeItem("entrega_camera_ok"); } catch { /* sem storage */ } } }}
        aoLer={(v) => {
          if (lidoRef.current) return;
          lidoRef.current = true;
          if (navigator.vibrate) navigator.vibrate(80);
          onLido(v);
        }}
        rodape={digitar}
      />
    );
  }
  return (
    <TelaCheia rotulo="Ler o QR do cupom" onFechar={onFechar} className="z-20 flex flex-col bg-black" style={{ paddingTop: "env(safe-area-inset-top, 0px)", paddingBottom: "env(safe-area-inset-bottom, 0px)" }}>
      <div className="flex items-center justify-between p-3 text-white"><span className="font-bold">Ler o QR do cupom</span><button onClick={onFechar} className="min-h-11 rounded-controle bg-superficie-suave px-3">Fechar</button></div>
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="max-w-sm rounded-cartao bg-painel-cartao p-5 text-texto">
          <div className="mb-2 flex items-center gap-2 text-lg font-bold"><Icone nome="camera" tamanho={18} /> Câmera</div>
          <p className="text-sm">O app usa a <b>câmera</b> só para ler o QR code do cupom do pedido. Nenhuma foto ou vídeo é guardado ou enviado.</p>
          <p className="mt-2 text-sm text-texto-suave">Na próxima tela, permita o acesso à câmera. Se preferir, digite o número do pedido aqui embaixo.</p>
          <button onClick={() => setLiberado(true)} className="btn-principal mt-4 w-full">Abrir câmera</button>
        </div>
      </div>
      <div className="p-3">{digitar}</div>
    </TelaCheia>
  );
}
