"use client";

// MONTAR O SALÃO: a planta com as mesas pra arrastar, juntar e virar, e a lista
// das reservas do turno. Salva sozinho a cada mudança (uma gravação por vez,
// com número de versão: se outra pessoa mexeu no meio, avisa em vez de apagar).
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Icone } from "@/components/icone";
import { dataBR } from "@/lib/format";
import {
  acertarQuadradas, calcular, grudar, limitar, limparPontas, mesasDoGrupo, montagemNormal, mover, nomesCurtos, passarReserva, porGrupo,
  rotuloMesa, situacaoDoGrupo, textoMesas, virar, type Montagem, type Planta,
} from "@/lib/montar-salao";
import { TURNOS_RESERVA } from "@/lib/reservas-turnos";
import { CORES_GRUPO, CORES_PAPEL, DesenhoSalao, MapaSalao } from "@/components/salao-mapa-desenho";
import { salvarMontagem } from "./actions";

export type ReservaSalao = {
  id: string; nome: string; chegada: string | null; pessoas: number; criancas: number | null;
  lugar: string | null; observacao: string | null; status: string;
};
type Grupo = { id: string; nome: string; curto: string; pessoas: number; cor: string; avulso: boolean; detalhe: string };
type Salvo = "salvo" | "salvando" | "erro" | "conflito";
type Arrasto = {
  id: number; x: number; y: number; mexeu: boolean; antes: Montagem; base: Montagem; agora: Montagem;
  mesas: number[]; mesa: number | null; kids: boolean;
};

