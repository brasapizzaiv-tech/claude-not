"use client";

// Um item da comparação aberto: quanto comprar, todos os preços com o que cada
// fornecedor explicou, dividir entre eles e a marca de conferido.
import { useState } from "react";
import { Chave } from "@/components/chave";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import type { Oferta } from "@/lib/comparar-tela";
import { campoDinheiro, lerDinheiro } from "@/lib/dinheiro";
import { moedaBR } from "@/lib/format";
import type { Comparacao, DadosComparacao, ProdutoLinha } from "./usar-comparacao";

export const qtdTexto = (n: number) => n.toLocaleString("pt-BR", { maximumFractionDigits: 3 });

/** Quantidade: guarda o texto digitado ("2,5") e avisa o número. Vazio = 0; o que não é número não vale. */
export function CampoQtd({ valor, aoMudar, rotulo, disabled, className = "" }: { valor: number; aoMudar: (n: number) => void; rotulo: string; disabled?: boolean; className?: string }) {
  const [t, setT] = useState<string | null>(null);
  const ruim = t !== null && !!t.trim() && !((lerDinheiro(t) ?? -1) >= 0);
  return (
    <input value={t ?? (valor ? campoDinheiro(Math.round(valor * 1000) / 1000) : "")} inputMode="decimal" disabled={disabled} aria-label={rotulo} aria-invalid={ruim || undefined} placeholder="0"
      onFocus={(e) => e.target.select()} onBlur={() => setT(null)} onChange={(e) => { setT(e.target.value); const n = e.target.value.trim() ? lerDinheiro(e.target.value) : 0; if (n !== null && n >= 0) aoMudar(n); }}
      className={`campo text-right font-numero font-semibold disabled:opacity-60 ${ruim ? "!border-urgente-texto" : ""} ${className}`} />
  );
}

export function JanelaItem({ c, dados, p, ofertas, aoVerFoto, onFechar }: { c: Comparacao; dados: DadosComparacao; p: ProdutoLinha; ofertas: Oferta[]; aoVerFoto: (url: string) => void; onFechar: () => void }) {
  const pid = p.produto_id, { travada, fornecedores } = dados, dividido = c.dividindo.has(pid), ult = dados.ultimaCompra[pid], quer = c.qtds[pid] ?? 0;
  // Dividindo, vale a marca principal de cada fornecedor.
  const lista = dividido ? ofertas.filter((o) => o.of === "main") : ofertas;
  const somado = Object.values(c.alocacaoDe(pid)).reduce((a, b) => a + b, 0);
  const emFalta = fornecedores.filter((f) => p.precos[f.id] && !p.precos[f.id].disp).map((f) => f.nome);
  return (
    <QuadroJanela titulo={p.nome} fundoFecha onFechar={onFechar} rodape={<button type="button" onClick={onFechar} className="btn-principal max-sm:flex-1">Pronto</button>}>
      <div className="flex flex-wrap items-end gap-3">
        <Campo rotulo={`Quantidade (${p.unidade})`} className="w-36"><CampoQtd valor={quer} aoMudar={(n) => c.setQtd(pid, n)} disabled={travada} rotulo={`Quantidade de ${p.nome}`} className="w-full" /></Campo>
        {!travada && ofertas.length > 1 && <button type="button" onClick={() => c.toggleDividir(pid)} className="btn-secundario">{dividido ? "Comprar de um só" : "Dividir entre fornecedores"}</button>}
      </div>
      {ult && <p className="mt-2 text-sm text-texto-suave">Última compra: {ult.preco != null ? moedaBR(ult.preco) : "sem preço"}, {ult.forn}, {ult.data}</p>}
      {dividido && <p role="status" className={`mt-2 text-sm font-semibold ${Math.abs(somado - quer) < 0.0005 ? "text-ok-texto" : "text-aviso-texto"}`}>Dividido: {qtdTexto(somado)} de {qtdTexto(quer)} {p.unidade}</p>}
      {lista.length === 0 && <p className="py-5 text-center text-texto-suave">Nenhum fornecedor mandou preço deste item.</p>}
      <ul className="mt-3 grid gap-2">
        {lista.map((o) => {
          const este = !dividido && c.escolha[pid] === o.forn && (c.oferta[pid] ?? "main") === o.of;
          const corpo = (
            <>
              <span className="min-w-0 flex-1 text-left">
                <span className="block text-[15px] font-semibold text-texto [overflow-wrap:anywhere]">{o.nome}{o.marca ? `, ${o.marca}` : ""}</span>
                {(o.detalhe || o.porKg) && <span className="block text-[13.5px] text-texto-suave [overflow-wrap:anywhere]">{[o.porKg, o.detalhe].filter(Boolean).join(", ")}</span>}
              </span>
              <span className="shrink-0 text-right"><b className="block font-numero text-base font-semibold text-texto">{moedaBR(o.preco)}</b><span className={`block text-[13.5px] ${o.acima < 0.005 ? "text-ok-texto" : "text-texto-suave"}`}>{o.acima < 0.005 ? "mais barato" : `+${Math.round(o.acima * 100)}%`}</span></span>
            </>
          );
          const cls = "flex min-h-[56px] min-w-0 flex-1 items-center gap-3 rounded-controle border px-3.5 py-2";
          return (
            <li key={o.forn + o.of} className="flex items-center gap-2">
              {dividido ? <div className={`${cls} border-borda`}>{corpo}</div>
                : <button type="button" disabled={travada} aria-pressed={este} onClick={() => c.escolherOferta(pid, o.forn, o.of)} className={`${cls} ${este ? "border-primaria bg-destaque" : "border-borda-forte hover:bg-superficie-suave"}`}>{corpo}</button>}
              {dividido && <CampoQtd valor={c.divisao[pid]?.[o.forn] ?? 0} aoMudar={(n) => c.setDivQty(pid, o.forn, n)} disabled={travada} rotulo={`Quantidade com ${o.nome}`} className="w-20" />}
              {o.foto && <button type="button" onClick={() => aoVerFoto(o.foto!)} aria-label={`Foto de ${o.nome}`} className="btn-icone"><Icone nome="camera" tamanho={18} /></button>}
            </li>
          );
        })}
      </ul>
      {emFalta.length > 0 && <p className="mt-3 text-sm text-texto-suave">Em falta: {emFalta.join(", ")}.</p>}
      {!travada && <div className="mt-4 border-t border-borda pt-4"><Chave ligado={c.conf.has(pid)} rotulo="Conferido" detalhe="Só uma marca sua, para saber o que já olhou." largo aoMudar={() => c.toggleConf(pid)} /></div>}
    </QuadroJanela>
  );
}
