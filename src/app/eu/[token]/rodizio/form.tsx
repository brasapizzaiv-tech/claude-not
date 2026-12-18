"use client";

import { Icone } from "@/components/icone";
import { confirmar } from "@/components/dialogo";

// Aba Rodízio do app do garçom: mesa, sabor (busca), fração, quantidade,
// observação, enviar. Depois de enviar limpa o pedido mas MANTÉM a mesa — o
// mesmo garçom costuma lançar mais de um pedido da mesma mesa.
// Quando a casa tem massas cadastradas (Rodízio → Massas), aparece a escolha
// "Pizza | Massa": na massa é uma massa + um molho (ou Sem molho), sem fração.
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { MESAS_MAX, mesaExiste, FRACAO_ROTULO, STATUS_COR, ehMassa, nomeDoPedido, SEM_MOLHO, normalizar, rotuloMolho, rotuloStatus, tempoEspera, type FracaoRodizio, type PedidoRodizio } from "@/lib/rodizio";
import { cancelarPedidoRodizio, lancarMassaRodizio, lancarPedidoRodizio, pedidosDaMesa, type OpcaoMassa, type SaborRodizio } from "./rodizio-actions";

export function RodizioForm({ token, sabores, massas = [], molhos = [] }: { token: string; sabores: SaborRodizio[]; massas?: OpcaoMassa[]; molhos?: OpcaoMassa[] }) {
  const temMassas = massas.length > 0;
  const [modo, setModo] = useState<"pizza" | "massa">("pizza");
  const [massa, setMassa] = useState<OpcaoMassa | null>(null);
  const [molho, setMolho] = useState<OpcaoMassa | null>(null);
  const [mesa, setMesa] = useState("");
  const [busca, setBusca] = useState("");
  const [sabor, setSabor] = useState<SaborRodizio | null>(null);
  const [fracao, setFracao] = useState<FracaoRodizio>("inteira");
  const [qtd, setQtd] = useState(1);
  const [obs, setObs] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [carregada, setCarregada] = useState<{ mesa: number; itens: PedidoRodizio[] }>({ mesa: 0, itens: [] });
  const [proc, start] = useTransition();
  const buscaRef = useRef<HTMLInputElement>(null);
  const [agora, setAgora] = useState(() => Date.now());

  const mesaNum = Math.round(Number(mesa));
  const mesaOk = mesaExiste(mesaNum);

  // Pedidos abertos da mesa: carrega ao escolher a mesa e atualiza a cada 5 s
  // enquanto a tela está aberta (o app não tem sessão do Supabase, então é por
  // consulta ao servidor, não por Realtime).
  useEffect(() => {
    if (!mesaOk) return;
    let vivo = true;
    const carregar = async () => {
      try { const l = await pedidosDaMesa(mesaNum); if (vivo) { setCarregada({ mesa: mesaNum, itens: l }); setAgora(Date.now()); } } catch { /* sem rede: mantém a lista */ }
    };
    const t0 = setTimeout(carregar, 0);
    const t = setInterval(carregar, 5000);
    return () => { vivo = false; clearTimeout(t0); clearInterval(t); };
  }, [mesaNum, mesaOk]);

  const lista = mesaOk && carregada.mesa === mesaNum ? carregada.itens : [];

  const q = normalizar(busca);
  const filtrados = useMemo(() => {
    const base = q ? sabores.filter((s) => normalizar(s.nome).includes(q)) : sabores;
    return { salgadas: base.filter((s) => s.tipo === "salgada").slice(0, 12), doces: base.filter((s) => s.tipo === "doce").slice(0, 8) };
  }, [sabores, q]);

  const ehModoMassa = temMassas && modo === "massa";
  const massaPronta = !!massa && (molhos.length === 0 || !!molho);

  function enviarMassa() {
    setMsg(null);
    if (!mesaOk) { setMsg(`Essa mesa não existe. Mesa de 1 a ${MESAS_MAX}.`); return; }
    if (!massa) { setMsg("Escolha a massa."); return; }
    if (molhos.length > 0 && !molho) { setMsg("Escolha o molho, ou Sem molho."); return; }
    start(async () => {
      try {
        const r = await lancarMassaRodizio(token, { mesa: mesaNum, massaId: massa.id, molhoId: molho?.id ?? null, quantidade: qtd, observacao: obs });
        if (!r.ok) { setMsg(r.mensagem); return; }
      } catch { setMsg("Não consegui enviar. Confira a internet e tente de novo."); return; }
      setMsg(`✓ Mesa ${mesaNum}: ${massa.nome}${molho ? ` (${rotuloMolho(molho.nome)})` : ""} enviada pra cozinha.`);
      setMassa(null); setMolho(null); setQtd(1); setObs("");
      try { setCarregada({ mesa: mesaNum, itens: await pedidosDaMesa(mesaNum) }); } catch { /* ok */ }
    });
  }

  function enviar() {
    if (ehModoMassa) { enviarMassa(); return; }
    setMsg(null);
    if (!mesaOk) { setMsg(`Essa mesa não existe. Mesa de 1 a ${MESAS_MAX}.`); return; }
    if (!sabor) { setMsg("Escolha o sabor na lista."); return; }
    start(async () => {
      const r = await lancarPedidoRodizio(token, { mesa: mesaNum, saborId: sabor.id, fracao, quantidade: qtd, observacao: obs });
      if (!r.ok) { setMsg(r.mensagem); return; }
      setMsg(`✓ Mesa ${mesaNum}: ${sabor.nome} (${FRACAO_ROTULO[fracao]}) enviada pra cozinha.`);
      setSabor(null); setBusca(""); setFracao("inteira"); setQtd(1); setObs("");
      try { setCarregada({ mesa: mesaNum, itens: await pedidosDaMesa(mesaNum) }); } catch { /* ok */ }
      setTimeout(() => buscaRef.current?.focus(), 50);
    });
  }
  async function cancelar(id: string) {
    if (!await confirmar("Cancelar este pedido?", { perigo: true, okTexto: "Cancelar o pedido" })) return;
    start(async () => {
      const r = await cancelarPedidoRodizio(token, id);
      if (!r.ok) setMsg(r.mensagem);
      try { setCarregada({ mesa: mesaNum, itens: await pedidosDaMesa(mesaNum) }); } catch { /* ok */ }
    });
  }

  const cx = "w-full rounded-cartao border border-borda-forte bg-white px-3 py-3 text-base text-texto focus:border-orange-500 dark:border-borda-forte dark:bg-zinc-900 dark:text-zinc-50";
  const btnFr = (f: FracaoRodizio) =>
    `rounded-cartao py-3 text-base font-bold ${fracao === f ? "bg-orange-500 text-marca-sobre-primaria" : "bg-superficie-suave text-texto-suave  "}`;
  const btnOpcao = (ligado: boolean) =>
    `min-h-12 rounded-controle px-2 py-2 text-left text-sm font-semibold ${ligado ? "bg-orange-500 text-marca-sobre-primaria" : "bg-superficie-suave text-zinc-800 dark:text-zinc-100"}`;

  return (
    <div className="space-y-3">
      {/* mesa */}
      <div className="cartao p-3">
        <label className="mb-1 block text-xs font-semibold text-texto-fraco">Mesa</label>
        <input
          inputMode="numeric"
          pattern="[0-9]*"
          value={mesa}
          onChange={(e) => setMesa(e.target.value.replace(/\D/g, "").slice(0, 2))}
          placeholder={`1 a ${MESAS_MAX}`}
          className={`${cx} text-center text-3xl font-black tabular-nums`}
          autoFocus
        />
        {mesa && !mesaOk && <p className="mt-1 text-center text-xs text-urgente-texto">Essa mesa não existe. Mesa de 1 a {MESAS_MAX}</p>}
      </div>

      {/* pizza ou massa: só quando a casa tem massas cadastradas */}
      {temMassas && (
        <div role="tablist" aria-label="O que a mesa pediu" className="grid grid-cols-2 gap-2">
          {(["pizza", "massa"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={modo === m}
              onClick={() => { setModo(m); setMsg(null); }}
              className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-cartao text-base font-bold ${modo === m ? "bg-texto text-fundo" : "bg-painel-cartao text-texto-suave"}`}
            >
              <Icone nome={m === "pizza" ? "pizza" : "panela"} tamanho={16} /> {m === "pizza" ? "Pizza" : "Massa"}
            </button>
          ))}
        </div>
      )}

      {/* massa + molho */}
      {ehModoMassa && (
        <>
          <div className="cartao p-3">
            <p className="mb-2 text-xs font-semibold text-texto-fraco">Massa</p>
            <div className="grid grid-cols-2 gap-2">
              {massas.map((m) => (
                <button key={m.id} type="button" aria-pressed={massa?.id === m.id} onClick={() => setMassa(m)} className={btnOpcao(massa?.id === m.id)}>{m.nome}</button>
              ))}
            </div>
          </div>
          {molhos.length > 0 && (
            <div className="cartao p-3">
              <p className="mb-2 text-xs font-semibold text-texto-fraco">Molho</p>
              <div className="grid grid-cols-2 gap-2">
                {[...molhos, SEM_MOLHO].map((m) => (
                  <button key={m.id} type="button" aria-pressed={molho?.id === m.id} onClick={() => setMolho(m)} className={btnOpcao(molho?.id === m.id)}>{m.nome}</button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {/* sabor */}
      {!ehModoMassa && <div className="cartao p-3">
        <label className="mb-1 block text-xs font-semibold text-texto-fraco">Sabor</label>
        {sabor ? (
          <div className="flex items-center justify-between rounded-cartao bg-orange-500 px-3 py-3 text-marca-sobre-primaria">
            <span className="inline-flex items-center gap-1.5 font-bold"><Icone nome={sabor.tipo === "doce" ? "bolo" : "pizza"} tamanho={14} /> {sabor.nome}</span>
            <button type="button" onClick={() => { setSabor(null); setTimeout(() => buscaRef.current?.focus(), 30); }} className="btn-mini">Trocar</button>
          </div>
        ) : (
          <>
            <input aria-label="Digite o sabor"
              ref={buscaRef}
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Digite o sabor…"
              className={cx}
            />
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <p className="mb-1 text-mini font-semibold uppercase text-texto-fraco"><span className="inline-flex items-center gap-1"><Icone nome="pizza" tamanho={12} /> Salgadas</span></p>
                <div className="space-y-1">
                  {filtrados.salgadas.map((s) => (
                    <button key={s.id} type="button" onClick={() => setSabor(s)} className="block w-full rounded-controle bg-superficie-suave px-2 py-2 text-left text-sm font-medium text-zinc-800 active:bg-orange-100 dark:text-zinc-100">
                      {s.nome}
                    </button>
                  ))}
                  {filtrados.salgadas.length === 0 && <p className="text-xs text-texto-fraco">nenhuma</p>}
                </div>
              </div>
              <div>
                <p className="mb-1 text-mini font-semibold uppercase text-texto-fraco"><span className="inline-flex items-center gap-1"><Icone nome="bolo" tamanho={12} /> Doces</span></p>
                <div className="space-y-1">
                  {filtrados.doces.map((s) => (
                    <button key={s.id} type="button" onClick={() => setSabor(s)} className="block w-full rounded-controle bg-superficie-suave px-2 py-2 text-left text-sm font-medium text-zinc-800 active:bg-orange-100 dark:text-zinc-100">
                      {s.nome}
                    </button>
                  ))}
                  {filtrados.doces.length === 0 && <p className="text-xs text-texto-fraco">nenhuma</p>}
                </div>
              </div>
            </div>
          </>
        )}
      </div>}

      {/* fração (só pizza) + quantidade + obs */}
      <div className="cartao p-3">
        {!ehModoMassa && (
          <div className="mb-3 grid grid-cols-3 gap-2">
            <button type="button" onClick={() => setFracao("inteira")} className={btnFr("inteira")}>Inteira</button>
            <button type="button" onClick={() => setFracao("meia")} className={btnFr("meia")}>Meia</button>
            <button type="button" onClick={() => setFracao("quarto")} className={btnFr("quarto")}>1/4</button>
          </div>
        )}
        <div className="flex items-center justify-between">
          <span className="text-sm text-texto-suave">{ehModoMassa ? "Porções" : "Quantidade"}</span>
          <div className="flex items-center gap-3">
            <button aria-label="Menos um" type="button" onClick={() => setQtd((n) => Math.max(1, n - 1))} className="h-11 w-11 rounded-cartao bg-superficie-suave text-2xl font-bold text-texto-suave">−</button>
            <span className="w-8 text-center text-2xl font-black tabular-nums text-texto">{qtd}</span>
            <button aria-label="Mais um" type="button" onClick={() => setQtd((n) => Math.min(20, n + 1))} className="h-11 w-11 rounded-cartao bg-superficie-suave text-2xl font-bold text-texto-suave">+</button>
          </div>
        </div>
        <input aria-label={ehModoMassa ? "Observação (ex.: sem queijo)" : "Observação (ex.: sem cebola)"}
          value={obs}
          onChange={(e) => setObs(e.target.value.slice(0, 120))}
          placeholder={ehModoMassa ? "Observação (ex.: sem queijo)" : "Observação (ex.: sem cebola)"}
          className={`${cx} mt-3`}
        />
      </div>

      <button
        type="button"
        onClick={enviar}
        disabled={proc || !mesaOk || (ehModoMassa ? !massaPronta : !sabor)}
        className="w-full rounded-cartao bg-texto py-4 text-lg font-bold text-fundo hover:opacity-90 disabled:opacity-40"
      >
        {proc ? "Enviando…" : "Enviar para a cozinha"}
      </button>
      {msg && <p role="status" className={`text-center text-sm ${msg.startsWith("✓") ? "text-ok-texto" : "text-urgente-texto"}`}>{msg}</p>}

      {/* pedidos abertos da mesa */}
      {mesaOk && (
        <div className="cartao p-3">
          <p className="mb-2 text-xs font-semibold text-texto-fraco">Mesa {mesaNum} · na cozinha</p>
          {lista.length === 0 ? (
            <p className="text-sm text-texto-fraco">Nenhum pedido aberto.</p>
          ) : (
            <ul className="space-y-1.5">
              {lista.map((p) => {
                const cor = STATUS_COR[p.status];
                return (
                  <li key={p.id} className="flex items-center gap-2 rounded-cartao px-2.5 py-2 text-sm" style={{ background: `${cor.borda}22` }}>
                    <span className="rounded px-1.5 py-0.5 text-mini font-black" style={{ background: cor.borda, color: "#fff" }}>{rotuloStatus(p)}</span>
                    <span className="min-w-0 flex-1 truncate font-medium text-zinc-800 dark:text-zinc-100">
                      {p.quantidade > 1 ? `${p.quantidade}× ` : ""}{nomeDoPedido(p)} <span className="text-texto-suave">· {ehMassa(p) ? "MASSA" : FRACAO_ROTULO[p.fracao]}</span>
                    </span>
                    <span className="text-xs text-texto-suave">{tempoEspera(p.criado_em, agora)}</span>
                    {p.status === "pendente" && (
                      <button aria-label="Fechar" type="button" onClick={() => cancelar(p.id)} className="btn-icone btn-perigo">✕</button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