const SEMANA = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const meioDia = (iso: string) => new Date(`${iso}T12:00:00Z`);
const addDias = (iso: string, n: number) => new Date(meioDia(iso).getTime() + n * 864e5).toISOString().slice(0, 10);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function MontarSalao({ planta, inicial, versaoInicial, reservas, dia, hoje, turno, contagem }: {
  planta: Planta; inicial: Montagem; versaoInicial: number; reservas: ReservaSalao[];
  dia: string; hoje: string; turno: string; contagem: Record<string, number>;
}) {
  const router = useRouter();
  const [mt, setMt] = useState(inicial);
  const [volta, setVolta] = useState<Montagem[]>([]);
  const [sel, setSel] = useState<number | null>(null);
  const [grupoSel, setGrupoSel] = useState<string | null>(null);
  const [vista, setVista] = useState(planta.vistas[0].chave);
  const [arrastando, setArrastando] = useState(false);
  const [levando, setLevando] = useState<{ id: string; x: number; y: number } | null>(null);
  const [recado, setRecado] = useState("");
  const [salvo, setSalvo] = useState<Salvo>("salvo");

  const grupos = useMemo<Grupo[]>(() => {
    const todos = [
      ...reservas.map((r) => ({
        id: r.id, nome: r.nome, pessoas: r.pessoas, avulso: false,
        detalhe: [
          r.chegada, r.lugar && r.lugar !== "Tanto faz" ? `pediu ${r.lugar.toLowerCase()}` : null,
          r.criancas ? `${r.criancas} ${r.criancas === 1 ? "cadeirão" : "cadeirões"}` : null, r.status !== "confirmada" ? "ainda não confirmada" : null, r.observacao,
        ].filter(Boolean).join(" · "),
      })),
      ...mt.avulsos.map((a) => ({ ...a, avulso: true, detalhe: "sem reserva no sistema" })),
    ];
    const curto = nomesCurtos(todos);
    return todos.map((g, i) => ({ ...g, curto: curto[g.id], cor: CORES_GRUPO[i % CORES_GRUPO.length] }));
  }, [reservas, mt.avulsos]);
  const ids = useMemo(() => grupos.map((g) => g.id), [grupos]);
  const conta = useMemo(() => calcular(planta, mt, ids), [planta, mt, ids]);

  /* ------------------------------------------------------------- salvar */
  const atual = useRef(inicial);
  const gravado = useRef(inicial);
  const versao = useRef(versaoInicial);
  const enviando = useRef<Promise<void> | null>(null);
  const parado = useRef(false); // conflito: não grava mais nada desta tela
  const relogio = useRef<ReturnType<typeof setTimeout> | null>(null);

  const gravar = useCallback((): Promise<void> => {
    if (relogio.current) { clearTimeout(relogio.current); relogio.current = null; }
    if (enviando.current) return enviando.current;
    if (parado.current || atual.current === gravado.current) return Promise.resolve();
    const vai = async () => {
      while (atual.current !== gravado.current && !parado.current) {
        const foto = atual.current;
        setSalvo("salvando");
        try {
          const r = await salvarMontagem({ data: dia, turno, versao: versao.current, dados: foto });
          if (!r.ok) {
            if (r.conflito) parado.current = true;
            setSalvo(r.conflito ? "conflito" : "erro");
            return;
          }
          versao.current = r.versao;
          gravado.current = foto;
          setSalvo("salvo");
        } catch {
          setSalvo("erro");
          return;
        }
      }
    };
    enviando.current = vai().finally(() => { enviando.current = null; });
    return enviando.current;
  }, [dia, turno]);

  const mudar = useCallback((nova: Montagem, antes?: Montagem) => {
    const velha = antes ?? atual.current;
    if (nova === velha) { atual.current = nova; setMt(nova); return; }
    atual.current = nova;
    setMt(nova);
    setVolta((v) => [...v.slice(-79), velha]);
    if (parado.current) return;
    setSalvo("salvando");
    if (relogio.current) clearTimeout(relogio.current);
    relogio.current = setTimeout(() => void gravar(), 700);
  }, [gravar]);

  useEffect(() => {
    const aviso = (e: BeforeUnloadEvent) => { if (atual.current !== gravado.current && !parado.current) { void gravar(); e.preventDefault(); } };
    window.addEventListener("beforeunload", aviso);
    // Trocou de tela pelo menu: grava o que faltou.
    return () => { window.removeEventListener("beforeunload", aviso); void gravar(); };
  }, [gravar]);

  const irPara = async (d: string, t = turno) => {
    await gravar();
    router.push(`/reservas/salao?dia=${d}&turno=${encodeURIComponent(t)}`);
  };

  /* ------------------------------------------------------------- mexer */
  const svg = useRef<SVGSVGElement>(null);
  const arrasto = useRef<Arrasto | null>(null);
  const toque = useRef({ mesa: 0, em: 0 });
  const relogioRecado = useRef<ReturnType<typeof setTimeout> | null>(null);
  const avisa = (t: string) => {
    setRecado(t);
    if (relogioRecado.current) clearTimeout(relogioRecado.current);
    relogioRecado.current = setTimeout(() => setRecado(""), 4000);
  };
  const bloco = (m: number) => conta.blocos[conta.blocoDe[m]];
  const noMapa = (e: { clientX: number; clientY: number }) => {
    const c = svg.current?.getScreenCTM();
    if (!c) return { x: 0, y: 0 };
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(c.inverse());
    return { x: p.x, y: p.y };
  };
  const desfazer = useCallback(() => {
    const v = volta.at(-1);
    if (!v) return;
    mudar(v);
    setVolta(volta.slice(0, -1));
    setSel(null);
  }, [volta, mudar]);
  const viraMesas = (ms: number[]) => {
    if (ms.some((m) => mt.t[m].f)) return avisa(ms.length > 1 ? "Tem mesa presa nesta fileira. Toque nela e em Soltar." : "Esta mesa está presa. Toque em Soltar antes de virar.");
    mudar(limparPontas(planta, virar(planta, mt, ms)));
  };
  const poe = (id: string, m: number) => { mudar(porGrupo(mt, conta, id, m)); setGrupoSel(null); };
  const trocaPonta = (k: string) => mudar({ ...mt, pontas: mt.pontas.includes(k) ? mt.pontas.filter((x) => x !== k) : [...mt.pontas, k] });

  useEffect(() => {
    const t = (e: globalThis.KeyboardEvent) => {
      const alvo = e.target as HTMLElement | null;
      if (alvo?.closest("input, textarea, select, [contenteditable]")) return;
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === "z") { e.preventDefault(); desfazer(); }
      if (e.key === "Escape") { setSel(null); setGrupoSel(null); }
    };
    window.addEventListener("keydown", t);
    return () => window.removeEventListener("keydown", t);
  }, [desfazer]);

  const aoTeclar = (e: KeyboardEvent<SVGGElement>, m: number) => {
    const passo: Record<string, [number, number]> = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] };
    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (grupoSel) poe(grupoSel, m); else setSel(sel === m ? null : m); }
    else if (e.key.toLowerCase() === "r" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); viraMesas([m]); }
    else if (passo[e.key]) {
      e.preventDefault();
      if (mt.t[m].f) return avisa(`A mesa ${m} está presa. Aperte Enter nela e depois em Soltar.`);
      const base = passarReserva(mt, conta, m), [dx, dy] = limitar(planta, base, [m], ...passo[e.key]);
      mudar(limparPontas(planta, acertarQuadradas(planta, grudar(planta, mover(base, [m], dx, dy), [m]), [m])), mt);
      setSel(m);
    }
  };

  const aoApertar = (e: PointerEvent<SVGSVGElement>) => {
    if (e.button || arrasto.current) return;
    const alvo = e.target as Element;
    const ponta = alvo.closest("[data-ponta]")?.getAttribute("data-ponta");
    if (ponta) { trocaPonta(ponta); return; }
    const g = alvo.closest("[data-mesa],[data-bloco],[data-kids]");
    if (!g) { setSel(null); return; }
    const mesa = g.hasAttribute("data-mesa") ? Number(g.getAttribute("data-mesa")) : null;
    const kids = g.hasAttribute("data-kids");
    const mesas = kids ? [] : mesa !== null ? [mesa] : [...bloco(Number(g.getAttribute("data-bloco"))).mesas];
    arrasto.current = { id: e.pointerId, ...noMapa(e), mexeu: false, antes: mt, base: mesa !== null ? passarReserva(mt, conta, mesa) : mt, agora: mt, mesas, mesa, kids };
    svg.current?.setPointerCapture(e.pointerId);
  };
  const aoMover = (e: PointerEvent<SVGSVGElement>) => {
    const a = arrasto.current;
    if (!a || e.pointerId !== a.id) return;
    const p = noMapa(e), dx = p.x - a.x, dy = p.y - a.y;
    if (!a.mexeu) {
      if (Math.hypot(dx, dy) < 4) return;
      const presa = a.mesas.find((m) => a.antes.t[m].f);
      if (presa) {
        arrasto.current = null;
        setSel(presa);
        avisa(`A mesa ${presa} está presa. Toque em Soltar para poder arrastar.`);
        return;
      }
      a.mexeu = true;
      setArrastando(true);
    }
    if (a.kids) {
      const k = a.base.kids ?? [0, 0], q = planta.area;
      a.agora = { ...a.base, kids: [Math.max(q.x + 26, Math.min(q.x + q.w - 26, k[0] + dx)), Math.max(q.y + 11, Math.min(q.y + q.h - 11, k[1] + dy))] };
      setMt(a.agora);
      return;
    }
    const [X, Y] = limitar(planta, a.base, a.mesas, dx, dy);
    a.agora = grudar(planta, mover(a.base, a.mesas, X, Y), a.mesas);
    setMt(a.agora);
  };
  const aoSoltar = (e: PointerEvent<SVGSVGElement>) => {
    const a = arrasto.current;
    if (!a || e.pointerId !== a.id) return;
    arrasto.current = null;
    setArrastando(false);
    if (a.mexeu) {
      mudar(a.kids ? a.agora : limparPontas(planta, acertarQuadradas(planta, a.agora, a.mesas)), a.antes);
      setSel(a.mesa);
      return;
    }
    if (a.kids) return;
    const m = a.mesa ?? a.mesas[0];
    if (grupoSel) { poe(grupoSel, m); return; }
    if (a.mesa !== null && toque.current.mesa === m && e.timeStamp - toque.current.em < 380) {
      toque.current = { mesa: 0, em: 0 };
      setSel(m);
      viraMesas([m]);
      return;
    }
    toque.current = { mesa: m, em: e.timeStamp };
    setSel(m);
  };
  const aoCancelar = () => {
    const a = arrasto.current;
    arrasto.current = null;
    setArrastando(false);
    if (a) setMt(a.antes);
  };

  /* --------------------------------- levar a reserva da lista até a mesa */
  const puxando = useRef<{ id: string; x: number; y: number; foi: boolean } | null>(null);
  const aoPuxar = (e: PointerEvent<HTMLButtonElement>) => {
    const p = puxando.current;
    if (!p || (!p.foi && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 7)) return;
    p.foi = true;
    setLevando({ id: p.id, x: e.clientX, y: e.clientY });
  };
  const aoLargar = (e: PointerEvent<HTMLButtonElement>) => {
    if (!puxando.current?.foi) { puxando.current = null; return; }
    const id = puxando.current.id;
    setLevando(null);
    const alvo = document.elementsFromPoint(e.clientX, e.clientY).map((x) => x.closest("[data-mesa],[data-bloco]")).find(Boolean);
    const m = Number(alvo?.getAttribute("data-mesa") ?? alvo?.getAttribute("data-bloco"));
    if (m && bloco(m).grupo !== id) poe(id, m);
    // O clique que vem logo depois não pode marcar a reserva.
    setTimeout(() => { puxando.current = null; }, 0);
  };

  /* ------------------------------------------------- grupo sem reserva */
  const [nome, setNome] = useState("");
  const [pessoas, setPessoas] = useState("");
  const novoGrupo = () => {
    const n = Math.round(Number(pessoas));
    if (!nome.trim() || !(n >= 1 && n <= 500)) return avisa("Escreva o nome do grupo e quantas pessoas são.");
    const id = `a${Date.now().toString(36)}`;
    mudar({ ...mt, avulsos: [...mt.avulsos, { id, nome: nome.trim().slice(0, 40), pessoas: n }] });
    setNome(""); setPessoas(""); setGrupoSel(id); setSel(null);
  };
  const mudaAvulso = (id: string, n: number) => mudar({ ...mt, avulsos: mt.avulsos.map((a) => (a.id === id ? { ...a, pessoas: Math.max(1, Math.min(500, a.pessoas + n)) } : a)) });
  const semGrupo = (id: string) => Object.fromEntries(Object.entries(mt.grupos).filter(([k]) => k !== id));

  /* -------------------------------------------------- imprimir e imagem */
  const folha = useRef<SVGSVGElement>(null);
  const titulo = `${turno} · ${SEMANA[meioDia(dia).getUTCDay()]}, ${dataBR(dia)}`;
  const svgDaFolha = () => new XMLSerializer().serializeToString(folha.current!);
  const imprimir = () => {
    const linhas = grupos.map((g) => {
      const s = situacaoDoGrupo(g.pessoas, conta.lugaresDe[g.id] ?? 0), ms = textoMesas(mesasDoGrupo(conta, g.id));
      return `<tr><td><i style="background:${g.cor}"></i></td><td><b>${esc(g.nome)}</b><br>${ms ? esc(rotuloMesa(ms)) : "Sem mesa"}${s.ok ? "" : ` · ${s.texto}`}${g.detalhe ? `<br><small>${esc(g.detalhe)}</small>` : ""}</td><td class="n">${g.pessoas}</td></tr>`;
    }).join("");
    const w = window.open("", "_blank");
    if (!w) return avisa("O navegador bloqueou a folha. Libere pop-ups para este site e tente de novo.");
    w.document.open();
    w.document.write(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Salão ${esc(dataBR(dia))}</title><style>
@page{size:A4 landscape;margin:8mm}*{box-sizing:border-box}body{margin:0;font:11px/1.3 "Segoe UI",Arial,sans-serif;color:#1c120c;background:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1{font-size:18px;margin:0 0 6px}main{display:grid;grid-template-columns:minmax(0,1fr) 74mm;gap:6mm}svg{display:block;width:100%;height:178mm}
table{border-collapse:collapse;width:100%}td{padding:4px 4px;border-bottom:1px solid #f1e2d2;vertical-align:top}tr{break-inside:avoid}i{display:block;width:12px;height:12px;border-radius:3px;margin-top:2px}.n{text-align:right;font-weight:700;font-size:15px}small{color:#6e635b}
.b{position:fixed;right:14px;top:10px;padding:10px 16px;font:600 14px Arial;background:#e57a2c;color:#1c120c;border:0;border-radius:10px;cursor:pointer}@media print{.b{display:none}}
</style></head><body><button class="b" onclick="print()">Imprimir</button><h1>Montagem do salão · ${esc(titulo)}</h1><main>${svgDaFolha()}<table><tbody>${linhas}</tbody></table></main>
<script>addEventListener("load",()=>setTimeout(()=>print(),200))</script></body></html>`);
    w.document.close();
  };
  const baixarImagem = () => {
    const img = new Image(), { w, h } = planta.area;
    const falhou = () => avisa("Não consegui gerar a imagem. Use Imprimir.");
    img.onload = () => {
      const c = document.createElement("canvas");
      c.width = Math.round(w * 3); c.height = Math.round(h * 3);
      c.getContext("2d")?.drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => {
        if (!b) return falhou();
        const a = document.createElement("a");
        a.href = URL.createObjectURL(b);
        a.download = `Salao ${dataBR(dia).replaceAll("/", "-")} ${turno}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      });
    };
    img.onerror = falhou;
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgDaFolha())}`;
  };

  /* --------------------------------------------------------------- tela */
  const v = planta.vistas.find((x) => x.chave === vista) ?? planta.vistas[0];
  const total = grupos.reduce((s, g) => s + g.pessoas, 0);
  const livres = conta.blocos.filter((b) => !b.grupo).reduce((s, b) => s + b.lugares, 0);
  const pendentes = grupos.filter((g) => !situacaoDoGrupo(g.pessoas, conta.lugaresDe[g.id] ?? 0).ok).length;
  const gSel = grupos.find((g) => g.id === grupoSel) ?? null;
  const daLevando = levando ? grupos.find((g) => g.id === levando.id) : null;

  // Barrinha da mesa escolhida: embaixo do grupo dela (em cima, se não couber).
  const barra = (() => {
    if (sel === null || arrastando || grupoSel) return null;
    const b = bloco(sel), cx = b.mesas.map((m) => conta.caixas[m]), q = v.caixa;
    const x = (Math.min(...cx.map((a) => a.x)) + Math.max(...cx.map((a) => a.x + a.w))) / 2;
    const y0 = Math.min(...cx.map((a) => a.y)), y1 = Math.max(...cx.map((a) => a.y + a.h));
    const pct = (n: number) => Math.max(0, Math.min(100, n));
    const cima = y1 + 30 > q.y + q.h * 0.88;
    const presa = !!mt.t[sel].f;
    return { b, presa, folga: presa ? 78 : b.mesas.length > 1 ? 165 : 105, left: pct(((x - q.x) / q.w) * 100), top: pct((((cima ? y0 - 30 : y1 + 24) - q.y) / q.h) * 100), cima };
  })();

  return (
    <div className="pagina">
      <div className="flex flex-wrap items-center gap-2">
        <div className="mr-auto">
          <h1 className="titulo-pagina">Montar o salão</h1>
          <p className="text-sm text-texto-suave" role="status">
            {salvo === "salvando" ? "Salvando…" : salvo === "salvo" ? (versaoInicial || volta.length ? "Salvo. A recepção vê no celular." : "Arraste as mesas. Tudo fica salvo sozinho.") : "Não salvo"}
          </p>
        </div>
        <button type="button" className="btn-secundario min-h-11 px-4" disabled={!volta.length || salvo === "conflito"} onClick={desfazer}><Icone nome="desfazer" tamanho={16} className="mr-1.5" /> Desfazer</button>
        <button type="button" className="btn-secundario min-h-11 px-4" disabled={salvo === "conflito"} onClick={() => { mudar({ ...montagemNormal(planta), avulsos: mt.avulsos, kids: mt.kids }); setSel(null); setGrupoSel(null); avisa("Mesas no lugar de sempre. Se foi sem querer, toque em Desfazer."); }}>Salão normal</button>
        <button type="button" className="btn-secundario min-h-11 px-4" onClick={baixarImagem}><Icone nome="baixar" tamanho={16} className="mr-1.5" /> Imagem</button>
        <button type="button" className="btn-principal px-5" onClick={imprimir}><Icone nome="imprimir" tamanho={16} className="mr-1.5" /> Imprimir</button>
      </div>

      {(salvo === "erro" || salvo === "conflito") && (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 rounded-controle bg-urgente-fundo px-4 py-2 text-urgente-texto">
          <span className="mr-auto font-semibold">
            {salvo === "erro" ? "Não consegui salvar a última mudança. Confira a internet e tente de novo." : "Outra pessoa mexeu nesta montagem. Abra a versão dela para continuar; o que você mudou agora não foi salvo."}
          </span>
          {salvo === "erro"
            ? <button type="button" className="btn-mini" onClick={() => void gravar()}>Tentar de novo</button>
            : <button type="button" className="btn-mini" onClick={() => window.location.reload()}>Abrir a versão nova</button>}
        </div>
      )}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Link href={`/reservas?dia=${dia}`} className="btn-mini">← Reservas</Link>
        <button type="button" className="btn-icone" aria-label="Dia anterior" onClick={() => void irPara(addDias(dia, -1))}><Icone nome="voltar" tamanho={18} /></button>
        <input type="date" aria-label="Dia" value={dia} onChange={(e) => e.target.value && void irPara(e.target.value)} className="campo" />
        <button type="button" className="btn-icone" aria-label="Próximo dia" onClick={() => void irPara(addDias(dia, 1))}><Icone nome="seguir" tamanho={18} /></button>
        {dia !== hoje && <button type="button" className="btn-mini" onClick={() => void irPara(hoje)}>Hoje</button>}
        {TURNOS_RESERVA.map((t) => (
          <button key={t} type="button" aria-pressed={t === turno} onClick={() => t !== turno && void irPara(dia, t)} className={t === turno ? "btn-mini bg-destaque" : "btn-mini"}>
            {t} <span className="ml-1.5 font-numero font-bold">{contagem[t] ?? 0}</span>
          </button>
        ))}
        <span className="text-sm capitalize text-texto-suave">{SEMANA[meioDia(dia).getUTCDay()]}</span>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <section className="cartao p-3 lg:sticky lg:top-3" aria-label="Mapa das mesas">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            {planta.vistas.map((x) => (
              <button key={x.chave} type="button" aria-pressed={vista === x.chave} onClick={() => setVista(x.chave)} className={vista === x.chave ? "btn-mini bg-destaque" : "btn-mini"}>{x.rotulo}</button>
            ))}
            <p className="min-w-0 flex-1 basis-60 text-sm text-texto-suave" aria-live="polite">
              {recado ? <b className="text-texto">{recado}</b> : gSel ? <>Agora toque na mesa onde fica <b className="text-texto">{gSel.curto}</b>.</> : "Arraste a mesa até a outra para juntar. Toque nela para virar."}
            </p>
          </div>
          <MapaSalao
            vista={v}
            svgRef={svg}
            alturaLivre={280}
            svg={{
              role: "group", "aria-label": "Mapa das mesas. Setas movem a mesa, R vira.", style: { touchAction: "pan-y" },
              onPointerDown: aoApertar, onPointerMove: aoMover, onPointerUp: aoSoltar, onPointerCancel: aoCancelar,
            }}
            sobre={barra && sel !== null && (
              <div
                role="toolbar" aria-label={`Mesa ${sel}`}
                className="absolute z-10 flex w-max items-center gap-1.5 rounded-controle bg-painel-cartao p-1.5 shadow-lg ring-1 ring-borda-forte"
                style={{ left: `clamp(${barra.folga}px, ${barra.left}%, calc(100% - ${barra.folga}px))`, top: `${barra.top}%`, transform: `translate(-50%, ${barra.cima ? "-100%" : "0"})` }}
              >
                {barra.presa ? (
                  <button type="button" className="btn-principal min-h-11 px-4" onClick={() => mudar({ ...mt, t: { ...mt.t, [sel]: { ...mt.t[sel], f: undefined } } })}><Icone nome="cadeado" tamanho={15} className="mr-1.5" /> Soltar a {sel}</button>
                ) : (
                  <>
                    <button type="button" className="btn-principal min-h-11 px-4" onClick={() => viraMesas([sel])}><Icone nome="atualizar" tamanho={15} className="mr-1.5" /> Virar a {sel}</button>
                    {barra.b.mesas.length > 1 && <button type="button" className="btn-mini" onClick={() => viraMesas(barra.b.mesas)}>Virar fileira</button>}
                    <button type="button" className="btn-icone" aria-label={`Prender a mesa ${sel}`} title="Prender a mesa no lugar" onClick={() => mudar({ ...mt, t: { ...mt.t, [sel]: { ...mt.t[sel], f: true } } })}><Icone nome="cadeado" tamanho={16} /></button>
                  </>
                )}
              </div>
            )}
          >
            <DesenhoSalao planta={planta} mt={mt} conta={conta} grupos={grupos} sel={sel} vagas={!arrastando && !grupoSel} mexer={{ aoTeclar }} />
          </MapaSalao>
        </section>

        <div className="space-y-4">
          <div className="cartao grid grid-cols-3 gap-2 p-3">
            <div className="rounded-controle bg-destaque px-3 py-2"><div className="numero-grande text-2xl text-texto">{total}</div><div className="text-sm text-texto-suave">pessoas</div></div>
            <div className="rounded-controle bg-superficie-suave px-3 py-2"><div className="numero-grande text-2xl text-texto">{livres}</div><div className="text-sm text-texto-suave">lugares livres</div></div>
            <div className="rounded-controle bg-superficie-suave px-3 py-2"><div className={`numero-grande text-2xl ${pendentes ? "text-urgente-texto" : "text-ok-texto"}`}>{pendentes}</div><div className="text-sm text-texto-suave">sem lugar</div></div>
          </div>

          <section className="cartao p-3" aria-label="Reservas do turno">
            <p className="rotulo px-2 pb-1">Toque na reserva e depois na mesa</p>
            {grupos.length === 0 && <p className="p-3 text-sm text-texto-suave">Nenhuma reserva neste turno. Dá para pôr um grupo à mão aqui embaixo.</p>}
            {grupos.map((g) => {
              const s = situacaoDoGrupo(g.pessoas, conta.lugaresDe[g.id] ?? 0), ms = textoMesas(mesasDoGrupo(conta, g.id)), marcado = grupoSel === g.id;
              return (
                <div key={g.id} className={`rounded-controle ${marcado ? "bg-destaque" : ""}`}>
                  <button
                    type="button" aria-pressed={marcado}
                    onClick={() => { if (puxando.current?.foi) return; setGrupoSel(marcado ? null : g.id); setSel(null); setRecado(""); }}
                    onPointerDown={(e) => {
                      if (e.pointerType !== "mouse" || e.button) return;
                      puxando.current = { id: g.id, x: e.clientX, y: e.clientY, foi: false };
                      // Já no aperto: num puxão rápido o mouse sai do botão antes do primeiro movimento.
                      e.currentTarget.setPointerCapture(e.pointerId);
                    }}
                    onPointerMove={aoPuxar} onPointerUp={aoLargar} onPointerCancel={() => { puxando.current = null; setLevando(null); }}
                    className={`flex min-h-14 w-full items-start gap-3 rounded-controle px-2 py-2 text-left ${marcado ? "" : "hover:bg-superficie-suave"}`}
                  >
                    <span className="mt-1 h-4 w-4 shrink-0 rounded-[5px]" style={{ background: g.cor }} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-semibold text-texto">{g.nome}</span>
                      <span className="block text-sm text-texto-suave">
                        <span className={s.ok ? "text-ok-texto" : "font-semibold text-urgente-texto"}>{s.texto}</span>{ms ? ` · ${rotuloMesa(ms)}` : ""}
                      </span>
                      {g.detalhe && <span className="block text-sm text-texto-fraco">{g.detalhe}</span>}
                    </span>
                    <span className="font-numero text-lg font-bold text-texto">{g.pessoas}</span>
                  </button>
                  {marcado && (
                    <div className="flex flex-wrap gap-2 px-2 pb-2">
                      {g.avulso && <button type="button" className="btn-mini" aria-label="Uma pessoa a menos" onClick={() => mudaAvulso(g.id, -1)}>− 1</button>}
                      {g.avulso && <button type="button" className="btn-mini" aria-label="Uma pessoa a mais" onClick={() => mudaAvulso(g.id, 1)}>+ 1</button>}
                      {ms && <button type="button" className="btn-mini" onClick={() => mudar({ ...mt, grupos: semGrupo(g.id) })}>Tirar da mesa</button>}
                      {g.avulso && <button type="button" className="btn-mini" onClick={() => { mudar({ ...mt, grupos: semGrupo(g.id), avulsos: mt.avulsos.filter((a) => a.id !== g.id) }); setGrupoSel(null); avisa("Grupo tirado da lista. Para voltar, toque em Desfazer."); }}>Tirar da lista</button>}
                    </div>
                  )}
                </div>
              );
            })}
          </section>

          <form className="cartao grid grid-cols-[minmax(0,1fr)_88px] gap-2 p-4" onSubmit={(e) => { e.preventDefault(); novoGrupo(); }}>
            <p className="rotulo col-span-2">Grupo sem reserva</p>
            <label className="text-sm text-texto-suave">Nome<input value={nome} onChange={(e) => setNome(e.target.value)} maxLength={40} placeholder="ex.: 4 casais" className="campo mt-1 w-full" /></label>
            <label className="text-sm text-texto-suave">Pessoas<input value={pessoas} onChange={(e) => setPessoas(e.target.value.replace(/\D/g, ""))} inputMode="numeric" maxLength={3} className="campo mt-1 w-full" /></label>
            <button type="submit" className="btn-secundario col-span-2 min-h-11">Pôr na lista</button>
          </form>

          <section className="cartao p-4 text-sm text-texto-suave">
            <p className="rotulo">Como usar</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-5">
              <li><b className="text-texto">Juntar:</b> arraste a mesa até a outra. Elas grudam.</li>
              <li><b className="text-texto">Virar:</b> toque na mesa e em Virar, ou dê dois toques nela.</li>
              <li><b className="text-texto">Levar o grupo:</b> arraste a plaquinha com o nome.</li>
              <li><b className="text-texto">Cadeira na ponta:</b> toque na mesa e no + da ponta. Toque na cadeira para tirar.</li>
              <li><b className="text-texto">Cadeado:</b> mesa presa no canto. Toque nela e em Soltar para poder arrastar.</li>
              <li><b className="text-urgente-texto">Vermelho:</b> cadeira apertada, ou mesa batendo em parede, banco ou outra mesa.</li>
            </ul>
          </section>
        </div>
      </div>

      {/* A folha de papel: cores fixas, escondida na tela. Vira impressão e imagem. */}
      <div hidden aria-hidden="true">
        <svg ref={folha} xmlns="http://www.w3.org/2000/svg" viewBox={`${planta.area.x} ${planta.area.y} ${planta.area.w} ${planta.area.h}`} width={planta.area.w * 3} height={planta.area.h * 3}>
          <DesenhoSalao planta={planta} mt={mt} conta={conta} grupos={grupos} cores={CORES_PAPEL} />
        </svg>
      </div>

      {levando && daLevando && (
        <div className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-[130%] rounded-full px-3 py-1.5 font-bold text-white shadow-lg" style={{ left: levando.x, top: levando.y, background: daLevando.cor }}>
          {daLevando.curto} {daLevando.pessoas}
        </div>
      )}
    </div>
  );
}
