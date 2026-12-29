"use client";

// As janelas do passo Fornecedores: o texto da mensagem, um link para várias
// empresas e a resposta de um fornecedor.
import { useEffect, useState } from "react";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { QuadroJanela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import { MSG_PADRAO, textoDoConvite } from "@/lib/cotacoes-tela";
import { dataBR, moedaBR } from "@/lib/format";
import { siteUrl } from "@/lib/site-url";
import { respostaDoFornecedor, salvarMsgCotacao, type RespostaFornecedor } from "../../actions";
import type { FornecedorLinha } from "./fornecedores-client";

export function JanelaMensagem({ modelo, exemplo, aoSalvar, onFechar }: { modelo: string; exemplo: Parameters<typeof textoDoConvite>[1]; aoSalvar: (t: string) => void; onFechar: () => void }) {
  const [t, setT] = useState(modelo);
  async function salvar() {
    if (!t.trim()) return avisar("Escreva a mensagem.");
    if (!t.includes("{link}")) return avisar("Falta o {link} no texto.", "É ele que vira o endereço onde o fornecedor preenche os preços.");
    if (await gravar(async () => { const r = await salvarMsgCotacao(t); return r.ok ? r : { ok: false as const, mensagem: "Não deu para gravar o texto. Tente de novo." }; })) aoSalvar(t);
  }
  return (
    <QuadroJanela titulo="Mensagem do WhatsApp" onFechar={onFechar} rodape={<><button type="button" onClick={onFechar} className="btn-secundario max-sm:flex-1">Voltar</button><BotaoAcao aoClicar={salvar} className="btn-principal max-sm:flex-1">Salvar</BotaoAcao></>}>
      <Campo rotulo="Texto" dica="Vale para todas as cotações."><textarea rows={5} value={t} onChange={(e) => setT(e.target.value)} className="campo w-full" /></Campo>
      <p className="mt-3 text-sm text-texto-suave">Estas palavras são trocadas sozinhas: <b>{"{link}"}</b> o endereço, <b>{"{itens}"}</b> quantos itens ele vende, <b>{"{nome}"}</b> o fornecedor, <b>{"{empresa}"}</b> a nossa empresa, <b>{"{prazo}"}</b> até quando responder. Sem {"{prazo}"} no texto, o prazo vai no fim.</p>
      <p className="mt-4 text-sm font-semibold text-texto">Como fica</p>
      <p className="mt-1.5 whitespace-pre-line rounded-controle bg-superficie-suave px-3.5 py-3 text-[14.5px] text-texto [overflow-wrap:anywhere]">{textoDoConvite(t, exemplo)}</p>
      {t !== MSG_PADRAO && <button type="button" onClick={() => setT(MSG_PADRAO)} className="btn-mini mt-3">Usar o texto pronto</button>}
    </QuadroJanela>
  );
}

export function JanelaLinkUnico({ convidados, onFechar }: { convidados: FornecedorLinha[]; onFechar: () => void }) {
  const [sel, setSel] = useState<Set<string>>(() => new Set()), [copiado, setCopiado] = useState(false);
  const comLink = convidados.filter((l) => l.token);
  function copiar() {
    const url = `${siteUrl()}/cotar/escolher?e=${comLink.filter((l) => sel.has(l.id)).map((l) => l.token).join(",")}`;
    navigator.clipboard.writeText(url).then(() => setCopiado(true), () => avisar("Não deu para copiar.", url));
  }
  return (
    <QuadroJanela titulo="Um link para várias empresas" onFechar={onFechar} rodape={<><button type="button" onClick={onFechar} className="btn-secundario max-sm:flex-1">Voltar</button><button type="button" onClick={copiar} disabled={sel.size < 2} className="btn-principal max-sm:flex-1">{copiado ? "Link copiado" : "Copiar o link"}</button></>}>
      {comLink.length < 2 ? <p className="text-[15px] text-texto-suave">Convide pelo menos duas empresas para juntar num link só.</p> : (
        <>
          <p className="text-[15px] text-texto-suave">Marque as empresas do mesmo vendedor. Quem recebe o link escolhe para qual delas vai passar cada preço.</p>
          <ul className="mt-3">
            {comLink.map((l) => (
              <li key={l.id} className="border-t border-borda first:border-t-0">
                <label className="flex min-h-12 cursor-pointer items-center gap-3 text-[15px] text-texto">
                  <input type="checkbox" checked={sel.has(l.id)} onChange={() => { setCopiado(false); setSel((s) => { const n = new Set(s); if (!n.delete(l.id)) n.add(l.id); return n; }); }} className="size-5 shrink-0 accent-[var(--marca-primaria)]" />
                  <span className="min-w-0 [overflow-wrap:anywhere]">{l.nome}</span>
                </label>
              </li>
            ))}
          </ul>
        </>
      )}
    </QuadroJanela>
  );
}

export function JanelaResposta({ cotacaoId, fornecedor, onFechar }: { cotacaoId: string; fornecedor: FornecedorLinha; onFechar: () => void }) {
  const [r, setR] = useState<RespostaFornecedor | string | null>(null);
  useEffect(() => {
    let vivo = true;
    respostaDoFornecedor(cotacaoId, fornecedor.id).then((x) => { if (vivo) setR(x.ok ? x.resposta : x.erro); }, () => { if (vivo) setR("Não deu para abrir a resposta. Confira a internet e tente de novo."); });
    return () => { vivo = false; };
  }, [cotacaoId, fornecedor.id]);
  const extras = r && typeof r === "object" ? [r.entrega && ["Entrega", dataBR(r.entrega)], r.minimo && ["Pedido mínimo", moedaBR(r.minimo)], r.condicao && ["Pagamento", r.condicao], r.observacao && ["Recado", r.observacao], r.oferta && ["Oferta", r.oferta]].filter((x): x is [string, string] => !!x) : [];
  return (
    <QuadroJanela titulo={fornecedor.nome} sobre="Resposta" fundoFecha onFechar={onFechar} rodape={<button type="button" onClick={onFechar} className="btn-secundario max-sm:flex-1">Voltar</button>}>
      {r === null ? <p role="status" className="py-6 text-center text-texto-suave">Abrindo…</p> : typeof r === "string" ? <p role="alert" className="py-6 text-center text-urgente-texto">{r}</p> : (
        <>
          {extras.length > 0 && <dl className="mb-3 grid gap-1.5 rounded-controle bg-superficie-suave px-3.5 py-3 text-[15px]">{extras.map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-x-4"><dt className="text-texto-suave">{k}</dt><dd className="font-semibold text-texto [overflow-wrap:anywhere]">{v}</dd></div>)}</dl>}
          {r.itens.length === 0 && <p className="py-4 text-center text-texto-suave">Nenhum preço preenchido.</p>}
          <ul>
            {r.itens.map((i) => (
              <li key={i.nome} className="flex items-start justify-between gap-4 border-t border-borda py-2.5 first:border-t-0">
                <span className="min-w-0"><span className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{i.nome}</span>
                  <span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{[i.qtd > 0 && `${i.qtd.toLocaleString("pt-BR")} ${i.unidade}`, i.detalhe].filter(Boolean).join(", ")}</span>
                  {i.outras.map((o, n) => <span key={n} className="block text-[13.5px] text-texto-suave">{o.marca}: {o.preco == null ? "sem preço" : moedaBR(o.preco)}</span>)}
                </span>
                <span className={`shrink-0 font-numero font-semibold ${i.temNao || i.preco == null ? "text-texto-suave" : "text-texto"}`}>{i.temNao ? "Em falta" : i.preco == null ? "Sem preço" : moedaBR(i.preco)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </QuadroJanela>
  );
}
