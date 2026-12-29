"use client";

// O entregador escolhido: quando trabalha, quanto ganha e como entra no app.
import { useState } from "react";
import { avisar, confirmar } from "@/components/dialogo";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { FormSalvar } from "@/components/form-salvar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Bloco, CabecaPainel, Escolha } from "@/components/painel-pecas";
import { Campo } from "@/components/pecas";
import { campoDinheiro, lerDinheiro } from "@/lib/dinheiro";
import { regraEmFrases } from "@/lib/entregadores-tela";
import { ativarEntregador, novoCodigoEntregador, salvarValoresEntregador, trocarLinkEntregador } from "../actions";
import type { EntregadorLinha } from "./client";

export function PainelEntregador({ e, casa, aoFechar, aoMexer }: { e: EntregadorLinha; casa: string | null; aoFechar: () => void; aoMexer: (sujo: boolean) => void }) {
  const [dia, setDia] = useState(e.dia), [noite, setNoite] = useState(e.noite), [qr, setQr] = useState(false), [salvo, setSalvo] = useState(false);
  const [v, setV] = useState({ valor_fixo_dia: campoDinheiro(e.fixoDia), valor_fixo_noite: campoDinheiro(e.fixoNoite), gratis_incluidas_dia: campoDinheiro(e.gratisIncluidas), valor_gratis_extra_dia: campoDinheiro(e.gratisExtra), valor_tele: campoDinheiro(e.valorTele), troco_inicial: campoDinheiro(e.troco) });
  const mexeu = () => { setSalvo(false); aoMexer(true); };
  const campo = (k: keyof typeof v, rotulo: string, vazio = "") => (
    <Campo rotulo={rotulo}><input name={k} value={v[k]} onChange={(x) => { setV({ ...v, [k]: x.target.value }); mexeu(); }} inputMode={k === "gratis_incluidas_dia" ? "numeric" : "decimal"} placeholder={vazio} autoComplete="off" className="campo w-full text-right font-numero" /></Campo>
  );
  const n = (k: keyof typeof v) => lerDinheiro(v[k]);
  const frases = regraEmFrases({ dia, noite, fixoDia: n("valor_fixo_dia"), fixoNoite: n("valor_fixo_noite"), valorTele: n("valor_tele"), gratisIncluidas: n("gratis_incluidas_dia"), gratisExtra: n("valor_gratis_extra_dia") });

  const tel = (e.telefone ?? "").replace(/\D/g, ""), fone = tel ? (tel.length > 11 ? tel : `55${tel}`) : "";
  const recado = [`Seu acesso ao app de entregas${casa ? ` do ${casa}` : ""}.`, e.codigo && `No app Motelli Entregador, digite o código: ${e.codigo}`, `${e.codigo ? "Ou abra" : "Abra"} este link: ${e.link}`, "O código é seu, não passe pra ninguém."].filter(Boolean).join("\n");

  async function trocarLink() {
    if (!(await confirmar(`Trocar o link de ${e.nome}?`, { detalhe: "Use se perdeu o celular ou se o link vazou. O link e o QR de agora param de abrir na hora, e o app dele pede o código novo.", perigo: true, okTexto: "Trocar o link" }))) return;
    if (await gravar(() => trocarLinkEntregador(e.id))) { setQr(false); void avisar("Link trocado.", "O código novo já está no painel. Mande para ele entrar de novo."); }
  }
  async function copiar() {
    try { await navigator.clipboard.writeText(e.link ?? ""); void avisar("Link copiado."); } catch { void avisar("Não consegui copiar.", "Selecione o link com o dedo e copie."); }
  }

  return (
    <PainelAoLado rotuladoPor="titulo-entregador" aoFechar={aoFechar}>
      <CabecaPainel id="titulo-entregador" titulo={e.nome} sobre={`${e.fixo ? "Fixo" : "Eventual"}. ${e.telefone ? `Telefone ${e.telefone}` : "Sem telefone"}`} aoFechar={aoFechar} />
      <FormSalvar acao={salvarValoresEntregador} aoSalvar={() => { aoMexer(false); setSalvo(true); }} className="flex min-h-0 flex-1 flex-col">
        <input type="hidden" name="id" value={e.id} />
        <div className="min-h-0 flex-1 overflow-y-auto">
          <Bloco titulo="Quando trabalha">
            <div className="flex gap-2"><Escolha ligado={dia} aoTocar={() => { if (dia && !noite) return; setDia(!dia); mexeu(); }}>Almoço</Escolha><Escolha ligado={noite} aoTocar={() => { if (noite && !dia) return; setNoite(!noite); mexeu(); }}>Noite</Escolha></div>
            {dia && <input type="hidden" name="trabalha_dia" value="1" />}{noite && <input type="hidden" name="trabalha_noite" value="1" />}
          </Bloco>
          <Bloco titulo="Quanto ganha">
            <div className="grid grid-cols-2 items-end gap-2.5">
              {campo("valor_fixo_dia", "Fixo do almoço")}{campo("valor_fixo_noite", "Fixo da noite")}
              {campo("gratis_incluidas_dia", "Grátis dentro do fixo", "Sem regra")}{campo("valor_gratis_extra_dia", "Cada grátis a mais")}
              {campo("valor_tele", "Por tele", "Pela área")}{campo("troco_inicial", "Troco que leva")}
            </div>
            <div aria-live="polite" className="mt-3 space-y-1.5 rounded-controle bg-superficie-suave px-3.5 py-3 text-[14.5px] text-texto">{frases.map((f) => <p key={f}>{f}</p>)}</div>
          </Bloco>
          {e.link && (
            <Bloco titulo="Entrar no app">
              <div className="flex items-center justify-between gap-3">
                {e.codigo ? <><b className="font-numero text-[26px] font-bold tracking-[0.12em] text-texto">{e.codigo}</b><span className="text-right text-[13.5px] text-texto-suave">Vale uma vez,<br />até {e.codigoAte}</span></> : <span className="text-[15px] text-texto-suave">Sem código valendo. Gere um para ele entrar.</span>}
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href={`https://web.whatsapp.com/send?phone=${fone}&text=${encodeURIComponent(recado)}`} target="_blank" rel="noreferrer" className="btn-grafite"><Icone nome="zap" tamanho={17} /> Mandar no WhatsApp</a>
                <BotaoAcao aoClicar={() => gravar(() => novoCodigoEntregador(e.id))} className="btn-mini">{e.codigo ? "Trocar o código" : "Gerar código"}</BotaoAcao>
                <button type="button" onClick={() => setQr(true)} className="btn-mini">QR code e link</button>
              </div>
            </Bloco>
          )}
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borda px-5 py-3.5">
          <BotaoAcao aoClicar={async () => { if (await gravar(() => ativarEntregador(e.id, !e.ativo))) aoFechar(); }} className="btn-mini">{e.ativo ? "Desativar" : "Reativar"}</BotaoAcao>
          <span className="flex items-center gap-3">{salvo && <span role="status" className="text-sm font-semibold text-ok-texto">Salvo</span>}<Enviar className="btn-principal">Salvar</Enviar></span>
        </div>
      </FormSalvar>
      {qr && (
        <QuadroJanela titulo={`Acesso de ${e.nome}`} camada="z-[60]" onFechar={() => setQr(false)}>
          <p className="text-[15px] text-texto-suave">No app, ele toca em <b className="text-texto">Ler QR code</b> e aponta para esta tela.</p>
          {e.qr && <div className="mx-auto my-4 w-fit rounded-controle bg-painel-cartao p-2" dangerouslySetInnerHTML={{ __html: e.qr }} />}
          <code className="block select-all break-all rounded-controle bg-superficie-suave px-3.5 py-3 text-[13.5px] text-texto">{e.link}</code>
          <div className="mt-4 flex flex-wrap gap-2"><BotaoAcao aoClicar={copiar} className="btn-mini"><Icone nome="copiar" tamanho={16} /> Copiar o link</BotaoAcao><BotaoAcao aoClicar={trocarLink} className="btn-mini">Trocar o link</BotaoAcao></div>
        </QuadroJanela>
      )}
    </PainelAoLado>
  );
}
