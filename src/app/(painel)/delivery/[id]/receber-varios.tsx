"use client";

// Retirada paga em várias formas (05/12/2026, pedido do Rafael): duas pessoas
// dividem a conta e cada uma passa o seu cartão. É o mesmo painel de pagamentos
// do caixa do salão, então cada parte pode ir pro pinpad (cartão ou Pix na
// maquininha) e o Juntos pede o código.
//
// Ordem, igual ao caixa: (1) lança os pagamentos (o pinpad cobra cada um);
// (2) "Receber" grava a venda levando os dados de cada cartão; (3) gravou →
// confirma no pinpad em segundo plano; não gravou → desfaz o que ainda dá.
import { useEffect, useRef, useState, useTransition } from "react";
import { PainelPagamentos, type Pagamento } from "@/app/(painel)/salao/caixa/pagamentos";
import { conferirVendaGravada, registrarTefAvulso } from "@/app/(painel)/salao/actions";
import { confirmarVendaGravada, desfazerNoPinpad, guardarSemConta } from "@/lib/tef-guarda";
import type { FormaOpcao } from "@/lib/formas-pagamento";
import { receberRetiradaVarios } from "../actions";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const cent = (n: number) => Math.round(n * 100) / 100;

export function ReceberVarios({
  pedidoId, numero, total, formas, aoReceber,
}: {
  pedidoId: string;
  numero: number | null;
  total: number;
  formas: FormaOpcao[];
  aoReceber: () => void;
}) {
  const [pagos, setPagos] = useState<Pagamento[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [pinpadOcupado, setPinpadOcupado] = useState(false);
  const [proc, start] = useTransition();
  const conta = `Pedido #${numero ?? "—"} (retirada)`;

  // Saiu da tela com cartão aprovado e sem gravar: o pagamento vai pra
  // "Recebido sem conta" do caixa em vez de sumir (BUG-001).
  const montadoRef = useRef(true);
  const pagosRef = useRef(pagos);
  useEffect(() => { pagosRef.current = pagos; }, [pagos]);
  useEffect(() => {
    montadoRef.current = true;
    return () => {
      montadoRef.current = false;
      for (const x of pagosRef.current) {
        if (x.tef?.idAgente) void guardarSemConta(x.tef, x.valor, `saiu da tela sem gravar a venda · ${conta}`);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Com cartão na conta (ou o pinpad esperando), fechar a aba pergunta antes.
  const temCartao = pagos.some((x) => x.tef?.idAgente);
  useEffect(() => {
    if (!temCartao && !pinpadOcupado) return;
    const segurar = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", segurar);
    return () => window.removeEventListener("beforeunload", segurar);
  }, [temCartao, pinpadOcupado]);

  const soma = cent(pagos.reduce((s, x) => s + x.valor, 0));
  const falta = cent(total - soma);
  const troco = cent(pagos.reduce((s, x) => s + Math.max(0, (x.recebido ?? x.valor) - x.valor), 0));

  function tirar(uid: string) {
    const x = pagos.find((y) => y.uid === uid);
    if (x?.tef?.semContaId) {
      setMsg(`O ${x.forma} de ${brl(x.valor)} voltou pra "Recebido sem conta".`);
    } else if (x?.tef?.idAgente) {
      if (x.tef.confirmado) {
        // Já confirmado no pinpad (era o 1º de dois cartões): não desfaz mais.
        registrarTefAvulso(x.tef, x.valor, "pagamento removido na retirada").catch(() => {});
        setMsg(`O cartão NSU ${x.tef.nsu ?? "?"} (${brl(x.valor)}) já tinha sido confirmado no pinpad e continua cobrado. Ficou em Cartões (TEF): cancele por lá.`);
      } else {
        void desfazerNoPinpad(x.tef.idAgente, "pagamento removido na retirada");
      }
    }
    setPagos((l) => l.filter((y) => y.uid !== uid));
  }

  function receber() {
    if (proc || pinpadOcupado || Math.abs(falta) > 0.005 || pagos.length === 0) return;
    const lista = pagos.filter((x) => x.valor > 0);
    const comTef = lista.filter((x) => x.tef?.idAgente);
    const jaConfirmados = new Set(comTef.filter((x) => x.tef!.confirmado).map((x) => x.tef!.idAgente));
    // A venda não gravou: o cartão não pode ficar cobrado. O que já foi
    // confirmado no pinpad não tem desfazer: fica em Cartões (TEF) pra cancelar.
    const desfazerTefs = async (motivo: string) => {
      const presos: string[] = [];
      for (const x of comTef) {
        if (x.tef!.semContaId) continue;
        if (x.tef!.confirmado) {
          try { await registrarTefAvulso(x.tef!, x.valor, motivo); } catch { /* sem conexão: fica só no pinpad */ }
          presos.push(`${x.tef!.nsu ?? "?"} (${brl(x.valor)})`);
          continue;
        }
        await desfazerNoPinpad(x.tef!.idAgente, motivo);
      }
      return presos.length > 0
        ? ` O cartão NSU ${presos.join(" e ")} já tinha sido confirmado no pinpad e continua cobrado: ficou em Cartões (TEF), cancele por lá.`
        : "";
    };
    const limpar = () => { pagosRef.current = []; setPagos([]); };

    setMsg(null);
    start(async () => {
      let r: Awaited<ReturnType<typeof receberRetiradaVarios>>;
      try {
        r = await receberRetiradaVarios(pedidoId, lista.map((x) => ({ forma: x.forma, valor: x.valor, bandeira: x.bandeira ?? null, observacao: x.observacao ?? null, tef: x.tef ?? null })));
      } catch {
        // A resposta pode ter se perdido DEPOIS de gravar: pergunta pelo NSU antes de desfazer.
        const aConferir = comTef.filter((x) => !x.tef!.semContaId && !x.tef!.confirmado);
        for (let tentativa = 0; aConferir.length > 0 && tentativa < 3; tentativa++) {
          try {
            const v = await conferirVendaGravada(aConferir.map((x) => ({ idAgente: x.tef!.idAgente, nsu: x.tef!.nsu ?? null })));
            if (v.gravada) {
              confirmarVendaGravada(v.tefRegistros.map((reg) => ({ ...reg, confirmado: jaConfirmados.has(reg.idAgente) })));
              limpar();
              setMsg("A conexão caiu, mas a venda tinha sido gravada: o cartão foi confirmado. Atualize a tela.");
              aoReceber();
              return;
            }
            break;
          } catch {
            await new Promise((res) => setTimeout(res, 2000));
          }
        }
        const presos = await desfazerTefs("sem conexão ao gravar a venda");
        limpar();
        setMsg((comTef.length > 0
          ? "Sem conexão. A cobrança no cartão foi DESFEITA: passe de novo quando a conexão voltar."
          : "Sem conexão. Atualize a tela antes de tentar de novo (pode já ter recebido).") + presos);
        return;
      }
      if (!r.ok) {
        const presos = await desfazerTefs(r.mensagem || "a venda não foi aceita");
        limpar();
        setMsg(`${r.mensagem || "Não foi possível receber."}${comTef.length > 0 ? " A cobrança no cartão foi DESFEITA." : ""}${presos}`);
        return;
      }
      confirmarVendaGravada(r.tefRegistros.map((reg) => ({ ...reg, confirmado: jaConfirmados.has(reg.idAgente) })));
      limpar();
      aoReceber();
    });
  }

  // Trava (05/12/2026): pagamento do pinpad na conta e a conta fechou → recebe
  // sozinho, sem depender do botão (igual ao caixa do salão).
  const autoRecebidos = useRef(new Set<string>());
  useEffect(() => {
    if (proc || pinpadOcupado || Math.abs(falta) > 0.005) return;
    const doPinpad = pagos.filter((x) => x.tef?.idAgente && !x.tef.semContaId);
    if (doPinpad.length === 0 || doPinpad.every((x) => autoRecebidos.current.has(x.uid))) return;
    for (const x of doPinpad) autoRecebidos.current.add(x.uid);
    receber();
  });

  return (
    <div className="space-y-3 rounded-controle bg-superficie-suave p-3">
      <p className="text-xs text-texto-suave">
        Lance cada pagamento com o seu valor. Cartão e Pix vão pra maquininha deste computador, um de cada vez.
      </p>
      <PainelPagamentos
        formas={formas}
        total={total}
        pagos={pagos}
        ativo={!proc}
        conta={conta}
        comSemConta
        onOcupado={setPinpadOcupado}
        onAdicionar={(x) => {
          if (!montadoRef.current) return false;
          setPagos((l) => [...l, x]);
          setMsg(null);
          return true;
        }}
        onRemover={tirar}
        onTefConfirmado={(uid) => setPagos((l) => l.map((x) => (x.uid === uid && x.tef ? { ...x, tef: { ...x.tef, confirmado: true } } : x)))}
      />
      {msg && <p role="alert" className="rounded-controle bg-destaque px-3 py-2 text-sm text-texto">{msg}</p>}
      <button type="button" onClick={receber} disabled={proc || pinpadOcupado || pagos.length === 0 || Math.abs(falta) > 0.005} className="btn-principal w-full text-sm">
        {proc
          ? "Recebendo..."
          : pagos.length === 0
            ? "Lance os pagamentos"
            : falta > 0.005
              ? `Falta ${brl(falta)}`
              : `Receber ${brl(total)}${troco > 0.005 ? ` · troco ${brl(troco)}` : ""}`}
      </button>
    </div>
  );
}
