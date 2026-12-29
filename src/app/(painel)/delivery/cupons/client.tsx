"use client";

// Cupons de desconto do app (dez/2026): a lista e, ao lado, as regras do escolhido.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ChaveForm } from "@/components/chave";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { FormSalvar } from "@/components/form-salvar";
import { gravar } from "@/components/gravar";
import { Icone } from "@/components/icone";
import { JanelaForm } from "@/components/janela-form";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { CabecaPainel, Escolha, linhaDaLista, NOME_DA_LINHA, usePainelAberto } from "@/components/painel-pecas";
import { Campo, Filtro, Filtros } from "@/components/pecas";
import { campoDinheiro } from "@/lib/dinheiro";
import { descontoDoCupom, NOME_SITUACAO, regraDoCupom, situacaoDoCupom, validadeDoCupom, type Cupom, type SituacaoCupom } from "@/lib/cupons-tela";
import { ativarCupom, criarCupom, excluirCupom, salvarCupom } from "../actions";

const GRADE = "grid items-center gap-x-3.5 gap-y-1 grid-cols-[minmax(0,1fr)_auto] @[760px]:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_150px_92px_104px]";
const PILULA: Record<SituacaoCupom, string> = { valendo: "pilula-ok", vencido: "pilula-urgente", esgotado: "pilula-urgente", desativado: "pilula-neutra" };

