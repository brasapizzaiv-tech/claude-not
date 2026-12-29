"use client";

// As mensagens que saem sozinhas (dez/2026): a lista com o resultado e a chave de
// cada uma e, ao lado, a mensagem da escolhida.
import { useState } from "react";
import { Chave } from "@/components/chave";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Bloco, CabecaPainel, Cartao, Dado, Explicacao, linhaDaLista, NOME_DA_LINHA, usePainelAberto } from "@/components/painel-pecas";
import { Campo } from "@/components/pecas";
import { plural, voltou } from "@/lib/campanhas-tela";
import { descontoDoCupom, NOME_SITUACAO, situacaoDoCupom, type Cupom } from "@/lib/cupons-tela";
import { moedaBR } from "@/lib/format";
import type { ModeloWpp } from "@/lib/whatsapp";
import { GATILHOS, type GatilhoDef } from "@/lib/whatsapp-catalogo";
import { retorno } from "@/lib/wpp-retorno";
import { ligarGatilho, salvarGatilho } from "../campanhas/actions";
import { Balao } from "../campanhas/balao";
import { ListaEnvios, type LinhaDeEnvio } from "../campanhas/envios";
import { EscolherModelo, EXEMPLO_CUPOM, modeloEscolhido, Previa, TestarNoCelular, type EscolhaModelo } from "../campanhas/mensagem";

export type GatilhoSalvo = { ativo: boolean; modelo: string | null; idioma: string; variaveis: string[]; dias: number | null; cupom: string | null; imagem_url: string | null };
export type NumerosGatilho = { enviadas: number; compraram: number; valor: number };

const GRADE = "grid items-center gap-x-3.5 gap-y-1 grid-cols-[minmax(0,1fr)_auto] @[700px]:grid-cols-[minmax(0,1fr)_72px_84px_112px_112px]";
/** Uma frase por gatilho: quando a mensagem sai. */
const QUANDO: Record<string, (dias: number | null) => string> = {
  comprou: () => "Depois de cada compra", primeira_compra: () => "Só na primeira compra", cupom: () => "Pedido feito com cupom", campanha: () => "Pedido pelo link de uma campanha", cashback_ganho: () => "Quando o saldo entra",
  cashback_expira: (d) => `${plural(d ?? 3, "dia", "dias")} antes de vencer`, inativo: (d) => `${plural(d ?? 30, "dia", "dias")} sem comprar`, em_risco: () => "Comprava sempre e está demorando",
  nunca_comprou: (d) => `${plural(d ?? 3, "dia", "dias")} depois do cadastro, sem pedido`, aniversario: (d) => (d ? `${plural(d, "dia", "dias")} antes do aniversário` : "No dia do aniversário"), carrinho_abandonado: () => "Montou o carrinho e não terminou",
};
const quandoSai = (g: GatilhoDef, s?: GatilhoSalvo) => QUANDO[g.chave]?.(s?.dias ?? null) ?? "";

