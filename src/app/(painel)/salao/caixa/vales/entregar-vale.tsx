"use client";

// O cartão do vale: a imagem, o WhatsApp e as impressões, de um ou do lote inteiro.
import { useEffect, useState } from "react";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { dataBR, moedaBR } from "@/lib/format";
import { cartaoValeImagem, imprimirCartoesVale, type PapelCartao } from "@/lib/vale-cartao-imagem";
import { formatarCodigo, type ValeCartao } from "@/lib/vale-presente";
import { imprimirValeCaixa } from "./actions";

/** O que a janela de entregar precisa de cada vale. */
export type ValeEntrega = ValeCartao & { id: string; telefone: string | null };

function ImagemDoVale({ v }: { v: ValeCartao }) {
  const [img, setImg] = useState<string | null | "falhou">(null);
  useEffect(() => {
    let vivo = true;
    let url: string | null = null;
    cartaoValeImagem(v).then((b) => { if (vivo) { url = URL.createObjectURL(b); setImg(url); } }).catch(() => { if (vivo) setImg("falhou"); });
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [v]);
  return (
    <div className="overflow-hidden rounded-controle bg-superficie-suave" style={{ aspectRatio: "1480 / 1050" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- imagem gerada no navegador */}
      {img && img !== "falhou" ? <img src={img} alt={`Cartão do vale ${formatarCodigo(v.codigo)}`} className="h-full w-full" /> : <div className="flex h-full items-center justify-center p-4 text-center text-[14.5px] text-texto-suave">{img ? "Não consegui desenhar o cartão. Feche e abra de novo." : "Desenhando o cartão…"}</div>}
    </div>
  );
}

/** Abre a aba já no clique (depois o navegador bloqueia) e desenha os cartões nela. */
async function abrirCartoes(vales: ValeCartao[], papel: PapelCartao) {
  const w = window.open("", "_blank");
  if (!w) { await avisar("O navegador bloqueou a janela.", "Libere pop-ups para este site."); return; }
  w.document.write(`<p style="font-family:Arial;padding:20px">${vales.length > 1 ? `Montando os ${vales.length} cartões… pode levar um instante.` : "Montando o cartão…"}</p>`);
  try { await imprimirCartoesVale(vales, papel, w); } catch { w.close(); await avisar("Não consegui montar os cartões.", "Tente de novo."); }
}

export function EntregarVale({ v, onFechar }: { v: ValeEntrega; onFechar: () => void }) {
  const podeCompartilhar = typeof navigator !== "undefined" && typeof navigator.canShare === "function";
  const nomeArquivo = `vale-presente-${formatarCodigo(v.codigo)}.jpg`;
  const texto = `Olá${v.para ? `, ${v.para}` : ""}! Aqui está o seu vale-presente da Brasa: ${v.item ? v.item : moedaBR(v.valor)}, código ${formatarCodigo(v.codigo)}, válido até ${dataBR(v.validade)}. É só mostrar o código no caixa — ${v.item ? "vale uma vez" : "dá pra usar aos poucos"}.`;
  const zap = (v.telefone ?? "").replace(/\D/g, "");
  const zapNum = zap ? (zap.startsWith("55") ? zap : `55${zap}`) : "";
  const linkZap = `https://web.whatsapp.com/send?${zapNum ? `phone=${zapNum}&` : ""}text=${encodeURIComponent(texto)}`;

  const naoDeu = () => avisar("Não consegui montar a imagem.", "Tente de novo.");
  async function baixar() {
    try {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await cartaoValeImagem(v));
      a.download = nomeArquivo;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      return true;
    } catch { await naoDeu(); return false; }
  }
  async function compartilhar() {
    let arq: File;
    try { arq = new File([await cartaoValeImagem(v)], nomeArquivo, { type: "image/jpeg" }); } catch { await naoDeu(); return; }
    if (navigator.canShare?.({ files: [arq] })) {
      try { await navigator.share({ files: [arq], text: texto }); } catch { /* desistiu */ }
    } else if (await baixar()) await avisar("Este computador não compartilha direto: a imagem foi baixada.", "Anexe no WhatsApp.");
  }
  async function cupom() {
    if (await gravar(() => imprimirValeCaixa(v.id))) await avisar("Mandei para a impressora do caixa.");
  }
  const botao = "btn-secundario w-full";
  return (
    <QuadroJanela titulo={`Vale ${formatarCodigo(v.codigo)}`} onFechar={onFechar}>
      <ImagemDoVale v={v} />
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {podeCompartilhar && <BotaoAcao aoClicar={compartilhar} className={botao}><Icone nome="zap" tamanho={16} /> Compartilhar a imagem</BotaoAcao>}
        <a href={linkZap} target="_blank" rel="noopener" className={botao}><Icone nome="zap" tamanho={16} /> WhatsApp {zapNum ? "do cliente" : "com o texto"}</a>
        <BotaoAcao aoClicar={async () => { await baixar(); }} className={botao}><Icone nome="baixar" tamanho={16} /> Baixar a imagem</BotaoAcao>
        <BotaoAcao aoClicar={cupom} className={botao}><Icone nome="imprimir" tamanho={16} /> Cupom na térmica</BotaoAcao>
        <BotaoAcao aoClicar={() => abrirCartoes([v], "a6")} className={botao}><Icone nome="presente" tamanho={16} /> Cartão em papel A6</BotaoAcao>
        <BotaoAcao aoClicar={() => abrirCartoes([v], "a4")} className={botao}><Icone nome="documento" tamanho={16} /> Cartão em folha A4</BotaoAcao>
      </div>
      <p className="mt-3 text-[13.5px] leading-snug text-texto-suave">No WhatsApp Web, anexe a imagem baixada na conversa (o texto já vai com o código). Na folha A4, recorte o cartão.</p>
    </QuadroJanela>
  );
}

// Lote (vários vales iguais): os códigos, e a impressão de todos de uma vez.
export function EntregarLote({ vales, onFechar }: { vales: ValeEntrega[]; onFechar: () => void }) {
  const n = vales.length, v0 = vales[0];
  async function cupons() {
    if (!(await confirmar(`Imprimir ${n} cupons na térmica do caixa?`, { detalhe: "Sai um cupom para cada vale, um atrás do outro.", okTexto: `Imprimir os ${n}` }))) return;
    if (await gravar(() => imprimirValeCaixa(vales.map((v) => v.id)))) await avisar(`Mandei os ${n} cupons para a impressora do caixa.`);
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(vales.map((v) => formatarCodigo(v.codigo)).join("\n")); await avisar("Códigos copiados."); } catch { await avisar("Não consegui copiar.", "Selecione os códigos na lista."); }
  }
  const botao = "btn-secundario w-full";
  return (
    <QuadroJanela titulo={`${n} vales iguais`} largura="g" onFechar={onFechar}>
      <p className="text-[15px] text-texto-suave"><b className="font-semibold text-texto">{v0.item ?? `${moedaBR(v0.valor)} cada`}</b>, {v0.para ? `para ${v0.para}` : v0.nomeEmBranco ? "nome em branco para escrever à mão" : "sem nome"}, valem até {dataBR(v0.validade)}</p>
      <div className="mt-3 grid gap-4 sm:grid-cols-[1.5fr_1fr]">
        <ImagemDoVale v={v0} />
        <div className="min-w-0"><p className="mb-1.5 text-[13.5px] font-semibold text-texto-suave">Códigos</p><ul tabIndex={0} aria-label="Códigos" className="max-h-64 overflow-y-auto rounded-controle bg-superficie-suave px-3.5 py-2.5 font-mono text-[15px] font-bold tracking-wide text-texto">{vales.map((v) => <li key={v.id}>{formatarCodigo(v.codigo)}</li>)}</ul></div>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        <BotaoAcao aoClicar={() => abrirCartoes(vales, "a4x4")} className={botao}><Icone nome="documento" tamanho={16} /> Cartões, 4 por folha A4</BotaoAcao>
        <BotaoAcao aoClicar={() => abrirCartoes(vales, "a6")} className={botao}><Icone nome="presente" tamanho={16} /> Cartões, um por folha A6</BotaoAcao>
        <BotaoAcao aoClicar={cupons} className={botao}><Icone nome="imprimir" tamanho={16} /> Cupons na térmica</BotaoAcao>
        <BotaoAcao aoClicar={copiar} className={botao}>Copiar os códigos</BotaoAcao>
      </div>
      <p className="mt-3 text-[13.5px] leading-snug text-texto-suave">Cada vale continua na lista com o seu código: abrindo um deles dá para mandar a imagem dele pelo WhatsApp ou imprimir o lote de novo.</p>
    </QuadroJanela>
  );
}