export function CuponsClient({ cupons, hoje }: { cupons: Cupom[]; hoje: string }) {
  const router = useRouter();
  const [filtro, setFiltro] = useState<"todos" | SituacaoCupom>("todos"), [novo, setNovo] = useState(false);
  const { aberto, abrir, setSujo } = usePainelAberto("Cupons");
  const de = (s: SituacaoCupom) => cupons.filter((c) => situacaoDoCupom(c, hoje) === s), vistos = filtro === "todos" ? cupons : de(filtro);
  const escolhido = cupons.find((c) => c.id === aberto) ?? null;

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0"><h1 className="titulo-pagina">Cupons</h1><p className="mt-0.5 text-[15px] text-texto-suave">O cliente digita o código no carrinho do app e o desconto entra no pedido.</p></div>
        <button type="button" onClick={() => setNovo(true)} className="btn-principal max-sm:w-full">Novo cupom</button>
      </div>
      <Filtros rotulo="Quais cupons" rola className="mb-3.5">
        <Filtro ativo={filtro === "todos"} contador={cupons.length} aoClicar={() => setFiltro("todos")}>Todos</Filtro>
        {([["valendo", "Valendo"], ["vencido", "Vencidos"], ["esgotado", "Esgotados"], ["desativado", "Desativados"]] as const).map(([s, nome]) => <Filtro key={s} ativo={filtro === s} contador={de(s).length} aoClicar={() => setFiltro(s)}>{nome}</Filtro>)}
      </Filtros>
      <div className="flex gap-4">
        <div className="@container min-w-0 flex-1">
          {vistos.length === 0 ? <p className="cartao p-10 text-center text-texto-suave">{cupons.length ? "Nenhum cupom aqui." : "Nenhum cupom ainda. Toque em Novo cupom para criar o primeiro."}</p> : (
            <div className="cartao p-2">
              <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[760px]:grid`}><span>Cupom</span><span>Regra</span><span>Validade</span><span className="text-right">Usos</span><span /></div>
              <ul>
                {vistos.map((c) => {
                  const este = aberto === c.id, s = situacaoDoCupom(c, hoje), limite = c.max_usos != null ? `de ${c.max_usos}` : "sem limite";
                  return (
                    <li key={c.id} className={`${GRADE} relative min-h-[64px] px-3 py-2.5 ${linhaDaLista(este)} ${este ? "" : "hover:bg-superficie-suave"}`}>
                      <span className="min-w-0">
                        <button type="button" aria-expanded={este} onClick={() => abrir(este ? null : c.id)} className={NOME_DA_LINHA}>{c.codigo}</button>
                        <span className="block text-[13.5px] text-texto-suave">{descontoDoCupom(c)}</span>
                        <span className="block text-[13.5px] text-texto-suave @[760px]:hidden">{regraDoCupom(c)}. {validadeDoCupom(c, hoje)}. {c.usos} {c.usos === 1 ? "uso" : "usos"}, {limite}</span>
                      </span>
                      <span className="text-[14.5px] text-texto-suave @max-[760px]:hidden">{regraDoCupom(c)}</span>
                      <span className={`text-[14.5px] @max-[760px]:hidden ${s === "vencido" ? "font-semibold text-urgente-texto" : "text-texto-suave"}`}>{validadeDoCupom(c, hoje)}</span>
                      <span className="text-right @max-[760px]:hidden"><b className="block font-numero text-[15.5px] font-semibold text-texto">{c.usos}</b><span className="block text-[13.5px] text-texto-suave">{limite}</span></span>
                      <span className="text-right"><span className={`pilula ${PILULA[s]}`}>{NOME_SITUACAO[s]}</span></span>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </div>
        {escolhido && <PainelCupom key={escolhido.id} c={escolhido} hoje={hoje} aoFechar={() => abrir(null)} aoMexer={setSujo} />}
      </div>
      {novo && (
        <JanelaForm titulo="Novo cupom" salvar="Criar cupom" acao={criarCupom} onFechar={() => setNovo(false)} aoSalvar={() => { setNovo(false); setFiltro("todos"); router.refresh(); }}>
          <div className="grid gap-3">
            <Campo rotulo="Código" dica="Só letras e números. Depois de criado, o código não muda."><input name="codigo" required autoComplete="off" autoCapitalize="characters" maxLength={30} placeholder="Exemplo: VOLTA10" className="campo w-full uppercase" /></Campo>
            <CamposCupom />
          </div>
        </JanelaForm>
      )}
    </div>
  );
}

function CamposCupom({ c, aoMexer }: { c?: Cupom; aoMexer?: () => void }) {
  const [tipo, setTipo] = useState(c?.tipo ?? "percent");
  const troca = (t: typeof tipo) => { setTipo(t); aoMexer?.(); };
  return (
    <>
      <div>
        <p className="mb-1 text-xs font-medium text-texto-suave">Desconto</p>
        <div className="flex gap-2">
          <Escolha ligado={tipo === "percent"} aria-label="Em porcentagem" aoTocar={() => troca("percent")}>%</Escolha>
          <Escolha ligado={tipo === "valor"} aria-label="Em reais" aoTocar={() => troca("valor")}>R$</Escolha>
          <input type="hidden" name="tipo" value={tipo} />
          <input name="valor" required aria-label={tipo === "percent" ? "Desconto, em porcentagem do pedido" : "Desconto, em reais"} defaultValue={campoDinheiro(c?.valor)} inputMode="decimal" autoComplete="off" className="campo min-w-0 flex-1 text-right font-numero" />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <Campo rotulo="Pedido mínimo"><input name="minimo" defaultValue={campoDinheiro(c?.minimo)} inputMode="decimal" placeholder="Sem mínimo" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>
        <Campo rotulo="Vale até"><input name="validade" type="date" defaultValue={c?.validade ?? ""} className="campo w-full" /></Campo>
      </div>
      <Campo rotulo="Quantas vezes no total"><input name="max_usos" defaultValue={c?.max_usos ?? ""} inputMode="numeric" placeholder="Sem limite" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>
      <ChaveForm nome="uma_vez_por_cliente" inicial={c?.uma_vez_por_cliente ?? false} rotulo="Uma vez por cliente" />
    </>
  );
}

function PainelCupom({ c, hoje, aoFechar, aoMexer }: { c: Cupom; hoje: string; aoFechar: () => void; aoMexer: (sujo: boolean) => void }) {
  const [salvo, setSalvo] = useState(false), s = situacaoDoCupom(c, hoje), mexeu = () => { setSalvo(false); aoMexer(true); };
  const recado = s === "vencido" ? "Para voltar a valer, escolha uma data nova em “Vale até” e salve. Em branco, vale sem data para acabar."
    : s === "esgotado" ? "Para voltar a valer, aumente “Quantas vezes no total” e salve."
    : s === "desativado" ? "Está desativado: o app não aceita o código." : null;
  async function excluir() {
    if (!(await confirmar(`Excluir o cupom ${c.codigo}?`, { detalhe: "Ele some de vez. Para só parar de valer, use Desativar.", perigo: true, okTexto: "Excluir o cupom" }))) return;
    if (await gravar(() => excluirCupom(c.id))) { aoMexer(false); aoFechar(); }
  }
  return (
    <PainelAoLado rotuladoPor="titulo-cupom" aoFechar={aoFechar}>
      <CabecaPainel id="titulo-cupom" titulo={c.codigo} sobre={descontoDoCupom(c)} aoFechar={aoFechar} />
      <FormSalvar acao={(fd) => salvarCupom(c.id, fd)} aoSalvar={() => { aoMexer(false); setSalvo(true); }} onChange={mexeu} className="flex min-h-0 flex-1 flex-col">
        <div className="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto border-t border-borda px-5 py-4">
          {recado && <p className="rounded-controle bg-urgente-fundo px-3.5 py-3 text-[14.5px] text-urgente-texto">{recado}</p>}
          <CamposCupom c={c} aoMexer={mexeu} />
          <p className="rounded-controle bg-superficie-suave px-3.5 py-3 text-[14.5px] text-texto">{c.usos === 0 ? "Ninguém usou ainda." : `Usado ${c.usos} ${c.usos === 1 ? "vez" : "vezes"} até agora.`}</p>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-borda px-5 py-3.5">
          <span className="flex gap-2"><BotaoAcao aoClicar={() => gravar(() => ativarCupom(c.id, !c.ativo))} className="btn-mini">{c.ativo ? "Desativar" : "Ativar"}</BotaoAcao><BotaoAcao aoClicar={excluir} aria-label={`Excluir o cupom ${c.codigo}`} className="btn-icone btn-perigo"><Icone nome="lixeira" tamanho={17} /></BotaoAcao></span>
          <span className="flex items-center gap-3">{salvo && <span role="status" className="text-sm font-semibold text-ok-texto">Salvo</span>}<Enviar className="btn-principal">Salvar</Enviar></span>
        </div>
      </FormSalvar>
    </PainelAoLado>
  );
}
