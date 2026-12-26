"use client";
import { TelaCheia } from "@/components/janela";
import { Icone } from "@/components/icone";
import { avisar } from "@/components/dialogo";

import { useCallback, useMemo, useRef, useState, useTransition } from "react";
import { LeitorQr } from "@/components/leitor-qr";
import { pareceVersaoVelha, recarregarUmaVez } from "@/components/vigia-versao";
import { useRouter } from "next/navigation";
import { acharNoSalao, type Achado, type MesaDoGarcom } from "@/lib/garcom-mesas";
import { acharComanda, abrirComanda } from "./actions";

const SEM_REDE = "Sem conexão. Confira a internet e tente de novo.";

// Busca do garçom: digitar o número da comanda, do cartão ou da mesa, OU ler o QR
// do cupom / código de barras do cartão pela câmera. O que o número pode ser
// aparece em botões ("12" é a mesa 12 e também a comanda 12). Comanda que não está
// aberta oferece abrir uma nova, escolhendo a mesa.
export function BuscaComanda({ mesas }: { mesas: MesaDoGarcom[] }) {
  const router = useRouter();
  const [proc, start] = useTransition();
  const [codigo, setCodigo] = useState("");
  const [scan, setScan] = useState(false);
  // Quando não acha: guarda o código e mostra a escolha de mesa para abrir nova.
  const [abrirCod, setAbrirCod] = useState<string | null>(null);
  const achados = useMemo(() => acharNoSalao(codigo, mesas), [codigo, mesas]);

  const falhou = useCallback((e: unknown) => {
    if (pareceVersaoVelha(e)) recarregarUmaVez();
    void avisar(SEM_REDE);
  }, []);
  const irPara = useCallback((mesa: string, comanda?: string) => {
    router.push(`/garcom/mesa/${encodeURIComponent(mesa)}${comanda ? `?comanda=${comanda}` : ""}`);
  }, [router]);

  // Pergunta ao servidor: a lista desta tela pode ter até 30 s de atraso.
  const procurar = useCallback((valor: string) => {
    const v = (valor || "").trim();
    if (!v) return;
    start(async () => {
      try {
        const r = await acharComanda(v);
        if (r.ok) irPara(r.mesa, r.comandaId);
        else setAbrirCod(v);
      } catch (e) { falhou(e); }
    });
  }, [falhou, irPara]);

  function escolher(a: Achado) {
    if (proc) return;
    if (a.tipo === "mesa") irPara(a.mesa);
    else if (a.tipo === "comanda") irPara(a.mesa, a.id);
    else procurar(a.codigo);
  }

  function novaComanda(mesa: string) {
    start(async () => {
      try {
        const r = await abrirComanda(mesa, abrirCod ?? "");
        if (!r.ok) { void avisar(r.mensagem || "Não foi possível abrir."); return; }
        setAbrirCod(null);
        irPara(r.mesa, r.comandaId);
      } catch (e) { falhou(e); }
    });
  }

  const onLido = useCallback((v: string) => { setScan(false); setCodigo(v); procurar(v); }, [procurar]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <input
            aria-label="Número da comanda ou da mesa"
            value={codigo}
            onChange={(e) => setCodigo(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && achados.length === 1) escolher(achados[0]); }}
            inputMode="numeric"
            autoComplete="off"
            placeholder="Comanda ou mesa"
            className="campo !h-[54px] w-full pr-12 !text-[17px]"
          />
          {codigo && <button type="button" aria-label="Limpar" onClick={() => setCodigo("")} className="absolute right-0.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center text-texto-suave">✕</button>}
        </div>
        <button type="button" onClick={() => setScan(true)} className="flex h-[54px] shrink-0 items-center gap-2 rounded-controle bg-painel-foco-fundo px-[18px] text-[15px] font-bold text-painel-foco-texto">
          <Icone nome="camera" tamanho={18} /> Ler QR
        </button>
      </div>

      {achados.length > 0 && (
        <div role="group" aria-label="O que abrir" className="grid gap-2">
          {achados.map((a) => (
            <button key={a.tipo + (a.tipo === "mesa" ? a.mesa : "")} type="button" disabled={proc} onClick={() => escolher(a)} className="flex min-h-14 items-center justify-between gap-3 rounded-controle bg-superficie-suave px-4 text-left text-base font-semibold disabled:opacity-60">
              <span>{a.tipo === "mesa" ? a.mesa : a.tipo === "comanda" ? `Comanda ${a.numero}` : a.tipo === "abrir" ? `Abrir a comanda ${Number(a.codigo)}` : `Procurar “${a.codigo}”`}</span>
              <span className="text-sm font-medium text-texto-suave">{a.tipo === "mesa" ? (a.livre ? "livre" : "ocupada") : a.tipo === "comanda" ? `na ${a.mesa}` : a.tipo === "abrir" ? "não está aberta" : ""}</span>
            </button>
          ))}
        </div>
      )}
      {codigo.trim() && achados.length === 0 && <p role="status" className="px-1 text-sm text-texto-suave">Não existe mesa com esse número.</p>}

      {scan && <Scanner onClose={() => setScan(false)} onLido={onLido} />}
      {abrirCod !== null && (
        <TelaCheia rotulo="Abrir comanda" onFechar={() => setAbrirCod(null)} className="area-segura z-[65] flex flex-col bg-painel-fundo text-texto">
          <div className="flex items-center gap-2.5 p-4 pb-3">
            <button type="button" aria-label="Fechar" onClick={() => setAbrirCod(null)} className="btn-icone">‹</button>
            <h2 className="font-numero text-[22px] font-bold leading-tight">Abrir comanda</h2>
          </div>
          <div className="flex-1 overflow-y-auto px-4 pb-4">
            <p className="mb-3 text-[15px] text-texto-suave">
              {/^\d{1,4}$/.test(abrirCod) ? (
                <>A comanda <strong className="text-texto">{Number(abrirCod)}</strong> não está aberta. Escolha a mesa para abrir:</>
              ) : (
                <>Não existe comanda aberta com <strong className="text-texto [overflow-wrap:anywhere]">{abrirCod}</strong>. Escolha a mesa para abrir uma nova:</>
              )}
            </p>
            <EscolherMesa mesas={mesas.map((m) => m.nome)} desligado={proc} aoEscolher={novaComanda} />
          </div>
        </TelaCheia>
      )}
    </div>
  );
}

