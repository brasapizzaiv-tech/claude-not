"use client";

// A mensagem de uma campanha ou de um gatilho: escolher o modelo aprovado pela Meta, o
// que entra em cada espaço, a imagem, a prévia, o teste e a conversa do botão (0357).
import { useRef, useState } from "react";
import { ChaveForm } from "@/components/chave";
import { avisar } from "@/components/dialogo";
import { gravar } from "@/components/gravar";
import { JanelaForm } from "@/components/janela-form";
import { Explicacao } from "@/components/painel-pecas";
import { Campo } from "@/components/pecas";
import type { ModeloWpp } from "@/lib/whatsapp";
import { VARIAVEIS, variavelPeloTexto, type Variavel } from "@/lib/whatsapp-catalogo";
import { sugestaoLembrete, sugestaoResposta, textoDoBotao, usaCupomSemCupom } from "@/lib/wpp-botao";
import { enviarTeste, subirImagemCampanha } from "./actions";
import { Balao } from "./balao";

const EXEMPLO_LINK = "brasarestaurante.com.br/pedir";
export const EXEMPLO_CUPOM = "VOLTA10";
const EXEMPLO: Record<Variavel, string> = {
  nome: "Ana", link: EXEMPLO_LINK, cupom: EXEMPLO_CUPOM,
  cashback_saldo: "R$ 12,50", cashback_valor: "R$ 12,50", cashback_vence: "15/10/2026", dias_sem: "35", restaurante: "Brasa",
};
const AVISO = "rounded-controle bg-aviso-fundo px-3.5 py-3 text-[14.5px] text-aviso-texto";
const ORDEM = ["Primeiro", "Segundo", "Terceiro", "Quarto", "Quinto", "Sexto"];
const TIPO: Record<string, string> = { MARKETING: "marketing", UTILITY: "utilidade" };

export type EscolhaModelo = { modelo: string; idioma: string; variaveis: string[]; imagemUrl: string | null };
export const modeloEscolhido = (modelos: ModeloWpp[], v: EscolhaModelo) => {
  const ok = modelos.filter((m) => m.status === "APPROVED" && m.nome === v.modelo);
  return ok.find((m) => m.idioma === v.idioma) ?? ok[0];
};

