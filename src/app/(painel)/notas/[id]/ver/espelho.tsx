import { dataBR } from "@/lib/format";
import { chaveEmGrupos, documentoBR, type EspelhoNfe, type PessoaNfe } from "@/lib/nfe-espelho";

// A folha "Ver a nota": tudo o que está no XML, arrumado para ler e imprimir.
// Papel é sempre claro, com cores fixas (regra de impressão do painel): por
// isso o estilo mora aqui, preso ao #espelho-nota, e não nos tokens do tema.

const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const numero = (n: number, max = 4) => n.toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: max });
const unitario = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 4 });

export const CSS_ESPELHO = `
  #espelho-nota { background: #fff; color: #111; font-size: 12px; line-height: 1.35; }
  #espelho-nota .cx { border: 1px solid #555; }
  #espelho-nota .cx + .cx { border-top: 0; }
  #espelho-nota .lin { display: flex; flex-wrap: wrap; }
  #espelho-nota .cel { flex: 1 1 110px; min-width: 0; padding: 4px 6px; border-right: 1px solid #999; border-bottom: 1px solid #999; margin: 0 -1px -1px 0; }
  #espelho-nota .cel.g2 { flex-grow: 2; flex-basis: 220px; }
  #espelho-nota .cel.g3 { flex-grow: 3; flex-basis: 330px; }
  #espelho-nota .rot { display: block; font-size: 9px; letter-spacing: .04em; text-transform: uppercase; color: #555; }
  #espelho-nota .val { display: block; overflow-wrap: anywhere; font-weight: 600; }
  #espelho-nota .tit { padding: 3px 6px; font-size: 10px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; background: #eee; border-bottom: 1px solid #999; }
  #espelho-nota table { width: 100%; border-collapse: collapse; }
  #espelho-nota th { padding: 3px 5px; font-size: 9px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; text-align: left; color: #333; border-bottom: 1px solid #555; }
  #espelho-nota td { padding: 3px 5px; vertical-align: top; border-bottom: 1px solid #ccc; }
  #espelho-nota .dir { text-align: right; white-space: nowrap; font-variant-numeric: tabular-nums; }
  #espelho-nota tr { break-inside: avoid; }
  #espelho-nota thead { display: table-header-group; }
  @page { size: A4; margin: 10mm; }
  @media print {
    html, body, #conteudo { background: #fff !important; }
    body * { visibility: hidden !important; }
    #espelho-nota, #espelho-nota * { visibility: visible !important; }
    #conteudo > :not(:has(#espelho-nota)) { display: none !important; }
    #espelho-nota { font-size: 10.5px; }
  }
`;

function Cel({ rotulo, children, larga }: { rotulo: string; children: React.ReactNode; larga?: "g2" | "g3" }) {
  return (
    <div className={`cel ${larga ?? ""}`}>
      <span className="rot">{rotulo}</span>
      <span className="val">{children || "—"}</span>
    </div>
  );
}

function Pessoa({ titulo, p, extra }: { titulo: string; p: PessoaNfe; extra?: React.ReactNode }) {
  return (
    <div className="cx">
      <div className="tit">{titulo}</div>
      <div className="lin">
        <Cel rotulo="Nome" larga="g3">{p.nome}{p.fantasia && p.fantasia !== p.nome ? ` (${p.fantasia})` : ""}</Cel>
        <Cel rotulo={p.documento.length === 11 ? "CPF" : "CNPJ"}>{documentoBR(p.documento)}</Cel>
        <Cel rotulo="Inscrição estadual">{p.ie}</Cel>
      </div>
      <div className="lin">
        <Cel rotulo="Endereço" larga="g3">{p.endereco}</Cel>
        <Cel rotulo="Cidade">{p.cidade}</Cel>
        <Cel rotulo="CEP">{p.cep}</Cel>
        {extra}
      </div>
    </div>
  );
}