export function Gatilhos({ modelos, salvos, cupons, hoje, numeros, preco, envios }: {
  modelos: ModeloWpp[]; salvos: Record<string, GatilhoSalvo>; cupons: Cupom[]; hoje: string; numeros: Record<string, NumerosGatilho>; preco: number | null; envios: LinhaDeEnvio[];
}) {
  const { aberto, abrir, setSujo } = usePainelAberto("Gatilhos"), [todos, setTodos] = useState(false);
  const escolhido = GATILHOS.find((g) => g.chave === aberto);
  const grupo = (titulo: string, sobre: string, lista: GatilhoDef[]) => (
    <Cartao titulo={titulo} direita={<span className="text-[13.5px] text-texto-suave">{sobre}</span>}>
      <div className="px-2 pb-2">
        <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 @[700px]:grid`}><span>Mensagem</span><span className="text-right">Enviadas</span><span className="text-right">Compraram</span><span className="text-right">Vendas</span><span /></div>
        <ul>
          {lista.map((g) => {
            const s = salvos[g.chave], n = numeros[g.chave], este = aberto === g.chave, ligado = s?.ativo ?? false;
            return (
              <li key={g.chave} className={`${GRADE} relative min-h-[64px] px-3 py-2 ${linhaDaLista(este)} ${este ? "" : "hover:bg-superficie-suave"}`}>
                <span className="min-w-0">
                  <button type="button" aria-expanded={este} onClick={() => abrir(este ? null : g.chave)} className={NOME_DA_LINHA}>{g.titulo}</button>
                  <span className="block text-[13.5px] text-texto-suave">{quandoSai(g, s)}{!s?.modelo && ". Falta escolher a mensagem"}</span>
                  {n && <span className="block text-[13.5px] text-texto-suave @[700px]:hidden">{plural(n.enviadas, "enviada", "enviadas")}, {plural(n.compraram, "comprou", "compraram")}, {moedaBR(n.valor)}</span>}
                </span>
                <span className="text-right font-numero text-[15.5px] font-semibold text-texto @max-[700px]:hidden">{n?.enviadas}</span>
                <span className="text-right font-numero text-[15.5px] font-semibold text-texto @max-[700px]:hidden">{n?.compraram}</span>
                <span className="text-right font-numero text-[15.5px] font-semibold text-texto @max-[700px]:hidden">{n && moedaBR(n.valor)}</span>
                <span className="relative justify-self-end"><Chave ligado={ligado} rotulo={ligado ? "Ligado" : "Desligado"} sobre={g.titulo} disabled={!ligado && !s?.modelo} titulo={!ligado && !s?.modelo ? "Escolha a mensagem primeiro" : undefined} aoMudar={(novo) => ligarGatilho(g.chave, novo)} /></span>
              </li>
            );
          })}
        </ul>
      </div>
    </Cartao>
  );
  return (
    <div className="flex gap-4">
      <div className="@container grid min-w-0 flex-1 content-start gap-4">
        {grupo("Vender de novo", "Mensagem de marketing", GATILHOS.filter((g) => g.marketing))}
        {grupo("Avisar e agradecer", "Mensagem de utilidade", GATILHOS.filter((g) => !g.marketing))}
        <Cartao titulo="Últimos envios" direita={envios.length > 8 && <button type="button" onClick={() => setTodos(!todos)} className="btn-mini">{todos ? "Ver menos" : `Ver os ${envios.length}`}</button>}>
          <ListaEnvios itens={todos ? envios : envios.slice(0, 8)} vazio="Nenhuma mensagem automática saiu ainda." />
        </Cartao>
      </div>
      {escolhido && <PainelGatilho key={escolhido.chave} def={escolhido} salvo={salvos[escolhido.chave]} n={numeros[escolhido.chave]} modelos={modelos} cupons={cupons} hoje={hoje} preco={preco} aoFechar={() => abrir(null)} aoMexer={setSujo} />}
    </div>
  );
}

function PainelGatilho({ def, salvo, n, modelos, cupons, hoje, preco, aoFechar, aoMexer }: {
  def: GatilhoDef; salvo?: GatilhoSalvo; n?: NumerosGatilho; modelos: ModeloWpp[]; cupons: Cupom[]; hoje: string; preco: number | null; aoFechar: () => void; aoMexer: (sujo: boolean) => void;
}) {
  const [msg, setMsg] = useState<EscolhaModelo>({ modelo: salvo?.modelo ?? "", idioma: salvo?.idioma ?? "pt_BR", variaveis: salvo?.variaveis ?? [], imagemUrl: salvo?.imagem_url ?? null });
  const [dias, setDias] = useState(String(salvo?.dias ?? def.dias?.padrao ?? "")), [cupom, setCupom] = useState(salvo?.cupom ?? ""), [gravado, setGravado] = useState(false);
  // No gatilho "Usou cupom" o código que entra no texto é o do pedido.
  const doPedido = def.chave === "cupom", cupomNoTexto = doPedido ? EXEMPLO_CUPOM : cupom || null, ret = n ? retorno(n.enviadas, n.valor, preco) : null;
  const muda = <T,>(f: (v: T) => void) => (v: T) => { setGravado(false); aoMexer(true); f(v); };
  async function salvar() {
    const r = await gravar(() => salvarGatilho({ chave: def.chave, ativo: salvo?.ativo ?? false, modelo: msg.modelo || null, idioma: msg.idioma, variaveis: msg.variaveis, dias: def.dias ? dias : null, cupom: cupom || null, imagemUrl: msg.imagemUrl }));
    if (r) { aoMexer(false); setGravado(true); }
  }
  return (
    <PainelAoLado rotuladoPor="titulo-gatilho" aoFechar={aoFechar}>
      <CabecaPainel id="titulo-gatilho" titulo={def.titulo} sobre={def.descricao} aoFechar={aoFechar} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Bloco className="grid gap-3.5">
          {def.dias && <Campo rotulo={def.dias.rotulo}><input value={dias} onChange={(e) => muda(setDias)(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>}
          <EscolherModelo modelos={modelos} valor={msg} onChange={muda(setMsg)} sugeridas={def.variaveisSugeridas} cupom={cupomNoTexto} />
          {msg.variaveis.includes("cupom") && (
            <Campo rotulo={doPedido ? "Cupom no link, se quiser" : "Cupom"} dica={doPedido ? "No texto entra o cupom que o cliente usou no pedido." : undefined}>
              <select value={cupom} onChange={(e) => muda(setCupom)(e.target.value)} className="campo w-full">
                <option value="">{cupons.length ? (doPedido ? "Sem cupom" : "Escolha o cupom") : "Nenhum cupom ativo"}</option>
                {cupom && !cupons.some((c) => c.codigo === cupom) && <option value={cupom}>{cupom} (desativado)</option>}
                {cupons.map((c) => { const s = situacaoDoCupom(c, hoje); return <option key={c.id} value={c.codigo}>{c.codigo}, {descontoDoCupom(c)}{s === "valendo" ? "" : ` (${NOME_SITUACAO[s].toLowerCase()})`}</option>; })}
              </select>
            </Campo>
          )}
        </Bloco>
        <Bloco titulo="Como chega">
          <Previa modelo={modeloEscolhido(modelos, msg)} valor={msg} cupom={cupomNoTexto} />
          <div className="mt-3 flex flex-wrap gap-2">
            <TestarNoCelular valor={msg} cupom={cupomNoTexto} />
            <Explicacao botao="Texto sugerido" className="btn-mini">
              <p>Um texto para criar o modelo na Meta, na aba Modelos e limites, na categoria {def.marketing ? "marketing" : "utilidade"}:</p>
              <Balao texto={def.exemplo} />
            </Explicacao>
          </div>
        </Bloco>
        {n && <Bloco titulo="Últimos 30 dias">
          <Dado nome="Compraram">{n.compraram} de {n.enviadas}</Dado>
          <Dado nome="Vendas">{moedaBR(n.valor)}</Dado>
          {ret && <><Dado nome="Custo na Meta">{moedaBR(ret.custo)}</Dado>{voltou(ret.porReal) && <Dado nome="Para cada R$ 1,00">{voltou(ret.porReal)}</Dado>}</>}
        </Bloco>}
      </div>
      <div className="flex items-center justify-end gap-3 border-t border-borda px-5 py-3.5">
        {gravado && <span role="status" className="text-sm font-semibold text-ok-texto">Salvo</span>}
        <BotaoAcao aoClicar={salvar} className="btn-principal">Salvar</BotaoAcao>
      </div>
    </PainelAoLado>
  );
}