/** O modelo, o que entra em cada espaço dele e a imagem do topo. */
export function EscolherModelo({ modelos, valor, onChange, sugeridas = ["nome", "link"], cupom = null }: {
  modelos: ModeloWpp[]; valor: EscolhaModelo; onChange: (v: EscolhaModelo) => void; sugeridas?: Variavel[]; cupom?: string | null;
}) {
  const aprovados = modelos.filter((m) => m.status === "APPROVED"), m = modeloEscolhido(modelos, valor), arquivo = useRef<HTMLInputElement>(null);

  function escolher(chave: string) {
    const [nome, idioma] = chave.split("|"), novo = aprovados.find((x) => x.nome === nome && x.idioma === idioma);
    // Modelo novo = escolha nova: lê o texto do modelo antes de cada {{n}}
    // (não herda o que estava no modelo anterior, que tinha outros {{n}}).
    const vars = Array.from({ length: novo?.nVars ?? 0 }, (_, i) => (novo && variavelPeloTexto(novo.corpo, i + 1)) ?? sugeridas[i] ?? "nome");
    onChange({ modelo: nome ?? "", idioma: idioma || "pt_BR", variaveis: vars, imagemUrl: novo?.cabecalho === "IMAGE" ? valor.imagemUrl : null });
  }
  async function subir(f: File | undefined) {
    if (!f) return;
    const fd = new FormData();
    fd.set("arquivo", f);
    const r = await gravar(() => subirImagemCampanha(fd));
    if (r) onChange({ ...valor, imagemUrl: r.url });
  }

  // O que vai sair esquisito na mensagem.
  const avisos: string[] = [], nomeDo = (i: number) => (ORDEM[i] ? `${ORDEM[i].toLowerCase()} espaço` : `espaço ${i + 1}`);
  for (let i = 0; m && i < m.nVars; i++) {
    const esperado = variavelPeloTexto(m.corpo, i + 1), atual = valor.variaveis[i] as Variavel | undefined;
    if (esperado && atual && esperado !== atual && (esperado === "cupom" || atual === "cupom" || esperado === "link"))
      avisos.push(`Pelo texto, o ${nomeDo(i)} é “${VARIAVEIS[esperado]}”, mas está como “${VARIAVEIS[atual]}”.`);
  }
  if (m && valor.variaveis.slice(0, m.nVars).includes("cupom") && !cupom) avisos.push("A mensagem usa o código do cupom, mas nenhum cupom foi escolhido: no lugar dele sairia um traço.");

  return (
    <div className="grid gap-3.5">
      {aprovados.length === 0 ? <p className={AVISO}>Nenhum modelo aprovado pela Meta apareceu aqui. Os modelos são criados na aba Modelos e limites, e a Meta costuma aprovar em minutos.</p> : (
        <Campo rotulo="Modelo aprovado pela Meta">
          <select value={m ? `${m.nome}|${m.idioma}` : ""} onChange={(e) => escolher(e.target.value)} className="campo w-full">
            <option value="">Escolha o modelo</option>
            {aprovados.map((x) => <option key={`${x.nome}|${x.idioma}`} value={`${x.nome}|${x.idioma}`}>{x.nome} ({TIPO[x.categoria] ?? x.categoria.toLowerCase()}{x.cabecalho === "IMAGE" ? ", com imagem" : ""})</option>)}
          </select>
        </Campo>
      )}
      {valor.modelo && !m && <p className={AVISO}>O modelo salvo é “{valor.modelo}”, mas ele não está entre os aprovados agora.</p>}
      {m && m.nVars > 0 && (
        <div>
          <p className="mb-1.5 text-[13.5px] font-semibold text-texto-suave">O que entra no texto</p>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {Array.from({ length: m.nVars }, (_, i) => (
              <Campo key={i} rotulo={ORDEM[i] ? `${ORDEM[i]} espaço` : `Espaço ${i + 1}`}>
                <select value={valor.variaveis[i] ?? ""} onChange={(e) => onChange({ ...valor, variaveis: Array.from({ length: m.nVars }, (_, k) => (k === i ? e.target.value : valor.variaveis[k] ?? "nome")) })} className="campo w-full">
                  {!valor.variaveis[i] && <option value="">Escolha</option>}
                  {Object.entries(VARIAVEIS).map(([k, nome]) => <option key={k} value={k}>{nome}</option>)}
                </select>
              </Campo>
            ))}
          </div>
        </div>
      )}
      {avisos.map((a) => <p key={a} role="status" className={AVISO}>{a}</p>)}
      {m?.cabecalho === "IMAGE" && (
        <div className="flex flex-wrap items-center gap-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- endereço do armazenamento, tamanho qualquer */}
          {valor.imagemUrl && <img src={valor.imagemUrl} alt="Imagem escolhida" className="size-16 rounded-mesa object-cover" />}
          <p className="min-w-0 flex-1 text-[14.5px] text-texto-suave">{valor.imagemUrl ? "Vai no topo da mensagem." : "Este modelo leva uma imagem no topo (JPG ou PNG, até 5 MB)."}</p>
          <SubirImagem arquivo={arquivo} aoEscolher={subir}>{valor.imagemUrl ? "Trocar imagem" : "Escolher imagem"}</SubirImagem>
        </div>
      )}
    </div>
  );
}

function SubirImagem({ arquivo, aoEscolher, children }: { arquivo: React.RefObject<HTMLInputElement | null>; aoEscolher: (f: File | undefined) => Promise<void>; children: React.ReactNode }) {
  const [subindo, setSubindo] = useState(false);
  return (
    <>
      <input ref={arquivo} type="file" accept="image/jpeg,image/png" aria-label="Imagem da mensagem" className="hidden" onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        setSubindo(true);
        try { await aoEscolher(f); } finally { setSubindo(false); }
      }} />
      <button type="button" disabled={subindo} aria-busy={subindo || undefined} onClick={() => arquivo.current?.click()} className="btn-mini">{subindo ? "Enviando a imagem" : children}</button>
    </>
  );
}

/** Como a mensagem chega no celular, com dados de exemplo. */
export function Previa({ modelo, valor, cupom }: { modelo: ModeloWpp | undefined; valor: EscolhaModelo; cupom: string | null }) {
  if (!modelo) return <p className="text-[14.5px] text-texto-suave">Escolha o modelo para ver a mensagem.</p>;
  const texto = modelo.corpo.replace(/\{\{(\d+)\}\}/g, (_, n) => {
    const k = valor.variaveis[Number(n) - 1] as Variavel | undefined;
    // Sem cupom escolhido o envio manda "-": a prévia mostra igual.
    return k === "cupom" ? cupom || "-" : k ? EXEMPLO[k] : `{{${n}}}`;
  });
  return <Balao texto={texto} rodape={modelo.rodape} botoes={modelo.botoes} imagem={modelo.cabecalho === "IMAGE" ? valor.imagemUrl : null} />;
}

