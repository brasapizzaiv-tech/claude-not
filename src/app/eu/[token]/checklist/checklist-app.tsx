"use client";
import { Icone } from "@/components/icone";
import { numeroBR } from "@/lib/format";
import { fraseDoQueFalta } from "@/lib/app-equipe-tela";

// Checklists no celular, na correria: letra grande, alvo de toque generoso,
// salva a cada marcação e guarda o que não subiu quando a internet cai.
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ROTULO_MOMENTO, itemRespondido, porSecao, type ListaDoDia, type Momento, type Resposta,
} from "@/lib/checklists-core";
import { FILA_SEM_DONO, chaveDaFila, filasDosOutros, lerTextoDaFila, porNaFila, respostasNaFila, textoDaFila, tirarDaFila, type Pendente } from "@/lib/checklist-fila";
import { abrirListaApp, concluirListaApp, enviarFotoApp, salvarRespostaApp } from "./actions";

type ListaApp = ListaDoDia;

const hora = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

// ---------- fila offline ----------
// Marcação, número e texto ficam guardados no aparelho quando a internet cai e
// sobem sozinhos quando volta. Foto não entra na fila (imagem enche a memória
// do navegador): sem sinal, a pessoa marca o item e tira a foto depois.
// Cada pessoa tem a sua: quem entra no mesmo celular não vê nem sobe a do outro.
export type Dono = { id: string; nome: string };
type Fila = { ler: () => Pendente[]; gravar: (f: Pendente[]) => void };
function filaDe({ id, nome }: Dono): Fila {
  const chave = chaveDaFila(id);
  const gravar = (f: Pendente[]) => { try { if (f.length) localStorage.setItem(chave, textoDaFila(nome, f)); else localStorage.removeItem(chave); } catch { /* cheio */ } };
  const ler = () => {
    try {
      const minha = lerTextoDaFila(localStorage.getItem(chave)).fila;
      // Guardado antes de a fila ter dono: fica com quem abrir primeiro, para não se perder.
      const semDono = lerTextoDaFila(localStorage.getItem(FILA_SEM_DONO)).fila;
      if (!semDono.length) return minha;
      const juntas = minha.reduce((f, p) => porNaFila(f, p), semDono);
      gravar(juntas);
      localStorage.removeItem(FILA_SEM_DONO);
      return juntas;
    } catch { return []; }
  };
  return { ler, gravar };
}
function esperandoDosOutros(id: string) {
  try { return filasDosOutros(Object.keys(localStorage).map((k) => [k, localStorage.getItem(k)]), id); } catch { return []; }
}

// Comprime a foto antes de subir (celular ruim, internet fraca): lado maior
// 1280 px, JPEG 70%. Se algo der errado, manda o arquivo original.
async function comprimir(file: File): Promise<File> {
  try {
    const bitmap = await createImageBitmap(file);
    const max = 1280;
    const escala = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const w = Math.round(bitmap.width * escala), h = Math.round(bitmap.height * escala);
    const canvas = document.createElement("canvas");
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, w, h);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.7));
    if (!blob) return file;
    return new File([blob], "foto.jpg", { type: "image/jpeg" });
  } catch {
    return file;
  }
}