export function EspelhoNota({ e }: { e: EspelhoNfe }) {
  const t = e.totais;
  const tipo = e.modelo === "65" ? "Cupom fiscal (NFC-e)" : "Nota fiscal (NF-e)";
  const temFrete = !!(e.frete.por || e.frete.transportadora || e.frete.volumes || e.frete.pesoBruto);
  return (
    <div id="espelho-nota" className="mx-auto w-full max-w-[820px] rounded-controle p-5 shadow-[0_2px_14px_rgba(60,40,20,0.14)] print:max-w-none print:rounded-none print:p-0 print:shadow-none">
      {e.homologacao && (
        <p style={{ marginBottom: 8, padding: "6px 8px", border: "2px solid #111", fontWeight: 700, textAlign: "center" }}>
          NOTA DE TESTE (homologação): sem valor fiscal
        </p>
      )}

      <div className="cx">
        <div className="lin">
          <div className="cel g3">
            <span className="rot">Quem emitiu</span>
            <span className="val" style={{ fontSize: 16 }}>{e.emitente.nome || "—"}</span>
            {e.emitente.fantasia && e.emitente.fantasia !== e.emitente.nome && <span style={{ display: "block" }}>{e.emitente.fantasia}</span>}
            <span style={{ display: "block" }}>{[e.emitente.endereco, e.emitente.cidade, e.emitente.cep && `CEP ${e.emitente.cep}`].filter(Boolean).join(" · ")}</span>
            <span style={{ display: "block" }}>
              CNPJ {documentoBR(e.emitente.documento) || "—"}{e.emitente.ie ? ` · IE ${e.emitente.ie}` : ""}{e.emitente.fone ? ` · Fone ${e.emitente.fone}` : ""}
            </span>
          </div>
          <div className="cel g2">
            <span className="rot">{tipo}</span>
            <span className="val" style={{ fontSize: 18 }}>Nº {e.numero || "—"}</span>
            <span style={{ display: "block" }}>Série {e.serie || "—"} · {e.tipo === "0" ? "Entrada" : "Saída"}</span>
            <span style={{ display: "block" }}>
              Emitida em {e.emissao ? dataBR(e.emissao) : "—"}{e.emissaoHora ? ` às ${e.emissaoHora}` : ""}
            </span>
          </div>
        </div>
      </div>

      <div className="cx">
        <div className="lin">
          <Cel rotulo="Chave de acesso" larga="g3"><span style={{ fontVariantNumeric: "tabular-nums" }}>{chaveEmGrupos(e.chave)}</span></Cel>
          <Cel rotulo="Protocolo de autorização" larga="g2">
            {e.protocolo ? `${e.protocolo}${e.autorizadaEm ? ` · ${dataBR(e.autorizadaEm)}` : ""}` : "não veio neste arquivo"}
          </Cel>
        </div>
        <div className="lin">
          <Cel rotulo="Natureza da operação" larga="g3">{e.natureza}</Cel>
          <Cel rotulo="Data de saída" larga="g2">{e.saida ? dataBR(e.saida) : ""}</Cel>
        </div>
      </div>

      <Pessoa titulo="Para quem (destinatário)" p={e.destinatario} />

      {(e.duplicatas.length > 0 || e.pagamentos.length > 0) && (
        <div className="cx">
          <div className="tit">Cobrança</div>
          <div className="lin">
            {e.duplicatas.map((d, i) => (
              <Cel key={`d${i}`} rotulo={`Parcela ${d.numero}`}>{moeda(d.valor)}{d.vencimento ? ` · vence ${dataBR(d.vencimento)}` : ""}</Cel>
            ))}
            {e.pagamentos.map((p, i) => (
              <Cel key={`p${i}`} rotulo="Forma de pagamento">{p.forma}{p.valor > 0 ? ` · ${moeda(p.valor)}` : ""}</Cel>
            ))}
          </div>
        </div>
      )}

      <div className="cx">
        <div className="tit">Valores</div>
        <div className="lin">
          <Cel rotulo="Produtos">{moeda(t.produtos)}</Cel>
          <Cel rotulo="Frete">{moeda(t.frete)}</Cel>
          <Cel rotulo="Seguro">{moeda(t.seguro)}</Cel>
          <Cel rotulo="Desconto">{moeda(t.desconto)}</Cel>
          <Cel rotulo="Outras despesas">{moeda(t.outras)}</Cel>
          <Cel rotulo="IPI">{moeda(t.ipi)}</Cel>
        </div>
        <div className="lin">
          <Cel rotulo="Base do ICMS">{moeda(t.baseIcms)}</Cel>
          <Cel rotulo="ICMS">{moeda(t.icms)}</Cel>
          <Cel rotulo="Base do ICMS ST">{moeda(t.baseSt)}</Cel>
          <Cel rotulo="ICMS ST">{moeda(t.icmsSt + t.fcpSt)}</Cel>
          <Cel rotulo="Total da nota" larga="g2"><span style={{ fontSize: 16 }}>{moeda(t.nota)}</span></Cel>
        </div>
      </div>

      {temFrete && (
        <div className="cx">
          <div className="tit">Transporte</div>
          <div className="lin">
            <Cel rotulo="Frete" larga="g2">{e.frete.por}</Cel>
            <Cel rotulo="Transportadora" larga="g2">{e.frete.transportadora}{e.frete.documento ? ` · ${documentoBR(e.frete.documento)}` : ""}</Cel>
            <Cel rotulo="Placa">{e.frete.placa}</Cel>
            <Cel rotulo="Volumes">{[e.frete.volumes, e.frete.especie].filter(Boolean).join(" ")}</Cel>
            <Cel rotulo="Peso bruto / líquido">{e.frete.pesoBruto || e.frete.pesoLiquido ? `${numero(e.frete.pesoBruto, 3)} / ${numero(e.frete.pesoLiquido, 3)} kg` : ""}</Cel>
          </div>
        </div>
      )}

      <div className="cx">
        <div className="tit">Itens ({e.itens.length})</div>
        {/* No celular a tabela rola de lado dentro da folha; no papel abre inteira (regra global). */}
        <div className="overflow-x-auto" tabIndex={0} role="region" aria-label="Itens da nota (role para os lados se precisar)">
        <table style={{ minWidth: 560 }}>
          <thead>
            <tr>
              <th>Nº</th>
              <th>Código</th>
              <th>Descrição</th>
              <th>NCM</th>
              <th>CFOP</th>
              <th className="dir">Quantidade</th>
              <th className="dir">Valor un.</th>
              <th className="dir">Desconto</th>
              <th className="dir">Total</th>
            </tr>
          </thead>
          <tbody>
            {e.itens.map((i) => (
              <tr key={i.n}>
                <td>{i.n}</td>
                <td style={{ overflowWrap: "anywhere" }}>{i.codigo}</td>
                <td>
                  {i.descricao}
                  {i.obs && <span style={{ display: "block", color: "#555" }}>{i.obs}</span>}
                  {(i.icmsSt > 0 || i.ipi > 0) && (
                    <span style={{ display: "block", color: "#555" }}>
                      {[i.icmsSt > 0 && `ICMS ST ${moeda(i.icmsSt)}`, i.ipi > 0 && `IPI ${moeda(i.ipi)}`].filter(Boolean).join(" · ")}
                    </span>
                  )}
                </td>
                <td>{i.ncm}</td>
                <td>{i.cfop}</td>
                <td className="dir">{numero(i.qtd)} {i.unidade}</td>
                <td className="dir">{unitario(i.valorUnit)}</td>
                <td className="dir">{i.desconto > 0 ? moeda(i.desconto) : "—"}</td>
                <td className="dir">{moeda(i.valorProdutos)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      {(e.obs || e.obsFisco) && (
        <div className="cx">
          <div className="tit">Informações complementares</div>
          <div style={{ padding: "5px 6px", overflowWrap: "anywhere" }}>
            {e.obs && <p>{e.obs}</p>}
            {e.obsFisco && <p style={{ marginTop: e.obs ? 4 : 0 }}>{e.obsFisco}</p>}
          </div>
        </div>
      )}

      <p style={{ marginTop: 8, fontSize: 10, color: "#555" }}>
        Espelho montado pelo sistema a partir do arquivo XML da nota, para conferência. O documento com validade fiscal é o arquivo XML.
      </p>
    </div>
  );
}