/** Manda a mensagem só para um número, para ver como chega. */
export function TestarNoCelular({ valor, cupom }: { valor: EscolhaModelo; cupom: string | null }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <button type="button" disabled={!valor.modelo} onClick={() => setAberta(true)} className="btn-mini">Testar no meu WhatsApp</button>
      {aberta && (
        <JanelaForm titulo="Testar no meu WhatsApp" salvar="Mandar o teste" onFechar={() => setAberta(false)}
          acao={(fd) => enviarTeste({ telefone: String(fd.get("telefone") ?? ""), modelo: valor.modelo, idioma: valor.idioma, variaveis: valor.variaveis, cupom, imagemUrl: valor.imagemUrl })}
          aoSalvar={() => { setAberta(false); void avisar("Teste enviado.", "Confira no seu WhatsApp."); }}>
          <Campo rotulo="Seu WhatsApp com DDD" dica="Vai só para este número e custa uma mensagem."><input name="telefone" required type="tel" autoComplete="off" className="campo w-full" /></Campo>
        </JanelaForm>
      )}
    </>
  );
}

// O que a campanha faz quando o cliente toca no botão do modelo.
// Texto null = ainda o texto sugerido (acompanha a troca do cupom).
export type ConversaBotao = { responder: boolean; resposta: string | null; lembrar: boolean; lembrete: string | null; horas: string };
export const CONVERSA_PADRAO: ConversaBotao = { responder: true, resposta: null, lembrar: true, lembrete: null, horas: "20" };
export const textoResposta = (v: ConversaBotao, cupom: string | null) => v.resposta ?? sugestaoResposta(!!cupom);
export const textoLembrete = (v: ConversaBotao, cupom: string | null) => v.lembrete ?? sugestaoLembrete(!!cupom);
export const comoChega = (texto: string, cupom: string | null) => textoDoBotao(texto, { nome: "Ana", cupom, link: EXEMPLO_LINK });

export function BotaoResposta({ botao, cupom, valor, onChange }: { botao: string; cupom: string | null; valor: ConversaBotao; onChange: (v: ConversaBotao) => void }) {
  const resposta = textoResposta(valor, cupom), lembrete = textoLembrete(valor, cupom), semCupom = <p role="status" className={AVISO}>O texto usa {"{cupom}"}, mas a campanha está sem cupom. Escolha o cupom ali em cima ou tire o {"{cupom}"} do texto.</p>;
  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13.5px] font-semibold text-texto-suave">Quando a pessoa tocar em “{botao}”</p>
        <Explicacao botao="Como funciona" titulo="Quando a pessoa toca no botão" className="btn-mini">
          <p>O toque abre 24 horas de conversa. Nesse tempo o sistema pode mandar texto livre, sem pagar outra mensagem de promoção.</p>
          <p>Use {"{nome}"}, {"{cupom}"} e {"{link}"} no texto: são trocados na hora.</p>
          <p>O lembrete sai uma vez só por pessoa, dentro do horário dos automáticos. Não vai para quem já pediu, para quem respondeu SAIR, nem se o cupom já venceu.</p>
          <p>Se o cupom já tiver vencido ou esgotado quando a pessoa tocar, ela recebe um aviso de que o cupom encerrou, com o link do cardápio.</p>
        </Explicacao>
      </div>
      <ChaveForm rotulo="Responder sozinho" ligado={valor.responder} aoMudar={(responder) => onChange({ ...valor, responder })} />
      {valor.responder && <Campo rotulo="Resposta na hora"><textarea value={resposta} onChange={(e) => onChange({ ...valor, resposta: e.target.value })} rows={4} maxLength={1000} className="campo w-full" /></Campo>}
      {valor.responder && usaCupomSemCupom(resposta, cupom) && semCupom}
      <ChaveForm rotulo="Lembrar quem tocou e não pediu" ligado={valor.lembrar} aoMudar={(lembrar) => onChange({ ...valor, lembrar })} />
      {valor.lembrar && <>
        <Campo rotulo="Depois de quantas horas" dica="De 1 a 23: depois de 24 horas a conversa fecha." className="max-w-[230px]"><input value={valor.horas} onChange={(e) => onChange({ ...valor, horas: e.target.value.replace(/\D/g, "").slice(0, 2) })} inputMode="numeric" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>
        <Campo rotulo="Lembrete"><textarea value={lembrete} onChange={(e) => onChange({ ...valor, lembrete: e.target.value })} rows={4} maxLength={1000} className="campo w-full" /></Campo>
        {usaCupomSemCupom(lembrete, cupom) && semCupom}
      </>}
    </div>
  );
}
