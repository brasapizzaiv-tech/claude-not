"use client";

// O fornecedor escolhido: contato, cotação, os últimos 90 dias e o que fazer com ele.
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Chave } from "@/components/chave";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { linkWhatsWeb } from "@/lib/conferencia-cobranca";
import { moedaBR } from "@/lib/format";
import { temWhatsApp } from "@/lib/fornecedores-tela";
import { alternarAtivoFornecedor, alternarPadraoFornecedor, resumoDoFornecedor } from "./actions";
import type { FornecedorLinha } from "./client";

const BLOCO = "border-t border-borda px-5 py-4";

function Dado({ nome, ruim, children }: { nome: string; ruim?: boolean; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-[15px]">
      <dt className="shrink-0 text-texto-suave">{nome}</dt>
      <dd className={`min-w-0 text-right font-semibold [overflow-wrap:anywhere] ${ruim ? "text-urgente-texto" : "text-texto"}`}>{children}</dd>
    </div>
  );
}

function Resumo({ id }: { id: string }) {
  const [r, setR] = useState<Awaited<ReturnType<typeof resumoDoFornecedor>> | "erro" | null>(null);
  useEffect(() => {
    let vivo = true;
    resumoDoFornecedor(id).then((x) => { if (vivo) setR(x); }).catch(() => { if (vivo) setR("erro"); });
    return () => { vivo = false; };
  }, [id]);
  return (
    <div aria-live="polite" className="text-[15px]">
      {r === null ? <p className="py-1 text-texto-suave">Somando…</p> : r === "erro" ? <p className="py-1 text-texto">Não consegui somar. Confira a internet e abra o fornecedor de novo.</p> : (
        <dl>
          {r.notas !== null && <Dado nome="Comprado nas notas">{moedaBR(r.notas)}</Dado>}
          {r.pedidos !== null && <Dado nome="Pedidos">{r.pedidos}</Dado>}
          {r.aMais !== null && <Dado nome="Cobrado a mais" ruim={r.aMais > 0}>{moedaBR(r.aMais)}</Dado>}
        </dl>
      )}
    </div>
  );
}

export function PainelFornecedor({ f, despesa, abreNotas, abrePedidos, aoFechar, aoEditar }: {
  f: FornecedorLinha;
  despesa: string | null;
  abreNotas: boolean;
  abrePedidos: boolean;
  aoFechar: () => void;
  aoEditar: () => void;
}) {
  const router = useRouter();
  const dados: [string, string | null | undefined][] = [
    ["Contato", f.contato], ["Telefone", f.telefone], ["WhatsApp", f.whatsapp], ["E-mail", f.email], ["Despesa das notas", despesa],
    ["Tipo das notas", f.tipo_nota === "servico" ? "Serviço" : f.tipo_nota === "mercadoria" ? "Mercadoria" : null],
  ];
  return (
    <PainelAoLado rotuladoPor="titulo-fornecedor" aoFechar={aoFechar}>
      <div className="flex items-start gap-3 px-5 pb-3 pt-4">
        <div className="min-w-0 flex-1">
          <h2 id="titulo-fornecedor" className="font-numero text-xl font-bold text-texto [overflow-wrap:anywhere]">{f.nome}</h2>
          <p className="text-[13.5px] text-texto-suave">{f.cnpj ? `CNPJ ${f.cnpj}` : "Sem CNPJ"}</p>
        </div>
        <button type="button" aria-label="Fechar" onClick={aoFechar} className="btn-icone -mr-1"><Icone nome="fechar" tamanho={18} /></button>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex gap-2 px-5 pb-4">
          {temWhatsApp(f) && <a href={linkWhatsWeb(f.whatsapp, "")} target="_blank" rel="noopener noreferrer" className="btn-grafite flex-1"><Icone nome="zap" tamanho={17} /> WhatsApp</a>}
          <button type="button" onClick={aoEditar} className="btn-mini flex-1">Editar</button>
        </div>
        {dados.some(([, v]) => v) && <dl className={BLOCO}>{dados.map(([n, v]) => v && <Dado key={n} nome={n}>{v}</Dado>)}</dl>}
        {f.observacoes && <p className={`${BLOCO} whitespace-pre-wrap text-[15px] text-texto`}>{f.observacoes}</p>}
        {f.ativo && (
          <div className="border-t border-borda px-3.5 py-2.5">
            <Chave largo ligado={!!f.cotacao_padrao} rotulo="Sempre convidar" detalhe="Entra sozinho em toda cotação nova que tenha item dele"
              aoMudar={async (novo) => { const r = await alternarPadraoFornecedor(f.id, novo); router.refresh(); return r; }} />
          </div>
        )}
        {(abreNotas || abrePedidos) && (
          <section aria-label="Últimos 90 dias" className={BLOCO}>
            <h3 className="mb-1 text-[13.5px] font-semibold text-texto-suave">Nos últimos 90 dias</h3>
            <Resumo id={f.id} />
            <div className="mt-3 flex flex-wrap gap-2">
              {abreNotas && <Link href={`/notas?forn=${f.id}`} className="btn-mini">Ver as notas</Link>}
              {abrePedidos && <Link href={`/conferencia?forn=${f.id}`} className="btn-mini">Ver os pedidos</Link>}
            </div>
          </section>
        )}
        <div className={BLOCO}>
          <BotaoAcao className="btn-mini" aoClicar={async () => { if (await gravar(() => alternarAtivoFornecedor(f.id, !f.ativo))) { aoFechar(); router.refresh(); } }}>{f.ativo ? "Desativar" : "Reativar"}</BotaoAcao>
          <p className="mt-2 text-[13.5px] text-texto-suave">{f.ativo ? "Sai das cotações. O histórico fica, e dá para reativar." : "Volta para as cotações."}</p>
        </div>
      </div>
    </PainelAoLado>
  );
}
