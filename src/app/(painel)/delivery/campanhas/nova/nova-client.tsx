"use client";

// Nova campanha em quatro passos (dez/2026). À direita, sempre à vista: para quantos
// clientes vai, quanto custa e como a mensagem chega no celular.
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { Bloco, Cartao, Dado, Escolha } from "@/components/painel-pecas";
import { Campo } from "@/components/pecas";
import { useSairSemSalvar } from "@/components/usar-sair-sem-salvar";
import { diasEmTexto, faixaDeHora, faltaNoPasso, PASSOS, plural, previsao, publicoEmTexto } from "@/lib/campanhas-tela";
import { descontoDoCupom, validadeDoCupom, type Cupom } from "@/lib/cupons-tela";
import { moedaBR } from "@/lib/format";
import type { ModeloWpp } from "@/lib/whatsapp";
import type { TipoPublico } from "@/lib/whatsapp-catalogo";
import { botoesDeResposta, usaCupomSemCupom } from "@/lib/wpp-botao";
import { contarPublico, criarCampanha } from "../actions";
import { Balao } from "../balao";
import { BotaoResposta, comoChega, CONVERSA_PADRAO, EscolherModelo, modeloEscolhido, Previa, TestarNoCelular, textoLembrete, textoResposta, type ConversaBotao, type EscolhaModelo } from "../mensagem";

const SEMANA = [[1, "Seg"], [2, "Ter"], [3, "Qua"], [4, "Qui"], [5, "Sex"], [6, "Sáb"], [0, "Dom"]] as const;
const GENTE: [TipoPublico, string][] = [["todos", "Todos com WhatsApp"], ["recentes", "Compraram há pouco"], ["inativos", "Não compram há um tempo"], ["frequentes", "Compram sempre"], ["nunca", "Nunca compraram"], ["cashback", "Têm saldo de cashback"]];
const soNumero = (v: string) => v.replace(/\D/g, "").slice(0, 6);

