"use client";

import { Icone } from "@/components/icone";

import { useEffect, useRef, useState, useTransition } from "react";
import QRCode from "qrcode";
import { gerarPixCaixa, consultarPixCaixa, encerrarPixCaixa } from "@/app/(painel)/salao/pix-actions";
import { avisar } from "@/components/dialogo";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// QR Code Pix pro caixa: gera a cobrança, mostra o QR e fica conferindo no
// banco a cada 3 s. Quando cai, chama onPago (que fecha a conta como "Pix").
export function PixQr({
  valor,
  descricao,
  origem,
  onPago,
  compacto,
  automatico = false,
  aoCancelar,
}: {
  valor: number;
  descricao: string;
  origem: "caixa" | "pdv";
  onPago: () => void;
  compacto?: boolean;
  /** Gera o QR assim que aparece (caixa novo: o botão principal já pediu). */
  automatico?: boolean;
  /** Tocou em "Cancelar QR" (e o Pix não tinha caído). */
  aoCancelar?: () => void;
}) {
  const [cob, setCob] = useState<{ txid: string; copiaECola: string; valor: number } | null>(null);
  const [src, setSrc] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pago, setPago] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [gerando, start] = useTransition();
  const [falhas, setFalhas] = useState(0);
  const onPagoRef = useRef(onPago);
  useEffect(() => {
    onPagoRef.current = onPago;
  }, [onPago]);
  // Estado atual em ref, pra limpeza ao desmontar (sem closure velha).
  const atualRef = useRef<{ txid: string; pago: boolean } | null>(null);
  useEffect(() => {
    atualRef.current = cob ? { txid: cob.txid, pago } : null;
  }, [cob, pago]);
  // Saiu da tela (fechou a conta de outro jeito, trocou a forma): cancela a
  // cobrança pendente pra não sobrar um QR "fantasma" pagável por 30 min.
  useEffect(() => {
    return () => {
      const a = atualRef.current;
      if (a && !a.pago) encerrarPixCaixa(a.txid, "cancelado").catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!cob) return;
    let vivo = true;
    QRCode.toDataURL(cob.copiaECola, { width: compacto ? 220 : 280, margin: 1 })
      .then((d) => { if (vivo) setSrc(d); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [cob, compacto]);

  // Consulta o banco 3 s depois da resposta anterior, enquanto o QR está na tela.
  // Encadeada (não setInterval): com o banco lento, as consultas faziam fila e
  // seguravam o "Pagar" da mesma aba atrás delas (PAG-04).
  useEffect(() => {
    if (!cob || pago) return;
    let vivo = true;
    let t: ReturnType<typeof setTimeout>;
    const consultar = async () => {
      try {
        const r = await consultarPixCaixa(cob.txid);
        if (!vivo) return;
        if (r.ok && r.pago) {
          if (atualRef.current) atualRef.current.pago = true;
          setPago(true);
          onPagoRef.current();
          return;
        }
        setFalhas(r.ok ? 0 : (f) => f + 1);
      } catch {
        if (vivo) setFalhas((f) => f + 1);
      }
      if (vivo) t = setTimeout(consultar, 3000);
    };
    t = setTimeout(consultar, 3000);
    return () => { vivo = false; clearTimeout(t); };
  }, [cob, pago]);

  // Valor mudou depois de gerar (desconto, outro item): o QR antigo não serve
  // mais — cancela na hora e pede pra gerar outro (senão o cliente paga o valor velho).
  useEffect(() => {
    if (!cob || pago || Math.abs(cob.valor - valor) <= 0.005) return;
    const t = setTimeout(() => {
      encerrarPixCaixa(cob.txid, "cancelado")
        .then((r) => {
          if (r.pago) void avisar(`O QR anterior já tinha sido pago (${brl(r.valor ?? cob.valor)}).`, "Ele ficou em Pix recebidos como PAGO SEM VENDA. Confira antes de cobrar de novo.");
        })
        .catch(() => {});
      setCob(null);
      setSrc("");
      setErro(`O valor mudou para ${brl(valor)} — o QR anterior foi cancelado. Gere outro.`);
    }, 0);
    return () => clearTimeout(t);
  }, [valor, cob, pago]);

  function gerar() {
    setErro(null);
    start(async () => {
      const r = await gerarPixCaixa(valor, descricao, origem);
      if (r.ok) setCob({ txid: r.txid, copiaECola: r.copiaECola, valor });
      else setErro(r.erro);
    });
  }
  // Uma vez só, ao aparecer. O gerar() da primeira tela basta: o valor já é o final.
  const jaPediu = useRef(false);
  useEffect(() => {
    if (!automatico) return;
    const t = setTimeout(() => {
      if (jaPediu.current) return;
      jaPediu.current = true;
      gerar();
    }, 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [automatico]);
  async function cancelar() {
    if (cob) {
      const r = await encerrarPixCaixa(cob.txid, "cancelado", true).catch(() => null);
      // O cliente pagou enquanto o caixa desistia: recebe como Pix.
      if (r?.pago) {
        if (atualRef.current) atualRef.current.pago = true;
        setPago(true);
        void avisar("Esse Pix já tinha caído: ele entrou como Pix nesta conta.");
        onPagoRef.current();
        return;
      }
    }
    setCob(null); setSrc(""); setPago(false);
    aoCancelar?.();
  }
  async function confirmarNaMao() {
    if (atualRef.current) atualRef.current.pago = true;
    if (cob) await encerrarPixCaixa(cob.txid, "pago").catch(() => {});
    setPago(true);
    onPagoRef.current();
  }
  function copiar() {
    if (!cob) return;
    try {
      navigator.clipboard.writeText(cob.copiaECola);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {}
  }

  if (!cob) {
    return (
      <div className="space-y-1">
        <button
          type="button"
          onClick={gerar}
          disabled={gerando || !(valor > 0)}
          className="w-full rounded-controle border-2 border-ok-texto/40 bg-ok-fundo py-2.5 text-sm font-semibold text-ok-texto hover:bg-ok-fundo disabled:opacity-50"
        >
          {gerando ? "Gerando QR…" : <span className="inline-flex items-center justify-center gap-2"><Icone nome="rapido" tamanho={16} /> Gerar QR Code Pix de {brl(valor)}</span>}
        </button>
        {erro && <p role="alert" className="text-xs text-aviso-texto">{erro.startsWith("O valor mudou") ? erro : `Não deu pra gerar o QR: ${erro}. Receba o Pix pela chave, como antes.`}</p>}
      </div>
    );
  }

  return (
    <div className="rounded-controle border border-ok-texto/40 bg-painel-cartao p-3 text-center">
      {pago ? (
        <p className="flex items-center justify-center gap-2 py-4 text-lg font-bold text-ok-texto"><Icone nome="certo" tamanho={20} /> Pix recebido!</p>
      ) : (
        <>
          <p className="text-xs text-texto-fraco">Mostre o QR pro cliente</p>
          <p className="text-2xl font-bold text-texto">{brl(cob.valor)}</p>
          {src && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt="QR Code Pix" className={`mx-auto ${compacto ? "h-52 w-52" : "h-64 w-64"} rounded-controle bg-painel-cartao p-1`} />
          )}
          <p className="mt-1 flex animate-pulse items-center justify-center gap-1.5 text-xs text-ok-texto"><Icone nome="ampulheta" tamanho={13} /> Aguardando o pagamento… confere sozinho.</p>
          {falhas >= 4 && (
            <p className="mt-1 flex items-start gap-1.5 text-xs font-semibold text-aviso-texto"><Icone nome="alerta" tamanho={13} className="mt-0.5" /> Não estou conseguindo consultar o banco. Se o cliente mostrar o comprovante, use &quot;Vi que caiu&quot;.</p>
          )}
          <div className="mt-2 flex flex-wrap justify-center gap-2">
            <button type="button" onClick={copiar} className="btn-mini">
              {copiado ? "✓ Copiado" : "Copiar código"}
            </button>
            <button type="button" onClick={confirmarNaMao} className="btn-mini text-ok-texto">
              Vi que caiu, confirmar
            </button>
            <button type="button" onClick={cancelar} className="btn-mini">
              Cancelar QR
            </button>
          </div>
        </>
      )}
    </div>
  );
}