export function ChecklistApp({
  token, dono, dia, listas, momentoAgora, abrir,
}: {
  token: string; dono: Dono; dia: string; listas: ListaApp[]; momentoAgora: Momento;
  /** Lista que já entra aberta (o "Continuar" da tela inicial). */
  abrir: string | null;
}) {
  const router = useRouter();
  const [aberta, setAberta] = useState<string | null>(abrir);
  const [msg, setMsg] = useState<string | null>(null);
  const [pendentes, setPendentes] = useState(0);
  const [online, setOnline] = useState(true);
  const [dosOutros, setDosOutros] = useState<{ nome: string; quantas: number }[]>([]);
  const { id: donoId, nome: donoNome } = dono;
  const guardada = useMemo(() => filaDe({ id: donoId, nome: donoNome }), [donoId, donoNome]);

  // Reenvia o que ficou na fila quando a internet volta (e ao abrir a tela).
  // Devolve quantas ainda esperam. Uma subida por vez: quem chega no meio espera a
  // que está rodando e depois confere o que entrou na fila durante ela.
  const subindoFila = useRef<Promise<number> | null>(null);
  const escoar = useCallback(async (): Promise<number> => {
    if (subindoFila.current) await subindoFila.current;
    const rodada = (async () => {
      const fila = guardada.ler();
      if (fila.length === 0) { setPendentes(0); return 0; }
      const sairam: Pendente[] = [];
      let tarde = 0;
      const abertas = new Map<string, string>();
      for (const p of fila) {
        try {
          let execucaoId = p.execucaoId;
          if (!execucaoId) {
            // Marcada numa lista aberta sem sinal: abre a lista daquele dia agora.
            if (!p.modeloId || !p.dia) continue;
            const chave = `${p.modeloId}|${p.dia}`;
            execucaoId = abertas.get(chave) ?? null;
            if (!execucaoId) {
              const a = await abrirListaApp(token, p.modeloId, p.dia);
              if (!a.ok) continue;
              execucaoId = a.execucao.id;
              abertas.set(chave, execucaoId);
            }
          }
          const r = await salvarRespostaApp(token, execucaoId, p.itemId, p.dados);
          if (r.ok) sairam.push(p);
          else if ("concluida" in r) { sairam.push(p); tarde++; }
        } catch {
          break; // sem conexão: o resto fica para a próxima
        }
      }
      const restantes = tirarDaFila(guardada.ler(), sairam);
      guardada.gravar(restantes);
      setPendentes(restantes.length);
      if (tarde > 0) setMsg(`${tarde === 1 ? "1 marcação não entrou" : `${tarde} marcações não entraram`}: a lista já tinha sido concluída.`);
      if (sairam.length > 0) router.refresh();
      return restantes.length;
    })();
    subindoFila.current = rodada;
    try { return await rodada; } finally { if (subindoFila.current === rodada) subindoFila.current = null; }
  }, [token, router, guardada]);

  useEffect(() => {
    // setTimeout(0): o lint proíbe mexer no estado direto dentro do effect, e
    // navigator/localStorage só existem depois que a página monta.
    const inicio = setTimeout(() => {
      setOnline(navigator.onLine);
      setPendentes(guardada.ler().length);
      setDosOutros(esperandoDosOutros(donoId));
    }, 0);
    const voltou = () => { setOnline(true); void escoar(); };
    const caiu = () => setOnline(false);
    window.addEventListener("online", voltou);
    window.addEventListener("offline", caiu);
    const t = setTimeout(escoar, 400);
    return () => { window.removeEventListener("online", voltou); window.removeEventListener("offline", caiu); clearTimeout(t); clearTimeout(inicio); };
  }, [escoar, guardada, donoId]);

  // Sinal fraco não avisa que voltou: com marca parada, tenta de novo sozinho.
  useEffect(() => {
    if (!online || pendentes === 0) return;
    const t = setInterval(() => void escoar(), 10_000);
    return () => clearInterval(t);
  }, [online, pendentes, escoar]);

  function enfileirar(p: Pendente) {
    const fila = porNaFila(guardada.ler(), p);
    guardada.gravar(fila);
    setPendentes(fila.length);
  }

  const porMomento = (m: Momento) => listas.filter((l) => l.modelo.momento === m);
  const aberto = listas.find((l) => l.modelo.id === aberta) ?? null;

  const avisoDosOutros = dosOutros.length > 0 && (
    <Aviso tipo="off">
      Este celular ainda guarda {dosOutros.map((o) => `${o.quantas} ${o.quantas === 1 ? "marcação" : "marcações"} de ${o.nome}`).join(" e ")}. Só sobe quando {dosOutros.length === 1 ? "essa pessoa entrar" : "cada pessoa entrar"} aqui e abrir os checklists. Antes disso, a lista pode mostrar coisa feita como se faltasse.
    </Aviso>
  );

  if (aberto) {
    return (
      <ExecutarLista
        avisoDosOutros={avisoDosOutros}
        token={token} dia={dia} lista={aberto}
        onVoltar={() => setAberta(null)}
        onFila={enfileirar}
        guardada={guardada}
        escoar={escoar}
        online={online}
        pendentes={pendentes}
        setMsg={setMsg}
        msg={msg}
      />
    );
  }

  return (
    <div>
      <h1 className="mt-2 text-xl font-bold text-texto"><Icone nome="checklist" tamanho={18} className="mr-2" /> Checklists</h1>
      <p className="mb-3 text-sm text-texto-suave">{dia === new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }) ? "Hoje" : dia.split("-").reverse().join("/")}</p>

      {!online && <Aviso tipo="off">Sem internet. O que você marcar fica guardado e sobe sozinho quando voltar.</Aviso>}
      {online && pendentes > 0 && <Aviso tipo="fila">{esperando(pendentes)}</Aviso>}
      {avisoDosOutros}
      {msg && <Aviso tipo="msg">{msg}</Aviso>}

      {listas.length === 0 && (
        <p className="mt-8 rounded-cartao bg-painel-cartao p-8 text-center text-texto-fraco">
          Nenhuma lista pra hoje no seu setor.
        </p>
      )}

      {(["abertura", "turno", "fechamento"] as Momento[]).map((m) => {
        const doMomento = porMomento(m);
        if (doMomento.length === 0) return null;
        return (
          <div key={m} className="mt-4">
            <p className={`mb-2 text-xs font-bold  ${m === momentoAgora ? "text-orange-600" : "text-texto-fraco"}`}>
              {ROTULO_MOMENTO[m]}{m === momentoAgora ? " · agora" : ""}
            </p>
            <div className="space-y-2">
              {doMomento.map((l) => (
                <button
                  key={l.modelo.id}
                  onClick={() => setAberta(l.modelo.id)}
                  className="flex w-full items-center justify-between gap-3 cartao p-4 text-left"
                >
                  <span className="min-w-0">
                    <span className="block text-base font-bold text-texto">{l.modelo.nome}</span>
                    <span className="block text-xs" style={{ color: l.cor ?? undefined }}>{l.setor}</span>
                    {l.situacao.feitos > 0 && !l.situacao.concluida && (
                      <span className="mt-0.5 block text-xs text-texto-suave">{fraseDoQueFalta(l.faltam, 2)}</span>
                    )}
                    {l.execucao && !l.situacao.concluida && (
                      <span className="mt-0.5 block text-xs text-aviso-texto">
                        {l.execucao.iniciado_nome ?? "alguém"} começou às {hora(l.execucao.iniciado_em)}
                      </span>
                    )}
                    {l.situacao.concluida && l.execucao?.concluido_em && (
                      <span className="mt-0.5 block text-xs text-ok-texto">
                        ✓ {l.execucao.concluido_nome ?? "concluída"} às {hora(l.execucao.concluido_em)}
                      </span>
                    )}
                  </span>
                  <span className="shrink-0 text-right">
                    <span className={`block text-lg font-bold ${l.situacao.concluida ? "text-ok-texto" : l.situacao.feitos > 0 ? "text-aviso-texto" : "text-texto-fraco"}`}>
                      {l.situacao.feitos}/{l.situacao.total}
                    </span>
                    <span className="text-xs text-texto-fraco">{l.situacao.concluida ? "concluída" : l.situacao.iniciada ? "em andamento" : "não iniciada"}</span>
                  </span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const esperando = (n: number) => `${n} ${n === 1 ? "marcação esperando" : "marcações esperando"} para subir.`;

function Aviso({ tipo, children }: { tipo: "off" | "fila" | "msg"; children: React.ReactNode }) {
  const cls = tipo === "off"
    ? "bg-aviso-fundo text-aviso-texto"
    : tipo === "fila"
      ? "bg-info-fundo text-info-texto"
      : "bg-superficie-suave text-texto-suave  ";
  return <p className={`mb-3 rounded-cartao px-3 py-2 text-sm font-medium ${cls}`}>{children}</p>;
}

// ---------- execução de uma lista ----------
function ExecutarLista({
  token, dia, lista, onVoltar, onFila, guardada, avisoDosOutros, escoar, online, pendentes, msg, setMsg,
}: {
  guardada: Fila; avisoDosOutros: React.ReactNode;
  token: string; dia: string; lista: ListaApp; onVoltar: () => void;
  onFila: (p: Pendente) => void; escoar: () => Promise<number>; online: boolean; pendentes: number;
  msg: string | null; setMsg: (s: string | null) => void;
}) {
  const router = useRouter();
  const [proc, start] = useTransition();
  const [execucaoId, setExecucaoId] = useState<string | null>(lista.execucao?.id ?? null);
  const [resp, setResp] = useState<Record<string, { feito?: boolean; valor?: number | null; texto?: string | null; foto_url?: string | null }>>(() => {
    const r: Record<string, { feito?: boolean; valor?: number | null; texto?: string | null; foto_url?: string | null }> = {};
    for (const x of lista.respostas) r[x.item_id] = { feito: x.feito, valor: x.valor, texto: x.texto, foto_url: x.foto_url };
    return r;
  });
  const [subindo, setSubindo] = useState<string | null>(null);
  const [concluida, setConcluida] = useState(lista.situacao.concluida);
  // Os itens que faltavam quando a pessoa tocou em "Ver só o que falta". A lista
  // fica parada: o item marcado agora não some debaixo do dedo.
  const [soFaltam, setSoFaltam] = useState<Set<string> | null>(null);
  const abrindo = useRef(false);
  const [tentativa, setTentativa] = useState(0);
  const [restaurado, setRestaurado] = useState(0); // refaz os campos de escrever com o valor guardado
  const execucaoDaLista = lista.execucao?.id ?? null;

  // O que ficou guardado no aparelho volta para a tela ao reabrir a lista.
  // (setTimeout: o localStorage só existe depois que a página monta.)
  useEffect(() => {
    const t = setTimeout(() => {
      const guardadas = respostasNaFila(guardada.ler(), { execucaoId: execucaoDaLista, modeloId: lista.modelo.id, dia });
      if (Object.keys(guardadas).length === 0) return;
      setResp((s) => {
        const n = { ...s };
        for (const id in guardadas) n[id] = { ...n[id], ...guardadas[id] };
        return n;
      });
      setRestaurado(1);
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- só ao entrar na lista
  }, []);

  // Abre a execução do dia ao entrar (ou reaproveita a de quem já começou). Sem
  // sinal, espera ele voltar; o que for marcado até lá fica na fila.
  useEffect(() => {
    if (execucaoId || abrindo.current || !online) return;
    abrindo.current = true;
    let denovo: ReturnType<typeof setTimeout> | undefined;
    (async () => {
      try {
        const r = await abrirListaApp(token, lista.modelo.id, dia);
        if (r.ok) {
          setExecucaoId(r.execucao.id);
          if (r.jaExistia && r.execucao.iniciado_nome) setMsg(`${r.execucao.iniciado_nome} já começou esta lista — vocês estão na mesma.`);
          void escoar();
        } else {
          setMsg(r.mensagem);
        }
      } catch {
        denovo = setTimeout(() => setTentativa((n) => n + 1), 5000);
      } finally {
        abrindo.current = false;
      }
    })();
    return () => clearTimeout(denovo);
  }, [execucaoId, token, lista.modelo.id, dia, setMsg, online, tentativa, escoar]);

  function gravar(itemId: string, dados: { feito?: boolean; valor?: number | null; texto?: string | null }) {
    setResp((s) => ({ ...s, [itemId]: { ...s[itemId], ...dados } }));
    const p: Pendente = { execucaoId, modeloId: lista.modelo.id, dia, itemId, dados };
    if (!online || !execucaoId) { onFila(p); return; }
    // Esta vai direto: a antiga do mesmo item sai da fila, senão subiria por cima.
    guardada.gravar(porNaFila(guardada.ler(), p).slice(0, -1));
    (async () => {
      try {
        const r = await salvarRespostaApp(token, execucaoId, itemId, dados);
        if (r.ok) return;
        if ("concluida" in r) { setConcluida(true); setMsg(r.mensagem); return; }
        onFila(p);
      } catch {
        onFila(p);
      }
    })();
  }

  async function mandarFoto(itemId: string, file: File) {
    if (!online || !execucaoId) { setMsg("Sem internet: a foto precisa de conexão. Marque o item e tire a foto quando voltar."); return; }
    setSubindo(itemId);
    setMsg(null);
    try {
      const menor = await comprimir(file);
      const form = new FormData();
      form.set("foto", menor);
      const r = await enviarFotoApp(token, execucaoId, itemId, form);
      if (!r.ok) setMsg(r.mensagem);
      else setResp((s) => ({ ...s, [itemId]: { ...s[itemId], foto_url: r.url } }));
    } catch {
      setMsg("Não consegui enviar a foto. Tente de novo.");
    } finally {
      setSubindo(null);
    }
  }

  const itensOk = lista.itens.filter((i) =>
    itemRespondido(i, { item_id: i.id, feito: !!resp[i.id]?.feito, valor: resp[i.id]?.valor ?? null, texto: resp[i.id]?.texto ?? null, foto_url: resp[i.id]?.foto_url ?? null } as Resposta),
  );
  const faltam = lista.itens.filter((i) => !itensOk.includes(i));
  const faltamObrig = faltam.filter((i) => i.obrigatorio);
  const mostrados = soFaltam ? lista.itens.filter((i) => soFaltam.has(i.id)) : lista.itens;

  function concluir() {
    if (!execucaoId) return;
    setMsg(null);
    start(async () => {
      let r;
      try {
        // Primeiro sobe o que ficou guardado: sem isso a lista concluiria faltando marca.
        if (await escoar() > 0) { setMsg("Ainda tem marcação esperando a internet. Espere subir e conclua de novo."); return; }
        r = await concluirListaApp(token, execucaoId);
      } catch {
        setMsg("Sem conexão. As marcações estão guardadas; conclua quando a internet voltar.");
        return;
      }
      if (!r.ok) { setMsg(r.mensagem); return; }
      setConcluida(true);
      setMsg("✓ Lista concluída!");
      router.refresh();
    });
  }

  return (
    <div>
      <button onClick={onVoltar} className="btn-mini mt-2">← Todas as listas</button>
      <h1 className="mt-1 text-xl font-bold text-texto">{lista.modelo.nome}</h1>
      <p className="mb-3 text-sm" style={{ color: lista.cor ?? undefined }}>
        {lista.setor} · {ROTULO_MOMENTO[lista.modelo.momento]}
      </p>

      {!online && <Aviso tipo="off">Sem internet. As marcações ficam guardadas e sobem sozinhas.</Aviso>}
      {concluida && online && pendentes > 0 && <Aviso tipo="fila">{esperando(pendentes)}</Aviso>}
      {avisoDosOutros}
      {msg && <Aviso tipo="msg">{msg}</Aviso>}
      {concluida && <Aviso tipo="msg">Lista concluída. As marcações ficam travadas.</Aviso>}

      {/* Sempre na tela e sempre da mesma altura: sair do campo de número grava, e se
          aqui em cima crescesse nessa hora, o toque no item seguinte caía fora dele. */}
      {!concluida && (
        <div className="cartao mb-3 flex items-center gap-3 p-3">
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-bold text-texto">{itensOk.length} de {lista.itens.length} feitos</p>
            <p className={`line-clamp-2 h-10 ${online && pendentes > 0 ? "text-info-texto" : "text-texto-suave"}`}>{online && pendentes > 0 ? esperando(pendentes) : fraseDoQueFalta(faltam)}</p>
          </div>
          {((itensOk.length > 0 && faltam.length > 0) || soFaltam) && (
            <button type="button" onClick={() => setSoFaltam(soFaltam ? null : new Set(faltam.map((i) => i.id)))} className="btn-mini shrink-0">
              {soFaltam ? "Ver tudo" : "Só o que falta"}
            </button>
          )}
        </div>
      )}

      <div className="space-y-2">
        {porSecao(mostrados).map((grupo, gi) => (
          <div key={gi} className="space-y-2">
            {grupo.secao && (
              <p className="mt-3 text-xs font-bold text-orange-600">{grupo.secao}</p>
            )}
            {grupo.itens.map((i) => {
          const n = lista.itens.indexOf(i);
          const r = resp[i.id] ?? {};
          const ok = itensOk.includes(i);
          const travado = concluida || proc;
          return (
            <div
              key={i.id}
              className={`rounded-cartao border p-3 ${ok ? "border-ok-texto/40 bg-ok-fundo" : "border-borda bg-painel-cartao  "}`}
            >
              <div className="flex items-start gap-3">
                <button
                  type="button"
                  disabled={travado || i.tipo !== "feito"}
                  onClick={() => gravar(i.id, { feito: !r.feito })}
                  className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-cartao border-2 text-2xl ${ok ? "border-ok-texto/40 bg-ok-texto text-painel-cartao" : "border-borda-forte text-transparent"}  ${i.tipo !== "feito" ? "opacity-60" : ""}`}
                  aria-label={i.tipo === "feito" ? "marcar feito" : "preencha abaixo"}
                >
                  ✓
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-base font-semibold leading-snug text-texto">
                    <span className="mr-1.5 text-sm text-texto-fraco">{n + 1}.</span>
                    {i.texto}
                    {i.obrigatorio && <span className="ml-1 text-urgente-texto">*</span>}
                  </p>
                  {i.instrucao && <p className="text-sm text-texto-suave">{i.instrucao}</p>}

                  {(i.tipo === "numero" || i.tipo === "contagem") && (
                    <input
                      key={restaurado}
                      inputMode="decimal"
                      disabled={travado}
                      defaultValue={r.valor != null ? String(r.valor).replace(".", ",") : ""}
                      onBlur={(e) => {
                        const v = e.target.value.trim(), valor = v === "" ? null : numeroBR(v);
                        if (valor !== (r.valor ?? null)) gravar(i.id, { valor });
                      }}
                      placeholder={i.tipo === "contagem" ? "quantidade" : "valor"}
                      className="mt-2 h-12 w-full rounded-cartao border border-borda-forte bg-painel-cartao px-3 text-lg text-texto focus:border-orange-500"
                    />
                  )}
                  {i.tipo === "texto" && (
                    <textarea aria-label="Escreva aqui" key={restaurado}
                      rows={2}
                      disabled={travado}
                      defaultValue={r.texto ?? ""}
                      onBlur={(e) => {
                        const texto = e.target.value.trim() || null;
                        if (texto !== (r.texto ?? null)) gravar(i.id, { texto });
                      }}
                      placeholder="Escreva aqui"
                      className="mt-2 w-full rounded-cartao border border-borda-forte bg-painel-cartao px-3 py-2 text-base text-texto focus:border-orange-500"
                    />
                  )}

                  {i.exige_foto && (
                    <div className="mt-2 flex items-center gap-2">
                      {r.foto_url && (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={r.foto_url} alt="foto do item" className="h-16 w-16 rounded-controle object-cover" />
                      )}
                      <label className={`inline-flex h-12 items-center rounded-cartao px-4 text-base font-semibold ${travado ? "bg-superficie-suave text-texto-fraco" : "bg-texto text-fundo"}`}>
                        {subindo === i.id ? "Enviando…" : r.foto_url ? "Trocar foto" : <span className="inline-flex items-center gap-1.5"><Icone nome="camera" tamanho={13} /> Tirar foto</span>}
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          disabled={travado || subindo === i.id}
                          onChange={(e) => { const f = e.target.files?.[0]; if (f) mandarFoto(i.id, f); e.target.value = ""; }}
                          className="hidden"
                        />
                      </label>
                      {!r.foto_url && <span className="text-xs text-texto-fraco">foto obrigatória</span>}
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
            })}
          </div>
        ))}
      </div>

      {!concluida && (
        <div className="sticky bottom-3 mt-4">
          <button
            onClick={concluir}
            disabled={proc || faltamObrig.length > 0 || !execucaoId}
            className="btn-principal w-full"
          >
            {proc ? "Concluindo…" : faltamObrig.length > 0 ? `Faltam ${faltamObrig.length} obrigatório(s)` : `Concluir (${itensOk.length}/${lista.itens.length})`}
          </button>
        </div>
      )}
    </div>
  );
}