/** Grade de mesas para escolher uma (abrir comanda e trocar de mesa). */
export function EscolherMesa({ mesas, escolhida, desligado, aoEscolher }: { mesas: string[]; escolhida?: string; desligado?: boolean; aoEscolher: (mesa: string) => void }) {
  return (
    <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
      {mesas.map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => aoEscolher(m)}
          disabled={desligado}
          aria-label={m}
          aria-pressed={escolhida === undefined ? undefined : escolhida === m}
          className={`min-h-[54px] rounded-controle px-1 font-numero font-bold disabled:opacity-50 ${/\d/.test(m) ? "text-xl" : "text-sm"} ${escolhida === m ? "bg-painel-foco-fundo text-painel-foco-texto" : "bg-superficie-suave text-texto"}`}
        >
          {m.replace(/^Mesa /, "")}
        </button>
      ))}
    </div>
  );
}

// A câmera é o leitor único do sistema (components/leitor-qr), lendo QR e
// código de barras do cartão. Fecha na primeira leitura (o pai fecha ao ler).
function Scanner({ onClose, onLido }: { onClose: () => void; onLido: (v: string) => void }) {
  const jaLeu = useRef(false);
  return (
    <LeitorQr
      titulo="Ler comanda"
      formatos="todos"
      mensagem="Aponte para o QR do cupom ou o código do cartão…"
      fechar={onClose}
      aoLer={(v) => {
        if (jaLeu.current) return;
        jaLeu.current = true;
        if (navigator.vibrate) navigator.vibrate(80);
        onLido(v);
      }}
    >
      <p className="pt-2 text-center text-sm text-texto-fraco">Sem câmera? Feche e digite o número da comanda.</p>
    </LeitorQr>
  );
}
