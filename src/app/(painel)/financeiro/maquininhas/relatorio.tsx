// Etapa 5 das maquininhas: o relatório do mês no formato do da Sifra e o
// editor das taxas combinadas e dos custos fixos das máquinas.
import { Enviar } from "@/components/enviar";
import { TAXAS_PADRAO, rotuloTaxa, type Fixo, type Relatorio, type Taxas } from "@/lib/maquininhas";
import { salvarTaxasMaquininhas } from "./actions";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const brlNum = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const pct = (n: number) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
const pct1 = (n: number) => `${n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const TABELA = "w-full text-sm [&_td]:py-1.5 [&_td]:pl-3 [&_th]:whitespace-nowrap [&_th]:pl-3 [&_tr>*:first-child]:pl-0";

function Bloco({ rotulo, valor, linha, destaque }: { rotulo: string; valor: string; linha: string; destaque?: boolean }) {
  return (
    <div className={`rounded-cartao p-4 ${destaque ? "bg-destaque" : "bg-superficie-suave"}`}>
      <p className="rotulo">{rotulo}</p>
      <p className="numero-grande mt-1 text-[24px] text-texto">{valor}</p>
      <p className="mt-0.5 text-xs text-texto-suave">{linha}</p>
    </div>
  );
}

export function RelatorioMes({ r, mes }: { r: Relatorio; mes: string }) {
  if (!r.bruto) return null;
  const descontos = r.vendas.reduce((s, v) => s + v.desconto, 0);
  return (
    <section className="mb-4" aria-labelledby="relatorio-titulo">
      <h2 id="relatorio-titulo" className="mb-1 mt-6 font-numero text-xl font-bold text-texto">
        Relatório de {mes}
      </h2>
      <p className="mb-3 max-w-3xl text-sm text-texto-suave">
        No formato do relatório da Sifra: as vendas de cada máquina e bandeira, o que cada uma desconta, as despesas
        adicionais e a taxa média. É a taxa combinada sobre o que passou no sistema; a que de fato cobraram está no quadro
        “Por máquina”, acima.
      </p>
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Bloco destaque rotulo="Valor total de despesas" valor={brl(r.despesas)} linha="taxas, antecipação, aluguel e conectividade" />
        <Bloco rotulo="Taxa média da operação" valor={pct(r.taxaMedia)} linha={`sobre ${brl(r.bruto)} no cartão`} />
        <Bloco rotulo="Valor líquido da operação" valor={brl(r.liquido)} linha="o que sobra depois das despesas" />
      </div>
      <div className="grid gap-4 xl:grid-cols-[1fr_400px]">
        <div className="cartao overflow-x-auto p-4">
          <p className="rotulo mb-2">Vendas por máquina e bandeira</p>
          <table className={`${TABELA} min-w-[640px]`}>
            <thead className="rotulo text-left">
              <tr>
                <th className="py-1.5">Máquina</th>
                <th>Bandeira</th>
                <th>Produto</th>
                <th className="text-right">Valor bruto</th>
                <th className="text-right">Taxa</th>
                <th className="text-right">Desconto</th>
                <th className="text-right">Valor líquido</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-borda">
              {r.vendas.map((v) => (
                <tr key={`${v.maquina}|${v.produto}|${v.bandeira}`}>
                  <td className="font-semibold text-texto">{v.maquina}</td>
                  <td>{v.bandeira}</td>
                  <td className="text-texto-suave">{v.produto}</td>
                  <td className="text-right font-numero">{brlNum(v.bruto)}</td>
                  <td className="text-right font-numero">{pct(v.taxa)}</td>
                  <td className="text-right font-numero">{brlNum(v.desconto)}</td>
                  <td className="text-right font-numero">{brlNum(v.liquido)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-borda font-semibold">
              <tr>
                <td colSpan={3} className="pt-2">
                  Total
                </td>
                <td className="text-right font-numero">{brlNum(r.bruto)}</td>
                <td />
                <td className="text-right font-numero">{brlNum(descontos)}</td>
                <td className="text-right font-numero">{brlNum(r.bruto - descontos)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <div className="flex flex-col gap-4">
          <div className="cartao p-4">
            <p className="rotulo mb-2">Despesas adicionais</p>
            <table className={TABELA}>
              <tbody className="divide-y divide-borda">
                {r.adicionais.map((a) => (
                  <tr key={a.nome}>
                    <td>{a.nome}</td>
                    <td className="text-right font-numero">{brl(a.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="cartao p-4">
            <p className="rotulo mb-2">Taxa média por produto</p>
            <table className={TABELA}>
              <thead className="rotulo text-left">
                <tr>
                  <th className="py-1.5">Produto</th>
                  <th className="text-right">Faturamento</th>
                  <th className="text-right">Despesas</th>
                  <th className="text-right">Taxa</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {r.porProduto.map((p) => (
                  <tr key={p.produto}>
                    <td>
                      {p.produto}
                      <span className="block text-xs text-texto-suave">
                        {pct1(p.parteBruto)} das vendas · {pct1(p.parteDespesas)} das despesas
                      </span>
                    </td>
                    <td className="text-right font-numero">{brl(p.bruto)}</td>
                    <td className="text-right font-numero">{brl(p.despesas)}</td>
                    <td className="text-right font-numero">{p.bruto ? pct((p.despesas / p.bruto) * 100) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-texto-suave">Como no da Sifra, a antecipação e o aluguel das máquinas entram no crédito.</p>
          </div>
          {r.vales.length > 0 && (
            <div className="cartao p-4">
              <p className="rotulo mb-2">Taxa média dos vales</p>
              <table className={TABELA}>
                <thead className="rotulo text-left">
                  <tr>
                    <th className="py-1.5">Empresa</th>
                    <th className="text-right">Valor bruto</th>
                    <th className="text-right">Desconto</th>
                    <th className="text-right">Taxa</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-borda">
                  {r.vales.map((v) => (
                    <tr key={v.maquina}>
                      <td>{v.maquina}</td>
                      <td className="text-right font-numero">{brl(v.bruto)}</td>
                      <td className="text-right font-numero">{brl(v.despesas)}</td>
                      <td className="text-right font-numero">{pct(v.taxa)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

const ERROS: Record<string, string> = {
  taxa: "Alguma taxa ficou fora do normal (use entre 0 e 20%). Confira e salve de novo.",
  fixo: "Toda despesa fixa precisa de nome e valor. Pra tirar uma, apague os dois.",
  gravar: "Não deu pra salvar. Confira a internet e tente de novo.",
};
const virgula = (n: number) => String(n).replace(".", ",");

export function EditorTaxas({ taxas, fixos, mes, salvo, erro }: { taxas: Taxas; fixos: Fixo[]; mes: string; salvo: boolean; erro?: string }) {
  const linhasFixos = [...fixos, { nome: "", valor: 0, vale: false }, { nome: "", valor: 0, vale: false }];
  return (
    <details id="taxas" className="cartao mt-6 p-4" open={salvo || !!erro}>
      <summary className="flex min-h-11 cursor-pointer flex-wrap items-center gap-3">
        <span className="font-semibold text-texto">Taxas combinadas e aluguel das máquinas</span>
        {salvo && <span className="pilula pilula-ok">Salvo</span>}
        {erro && <span className="pilula pilula-urgente">Não salvou</span>}
      </summary>
      <form action={salvarTaxasMaquininhas} className="mt-3">
        <input type="hidden" name="mes" value={mes} />
        {erro && <p className="mb-3 text-sm font-semibold text-urgente-texto">{ERROS[erro] ?? ERROS.gravar}</p>}
        <p className="mb-3 max-w-3xl text-sm text-texto-suave">
          Quando negociar uma taxa nova com a máquina ou com o vale, troque aqui. Vale pra conferência e pro DRE dos meses que
          não têm a taxa real lançada. “Geral” é a taxa das bandeiras que não têm linha própria.
        </p>
        <p className="rotulo mb-2">Taxa por venda (%)</p>
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Object.keys(TAXAS_PADRAO).map((k) => (
            <label key={k} className="block text-sm">
              <span className="mb-1 block text-texto-suave">
                {rotuloTaxa(k)}
                {k.endsWith("|*") ? " · geral" : ""}
              </span>
              <input name={`taxa:${k}`} defaultValue={virgula(taxas.pct[k])} inputMode="decimal" className="campo w-full" />
            </label>
          ))}
          <label className="block text-sm">
            <span className="mb-1 block text-texto-suave">Antecipação do crédito Sicredi</span>
            <input name="taxa:Sicredi|antecipacao" defaultValue={virgula(taxas.antecipacao)} inputMode="decimal" className="campo w-full" />
          </label>
        </div>
        <p className="rotulo mb-2">Despesas fixas por mês (R$)</p>
        <div className="mb-2 overflow-x-auto">
          <table className={`${TABELA} min-w-[520px]`}>
            <thead className="rotulo text-left">
              <tr>
                <th className="py-1.5">Despesa</th>
                <th>Valor</th>
                <th>Tipo</th>
              </tr>
            </thead>
            <tbody>
              {linhasFixos.map((f, i) => (
                <tr key={i}>
                  <td>
                    <input
                      name={`fixo_nome_${i}`}
                      defaultValue={f.nome}
                      placeholder={f.nome ? undefined : "Nova despesa"}
                      aria-label="Nome da despesa"
                      className="campo w-full"
                    />
                  </td>
                  <td>
                    <input
                      name={`fixo_valor_${i}`}
                      defaultValue={f.valor ? virgula(f.valor) : ""}
                      inputMode="decimal"
                      aria-label="Valor por mês"
                      className="campo w-32"
                    />
                  </td>
                  <td>
                    <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                      <input type="checkbox" name={`fixo_vale_${i}`} defaultChecked={f.vale} className="size-5" />
                      é de vale
                    </label>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mb-4 text-xs text-texto-suave">
          São as que a máquina desconta direto do depósito (aluguel, conectividade, mensalidade). Pra tirar uma, apague o nome
          e o valor.
        </p>
        <Enviar className="btn-principal px-6">Salvar taxas</Enviar>
      </form>
    </details>
  );
}
