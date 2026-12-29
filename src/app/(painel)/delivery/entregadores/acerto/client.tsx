"use client";

// Acerto dos entregadores (dez/2026): o dia numa lista e, ao lado, a conta de quem
// foi escolhido. Registrar grava o acerto, que aparece em "Meus ganhos" no app dele.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChaveForm } from "@/components/chave";
import { Enviar } from "@/components/enviar";
import { FormSalvar } from "@/components/form-salvar";
import { Icone } from "@/components/icone";
import { PainelAoLado } from "@/components/painel-ao-lado";
import { Bloco, CabecaPainel, Dado, Explicacao, linhaDaLista, NOME_DA_LINHA, Numeros, pilulaNaLinha } from "@/components/painel-pecas";
import { Campo } from "@/components/pecas";
import { campoDinheiro, dinheiroOuZero } from "@/lib/dinheiro";
import { comoForam, turnosEmTexto } from "@/lib/entregadores-tela";
import { moedaBR } from "@/lib/format";
import { registrarAcertoEntregador } from "../../actions";

type Recebido = { dinheiro: number; cartao: number; pix: number };
export type LinhaAcerto = {
  id: string; nome: string; almoco: boolean; noite: boolean; gratis: number; cobradas: number;
  gratisNoFixo: { almoco: number; cobertas: number } | null;
  /** O que falta pagar; null = dia acertado. */
  pagar: { qtd: number; teles: number; fixo: number; recebido: Recebido } | null;
  feito: { total: number; qtd: number; teles: number; fixo: number; acrescimo: number; doCaixa: boolean; recebido: Recebido } | null;
  entregas: { id: string; numero: number | null; gratis: boolean; ganha: number; forma: string | null; valor: number | null }[];
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const GRADE = "grid items-center gap-x-3.5 gap-y-1 grid-cols-[minmax(0,1fr)_auto] @[720px]:grid-cols-[minmax(0,1.2fr)_70px_minmax(0,1fr)_120px_120px]";
const falta = (l: LinhaAcerto) => (l.pagar ? r2(l.pagar.teles + l.pagar.fixo) : 0);
const outroDia = (iso: string, n: number) => { const [a, m, d] = iso.split("-").map(Number); return new Date(Date.UTC(a, m - 1, d + n)).toISOString().slice(0, 10); };
const porExtenso = (iso: string) => { const [a, m, d] = iso.split("-").map(Number); const t = new Date(Date.UTC(a, m - 1, d)).toLocaleDateString("pt-BR", { timeZone: "UTC", weekday: "long", day: "2-digit", month: "2-digit" }); return t[0].toUpperCase() + t.slice(1); };
const pessoas = (n: number) => `${n} ${n === 1 ? "entregador" : "entregadores"}`;

export function AcertoClient({ linhas, data, hoje }: { linhas: LinhaAcerto[]; data: string; hoje: string }) {
  const router = useRouter();
  const [aberto, setAberto] = useState<string | null>(null);
  const escolhido = linhas.find((l) => l.id === aberto) ?? null, devendo = linhas.filter((l) => l.pagar), pagos = linhas.filter((l) => l.feito);
  const totalFalta = r2(devendo.reduce((s, l) => s + falta(l), 0)), totalPago = r2(pagos.reduce((s, l) => s + l.feito!.total, 0)), entregas = linhas.reduce((s, l) => s + l.entregas.length, 0);
  const vai = (d: string) => `/delivery/entregadores/acerto${d === hoje ? "" : `?data=${d}`}`;

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0"><h1 className="titulo-pagina">Acerto dos entregadores</h1><p className="mt-0.5 text-[15px] text-texto-suave">{porExtenso(data)}{data === hoje ? ", hoje" : ""}</p></div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href={vai(outroDia(data, -1))} aria-label="Dia anterior" className="btn-icone"><Icone nome="voltar" tamanho={18} /></Link>
          <input type="date" aria-label="Dia do acerto" value={data} max={hoje} onChange={(e) => { if (/^20\d{2}-\d{2}-\d{2}$/.test(e.target.value)) router.push(vai(e.target.value)); }} className="campo" />
          {data < hoje && <><Link href={vai(outroDia(data, 1))} aria-label="Dia seguinte" className="btn-icone"><Icone nome="seguir" tamanho={18} /></Link><Link href={vai(hoje)} className="btn-mini">Hoje</Link></>}
          <Explicacao botao="Como é feita a conta" className="btn-mini">
            <p><b>Fixo:</b> o valor do turno marcado no entregador. É almoço se entregou antes das 15h, e noite depois disso. Tele fora do turno dele paga só a área.</p>
            <p><b>Teles:</b> o valor da área de cada entrega. No almoço, para quem tem a regra dos fixos, as primeiras teles grátis já estão no fixo e as seguintes pagam o valor combinado. Tele cobrada paga a área e não entra nessa conta.</p>
            <p><b>O que recebeu:</b> o que ele trouxe da rua. Confira com o caixa antes de acertar.</p>
            <p><b>Paguei com dinheiro do caixa:</b> ligado, o acerto já lança a saída no caixa aberto e a despesa em Entregadores Delivery. Não precisa fazer a sangria.</p>
            <p>O dia vai das 6h da manhã até as 6h do dia seguinte.</p>
          </Explicacao>
        </div>
      </div>

      {linhas.length === 0 ? <p className="cartao p-10 text-center text-texto-suave">Nenhuma entrega concluída nesse dia.</p> : (
        <>
          <Numeros itens={[
            { nome: "Entregas do dia", valor: String(entregas), sobre: pessoas(linhas.length) },
            { nome: "Falta pagar", valor: moedaBR(totalFalta), sobre: devendo.length ? pessoas(devendo.length) : "Tudo acertado", destaque: true },
            { nome: "Já pago", valor: moedaBR(totalPago), sobre: pagos.length ? pessoas(pagos.length) : undefined },
            { nome: "Total do dia", valor: moedaBR(r2(totalFalta + totalPago)) },
          ]} />
          <div className="flex gap-4">
            <div className="@container min-w-0 flex-1">
              <div className="cartao p-2">
                <div aria-hidden className={`${GRADE} rotulo hidden px-3 pb-2 pt-2 @[720px]:grid`}><span>Entregador</span><span className="text-right">Teles</span><span>Como foram</span><span className="text-right">A pagar</span><span /></div>
                <ul>
                  {linhas.map((l) => {
                    const este = aberto === l.id, turno = turnosEmTexto(l.almoco, l.noite);
                    return (
                      <li key={l.id} className={`${GRADE} relative min-h-[64px] px-3 py-2.5 ${linhaDaLista(este)} ${este ? "" : "hover:bg-superficie-suave"}`}>
                        <span className="min-w-0">
                          <button type="button" aria-expanded={este} onClick={() => setAberto(este ? null : l.id)} className={NOME_DA_LINHA}>{l.nome}</button>
                          <span className="block text-[13.5px] text-texto-suave">{turno}<span className="@[720px]:hidden">{turno ? ", " : ""}{l.entregas.length} {l.entregas.length === 1 ? "tele" : "teles"}</span></span>
                        </span>
                        <b className="text-right font-numero text-[15.5px] font-semibold text-texto @max-[720px]:hidden">{l.entregas.length}</b>
                        <span className="text-[14.5px] text-texto-suave @max-[720px]:hidden">{comoForam(l.gratis, l.cobradas)}</span>
                        <span className="text-right"><b className="font-numero text-[15.5px] font-semibold text-texto">{moedaBR(l.pagar ? falta(l) : l.feito!.total)}</b>{l.pagar && l.feito && <span className="block text-[13.5px] text-texto-suave">já pago {moedaBR(l.feito.total)}</span>}</span>
                        <span className="text-right @max-[720px]:col-start-2">{l.pagar ? <span className={`pilula ${pilulaNaLinha(este)}`}>Falta pagar</span> : <span className="pilula pilula-ok">Acertado</span>}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
            {escolhido && <PainelAcerto key={`${escolhido.id}${escolhido.feito?.total ?? ""}`} l={escolhido} data={data} aoFechar={() => setAberto(null)} />}
          </div>
        </>
      )}
    </div>
  );
}

function PainelAcerto({ l, data, aoFechar }: { l: LinhaAcerto; data: string; aoFechar: () => void }) {
  const p = l.pagar, f = l.feito, quais = p?.recebido ?? f!.recebido;
  const [fixo, setFixo] = useState(campoDinheiro(p?.fixo ?? 0)), [mais, setMais] = useState(""), [ver, setVer] = useState(false);
  const total = r2((p?.teles ?? 0) + Math.max(0, dinheiroOuZero(fixo)) + Math.max(0, dinheiroOuZero(mais)));
  return (
    <PainelAoLado rotuladoPor="titulo-acerto" aoFechar={aoFechar}>
      <CabecaPainel id="titulo-acerto" titulo={l.nome} sobre={[turnosEmTexto(l.almoco, l.noite), porExtenso(data).toLowerCase()].filter(Boolean).join(" de ")} aoFechar={aoFechar} />
      <FormSalvar acao={registrarAcertoEntregador} className="flex min-h-0 flex-1 flex-col">
        <div className="min-h-0 flex-1 overflow-y-auto">
          {f && (
            <Bloco titulo="Já acertado">
              <Dado nome={`${f.qtd} ${f.qtd === 1 ? "tele" : "teles"}`}>{moedaBR(f.teles)}</Dado>
              <Dado nome="Fixo">{moedaBR(f.fixo)}</Dado>
              {f.acrescimo > 0 && <Dado nome="Acréscimo">{moedaBR(f.acrescimo)}</Dado>}
              <Dado nome="Pago" grande={!p}>{moedaBR(f.total)}</Dado>
              {f.doCaixa && <p className="text-[13.5px] text-texto-suave">Saiu do dinheiro do caixa.</p>}
            </Bloco>
          )}
          {p && (
            <Bloco titulo={f ? "Entregas depois do acerto" : undefined}>
              <Dado nome={`${p.qtd} ${p.qtd === 1 ? "tele" : "teles"}`}>{moedaBR(p.teles)}</Dado>
              {!f && l.gratisNoFixo && <p className="pb-1 text-[13.5px] text-texto-suave">{l.gratisNoFixo.almoco} grátis no almoço, {l.gratisNoFixo.cobertas} já no fixo</p>}
              <Dado nome="Fixo">{moedaBR(Math.max(0, dinheiroOuZero(fixo)))}</Dado>
              {dinheiroOuZero(mais) > 0 && <Dado nome="Acréscimo">{moedaBR(dinheiroOuZero(mais))}</Dado>}
              <div className="mt-2 border-t border-borda pt-2"><Dado nome="A pagar" grande>{moedaBR(total)}</Dado></div>
            </Bloco>
          )}
          <Bloco titulo="O que recebeu dos clientes">
            <Dado nome="Trouxe em dinheiro">{moedaBR(quais.dinheiro)}</Dado>
            <Dado nome="Cartão na entrega">{moedaBR(quais.cartao)}</Dado>
            <Dado nome="Pix na entrega">{moedaBR(quais.pix)}</Dado>
          </Bloco>
          {p && (
            <Bloco>
              {Object.entries({ entregador_id: l.id, data, teles_qtd: p.qtd, teles_valor: p.teles, recebido_dinheiro: p.recebido.dinheiro, recebido_cartao: p.recebido.cartao, recebido_pix: p.recebido.pix, ...(f ? { somar: "1", ja_total: f.total } : {}) }).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
              <div className="grid grid-cols-2 gap-2.5">
                <Campo rotulo="Fixo"><input name="fixo" value={fixo} onChange={(e) => setFixo(e.target.value)} inputMode="decimal" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>
                <Campo rotulo="Acréscimo"><input name="acrescimo" value={mais} onChange={(e) => setMais(e.target.value)} inputMode="decimal" placeholder="0,00" autoComplete="off" className="campo w-full text-right font-numero" /></Campo>
              </div>
              <Campo rotulo="Observação" className="mt-2.5"><input name="obs" placeholder="Se precisar" autoComplete="off" className="campo w-full" /></Campo>
              <div className="mt-3"><PagoDoCaixa /></div>
            </Bloco>
          )}
          <Bloco>
            <button type="button" aria-expanded={ver} onClick={() => setVer(!ver)} className="btn-mini w-full">{ver ? "Esconder" : "Ver"} {l.entregas.length === 1 ? "a entrega" : `as ${l.entregas.length} entregas`}<Icone nome={ver ? "subir" : "descer"} tamanho={16} /></button>
            {ver && (
              <ul className="mt-2 text-[14.5px]">
                {l.entregas.map((x) => (
                  <li key={x.id} className="flex items-baseline justify-between gap-3 border-t border-borda py-2 first:border-t-0">
                    <span className="min-w-0"><b className="font-semibold text-texto">Pedido {x.numero ?? "sem número"}</b><span className="block text-[13.5px] text-texto-suave">{x.gratis ? "Grátis" : "Cobrada"}, {x.forma ? `${x.forma}${x.valor ? ` ${moedaBR(x.valor)}` : ""}` : "sem forma marcada"}</span></span>
                    <span className="shrink-0 font-numero font-semibold text-texto">{moedaBR(x.ganha)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Bloco>
        </div>
        {p && <div className="border-t border-borda px-5 py-3.5"><Enviar className="btn-principal w-full">{f ? "Acertar o que falta:" : "Registrar acerto de"} {moedaBR(total)}</Enviar></div>}
      </FormSalvar>
    </PainelAoLado>
  );
}

/** Ligada de saída, como sempre foi: o acerto tira o valor do caixa aberto. */
function PagoDoCaixa() {
  const [on, setOn] = useState(true);
  return <>{on && <input type="hidden" name="pago_caixa" value="1" />}<ChaveForm ligado={on} aoMudar={setOn} rotulo="Paguei com dinheiro do caixa" detalhe={on ? "Já lança a saída no caixa aberto e a despesa." : "Não mexe no caixa."} /></>;
}