export function NovaCampanha({ modelos, cupons, hoje, limiteDia, precoMarketing, precoUtilidade, avisoModelos, avisoCupons }: {
  modelos: ModeloWpp[]; cupons: Cupom[]; hoje: string; limiteDia: number; precoMarketing: number | null; precoUtilidade: number | null; avisoModelos: React.ReactNode; avisoCupons: React.ReactNode;
}) {
  const router = useRouter(), passos = useRef<HTMLElement>(null);
  const [passo, setPasso] = useState(0), [visto, setVisto] = useState(0), [recado, setRecado] = useState<string | null>(null), [salva, setSalva] = useState(false);
  const [nome, setNome] = useState(""), [tipo, setTipo] = useState<TipoPublico>("todos"), [diasPub, setDiasPub] = useState("30"), [minPub, setMinPub] = useState("3"), [teto, setTeto] = useState("");
  const [semana, setSemana] = useState<number[]>([1, 2, 3, 4, 5, 6]), [horaIni, setHoraIni] = useState("10:00"), [horaFim, setHoraFim] = useState("19:00");
  const [cupom, setCupom] = useState<string | null>(null), [msg, setMsg] = useState<EscolhaModelo>({ modelo: "", idioma: "pt_BR", variaveis: [], imagemUrl: null }), [conversa, setConversa] = useState<ConversaBotao>(CONVERSA_PADRAO);
  useSairSemSalvar(!salva && !!(nome.trim() || msg.modelo), "Nova campanha");

  const modelo = modeloEscolhido(modelos, msg), botoes = botoesDeResposta(modelo?.botoes), escolhido = cupons.find((c) => c.codigo === cupom);
  const resposta = botoes.length && conversa.responder ? textoResposta(conversa, cupom) : null, lembrete = botoes.length && conversa.lembrar ? textoLembrete(conversa, cupom) : null;
  const publico = { tipo, dias: tipo === "recentes" || tipo === "inativos" ? Number(diasPub) : null, min: tipo === "frequentes" ? Number(minPub) : null };
  const rascunho = { nome, tipo, dias: diasPub, min: minPub, modelo: modelo?.nome ?? "", pedeImagem: modelo?.cabecalho === "IMAGE", imagemUrl: msg.imagemUrl, cupomFaltando: usaCupomSemCupom(resposta, cupom) || usaCupomSemCupom(lembrete, cupom), horasLembrete: lembrete ? conversa.horas : null, diasSemana: semana, horaIni, horaFim, teto };
  const falta = (p: number) => faltaNoPasso(p, rascunho);

  // O passo novo começa do alto: o botão Continuar fica no pé de um passo comprido.
  useEffect(() => { if ((passos.current?.getBoundingClientRect().top ?? 0) < 0) passos.current?.scrollIntoView(); }, [passo]);

  // Conta os clientes sozinho, meio segundo depois da última mudança.
  const chave = faltaNoPasso(0, { ...rascunho, nome: "ok" }) ? null : JSON.stringify(publico), [conta, setConta] = useState<{ chave: string; n: number | null } | null>(null), [vez, setVez] = useState(0);
  useEffect(() => {
    if (!chave) return;
    let valendo = true;
    const t = setTimeout(async () => {
      const p = JSON.parse(chave) as typeof publico, n = await contarPublico(p.tipo, p.dias, p.min).catch(() => null);
      if (valendo) setConta({ chave, n });
    }, 500);
    return () => { valendo = false; clearTimeout(t); };
  }, [chave, vez]);
  const contando = conta?.chave !== chave, clientes = contando ? null : conta!.n;
  const preco = modelo?.categoria === "UTILITY" ? precoUtilidade : precoMarketing, prev = previsao(clientes, Number(teto) > 0 ? Number(teto) : null, limiteDia, preco);

  function ir(p: number) {
    // Para a frente, só com os passos de antes completos.
    const trava = p > passo ? [0, 1, 2].find((x) => x < p && falta(x)) : undefined;
    setRecado(trava === undefined ? null : falta(trava));
    setPasso(trava ?? p);
    setVisto(Math.max(visto, trava ?? p));
  }
  async function salvar(lancar: boolean) {
    const trava = [0, 1, 2].find((p) => falta(p));
    if (trava !== undefined) { setPasso(trava); setRecado(falta(trava)); return; }
    const r = await gravar(() => criarCampanha({
      nome, publico, dias: semana, horaIni, horaFim, cupom, maxEnvios: teto.trim() ? Number(teto) : null,
      modelo: msg.modelo, idioma: msg.idioma, variaveis: msg.variaveis, imagemUrl: msg.imagemUrl,
      respostaTexto: resposta, lembreteTexto: lembrete, lembreteHoras: Number(conversa.horas),
    }, lancar));
    if (r) { setSalva(true); router.push(`/delivery/campanhas/${r.id}`); }
  }
  const muda = <T,>(f: (v: T) => void) => (v: T) => { setRecado(null); f(v); };
  const mudar = (p: number) => <button type="button" onClick={() => ir(p)} className="btn-mini" aria-label={`Mudar ${PASSOS[p]}`}>Mudar</button>;
  const custo = prev?.custo != null ? moedaBR(prev.custo) : null;

  return (
    <div className="pagina">
      <Link href="/delivery/campanhas" className="btn-mini mb-3"><Icone nome="voltar" tamanho={16} /> Campanhas</Link>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="titulo-pagina mr-auto">Nova campanha</h1>
        <BotaoAcao aoClicar={() => salvar(false)} className="btn-secundario max-sm:w-full">Guardar rascunho</BotaoAcao>
      </div>
      {avisoModelos}
      <nav ref={passos} aria-label="Passos" className="mb-4 scroll-mt-20 grid grid-cols-2 gap-2 min-[900px]:grid-cols-4">
        {PASSOS.map((p, i) => {
          const aqui = i === passo, feito = !aqui && i < visto && !falta(i);
          return (
            <button key={p} type="button" aria-current={aqui ? "step" : undefined} onClick={() => ir(i)} className={`flex min-h-[52px] items-center gap-2.5 rounded-controle px-3.5 text-left text-[15px] font-semibold ${aqui ? "bg-painel-foco-fundo text-painel-foco-texto" : "bg-painel-cartao text-texto shadow-[var(--sombra-controle)] hover:bg-superficie-suave"}`}>
              <span aria-hidden className={`flex size-6 shrink-0 items-center justify-center rounded-full font-numero text-[13.5px] font-bold ${aqui ? "bg-primaria text-marca-sobre-primaria" : feito ? "bg-ok-fundo text-ok-texto" : "bg-superficie-suave text-texto-suave"}`}>{feito ? <Icone nome="ok" tamanho={14} /> : i + 1}</span>{p}
            </button>
          );
        })}
      </nav>

      <div className="grid items-start gap-4 min-[1100px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Cartao titulo={PASSOS[passo]} pe={<>
          {recado && <p role="alert" className="mr-auto text-[14.5px] font-semibold text-urgente-texto">{recado}</p>}
          {passo > 0 && <button type="button" onClick={() => ir(passo - 1)} className="btn-secundario">Voltar</button>}
          {passo < 3 ? <button type="button" onClick={() => ir(passo + 1)} className="btn-principal">Continuar</button> : <BotaoAcao aoClicar={() => salvar(true)} className="btn-principal">Lançar campanha</BotaoAcao>}
        </>}>
          {passo === 0 && <Bloco className="grid gap-4">
            <Campo rotulo="Nome da campanha" dica="Só para você achar depois. O cliente não vê."><input value={nome} onChange={(e) => muda(setNome)(e.target.value)} maxLength={80} placeholder="Exemplo: Quarta da pizza grande" autoComplete="off" className="campo w-full" /></Campo>
            <div>
              <p className="mb-1.5 text-[13.5px] font-semibold text-texto-suave">Quem recebe</p>
              <div role="group" aria-label="Quem recebe" className="flex flex-wrap gap-2">{GENTE.map(([t, n]) => <Escolha key={t} ligado={tipo === t} aoTocar={() => muda(setTipo)(t)}>{n}</Escolha>)}</div>
            </div>
            {(tipo === "recentes" || tipo === "inativos") && <Campo rotulo={tipo === "recentes" ? "Compraram nos últimos quantos dias" : "Não compram há mais de quantos dias"} className="max-w-[300px]"><input value={diasPub} onChange={(e) => muda(setDiasPub)(soNumero(e.target.value))} inputMode="numeric" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>}
            {tipo === "frequentes" && <Campo rotulo="Já compraram pelo menos quantas vezes" className="max-w-[300px]"><input value={minPub} onChange={(e) => muda(setMinPub)(soNumero(e.target.value))} inputMode="numeric" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>}
            <p className="rounded-controle bg-superficie-suave px-3.5 py-3 text-[14.5px] text-texto">Quem respondeu SAIR ou marcou que não quer promoções fica de fora sozinho.</p>
          </Bloco>}

          {passo === 1 && <>
            <Bloco className="grid gap-3.5">
              <Campo rotulo="Cupom" dica={escolhido ? "O link da mensagem já abre com este cupom." : undefined}>
                <select value={cupom ?? ""} onChange={(e) => muda(setCupom)(e.target.value || null)} className="campo w-full">
                  <option value="">Sem cupom</option>
                  {cupons.map((c) => <option key={c.id} value={c.codigo}>{c.codigo}, {descontoDoCupom(c)}, {validadeDoCupom(c, hoje).toLowerCase()}</option>)}
                </select>
              </Campo>
              {avisoCupons}
              <EscolherModelo modelos={modelos} valor={msg} onChange={muda(setMsg)} cupom={cupom} />
            </Bloco>
            {modelo && <Bloco>{botoes.length > 0 ? <BotaoResposta botao={botoes[0]} cupom={cupom} valor={conversa} onChange={muda(setConversa)} />
              : <p className="text-[14.5px] text-texto-suave">Este modelo não tem botão de resposta. Com um botão, como “Quero meu cupom”, a campanha responde sozinha quando o cliente toca e pode mandar um lembrete. Crie um em <Link href="/delivery/whatsapp" className="link">Modelos e limites</Link>.</p>}</Bloco>}
          </>}

          {passo === 2 && <Bloco className="grid gap-4">
            <div>
              <p className="mb-1.5 text-[13.5px] font-semibold text-texto-suave">Dias em que pode sair</p>
              <div role="group" aria-label="Dias em que pode sair" className="flex flex-wrap gap-2">{SEMANA.map(([d, n]) => <Escolha key={d} ligado={semana.includes(d)} aoTocar={() => muda(setSemana)(semana.includes(d) ? semana.filter((x) => x !== d) : [...semana, d])}>{n}</Escolha>)}</div>
            </div>
            <div>
              <div className="grid max-w-[420px] grid-cols-2 gap-2.5">
                <Campo rotulo="Das"><input type="time" value={horaIni} onChange={(e) => muda(setHoraIni)(e.target.value)} className="campo w-full" /></Campo>
                <Campo rotulo="Até as"><input type="time" value={horaFim} onChange={(e) => muda(setHoraFim)(e.target.value)} className="campo w-full" /></Campo>
              </div>
              <p className="mt-1.5 text-[13.5px] text-texto-suave">Horário de Brasília. Fora dele, a campanha espera o próximo dia marcado.</p>
            </div>
            <Campo rotulo="Parar depois de quantas mensagens" className="max-w-[420px]" dica={Number(teto) > 0 ? "As que não chegarem também contam. Quem sobrar fica guardado, e dá para aumentar depois na campanha." : "Em branco, vai para todos."}>
              <input value={teto} onChange={(e) => muda(setTeto)(soNumero(e.target.value))} inputMode="numeric" placeholder="Sem limite" autoComplete="off" className="campo w-full text-right font-numero" />
            </Campo>
          </Bloco>}

          {passo === 3 && <>
            <Resumo direita={mudar(0)}><Dado nome="Campanha"><span className="font-sans">{nome}</span></Dado><Dado nome="Para quem"><span className="font-sans">{publicoEmTexto(publico)}</span></Dado></Resumo>
            <Resumo direita={mudar(1)}>
              <Dado nome="Modelo"><span className="font-sans">{msg.modelo}</span></Dado>
              <Dado nome="Cupom"><span className="font-sans">{escolhido ? `${escolhido.codigo}, ${descontoDoCupom(escolhido)}` : "Sem cupom"}</span></Dado>
              {botoes.length > 0 && <Dado nome="Quando tocar no botão"><span className="font-sans">{[resposta && "responde na hora", lembrete && `lembra ${conversa.horas} horas depois`].filter(Boolean).join(" e ") || "não responde"}</span></Dado>}
            </Resumo>
            <Resumo direita={mudar(2)}>
              <Dado nome="Quando"><span className="font-sans">{diasEmTexto(semana)}, {faixaDeHora(horaIni, horaFim)}</span></Dado>
              <Dado nome="Limite"><span className="font-sans">{Number(teto) > 0 ? plural(Number(teto), "mensagem", "mensagens") : "Sem limite"}</span></Dado>
            </Resumo>
            <Bloco><p className="text-[14.5px] text-texto-suave">Depois de lançar, as mensagens começam a sair no próximo horário marcado. Dá para pausar ou cancelar na tela da campanha.</p></Bloco>
          </>}
        </Cartao>

        <div className="grid min-w-0 gap-4">
          <section aria-label="Vai para" aria-live="polite" className="cartao-foco p-5">
            <h2 className="text-[13.5px] font-semibold text-painel-foco-rotulo">Vai para</h2>
            <p className="numero-grande mt-1 text-[34px]">{prev ? plural(prev.saem, "cliente", "clientes") : contando && chave ? "Contando" : "Sem conta"}</p>
            {prev ? <p className="mt-1 text-[15px] leading-normal">
              {prev.saem < clientes! && `De ${plural(clientes!, "cliente", "clientes")} no grupo. `}{prev.dias > 1 && `Leva uns ${prev.dias} dias: saem no máximo ${limiteDia} por dia. `}
              {custo ? `Custo previsto na Meta: ${custo}.` : preco == null ? "O custo aparece quando o preço por mensagem estiver em Modelos e limites." : ""}
            </p> : !contando && chave && <><p className="mt-1 text-[15px]">Não consegui contar os clientes.</p><button type="button" onClick={() => { setConta(null); setVez(vez + 1); }} className="btn-foco mt-3">Contar de novo</button></>}
          </section>
          <Cartao titulo="Como chega no celular" pe={modelo && <TestarNoCelular valor={msg} cupom={cupom} />}>
            <Bloco><Previa modelo={modelo} valor={msg} cupom={cupom} /></Bloco>
            {resposta && <Bloco titulo="Depois do toque no botão"><Balao texto={comoChega(resposta, cupom)} /></Bloco>}
            {lembrete && <Bloco titulo="Lembrete"><Balao texto={comoChega(lembrete, cupom)} /></Bloco>}
          </Cartao>
        </div>
      </div>
    </div>
  );
}

function Resumo({ direita, children }: { direita: React.ReactNode; children: React.ReactNode }) {
  return <Bloco className="flex items-center gap-4"><div className="min-w-0 flex-1">{children}</div>{direita}</Bloco>;
}
