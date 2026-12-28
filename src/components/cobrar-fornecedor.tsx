"use client";

// Botão "Cobrar o fornecedor": abre a janela com o que faltou / veio diferente,
// a pessoa marca o que mandar, confere o texto e abre no WhatsApp Web já no
// número do fornecedor. Usado no pedido (/conferencia/[id]) e no relatório de
// divergências filtrado por fornecedor.
import { useMemo, useState } from "react";
import { Icone } from "@/components/icone";
import { QuadroJanela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import {
  FECHO_PADRAO,
  ORDEM_GRUPOS,
  linhasDeCobranca,
  linkWhatsWeb,
  textoDaCobranca,
  type PedidoCobranca,
} from "@/lib/conferencia-cobranca";

const moeda = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dm = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;

export function CobrarFornecedor({
  empresa,
  fornecedor,
  whatsapp,
  pedidos,
  unidades,
  classe = "btn-principal",
  rotulo = "Cobrar o fornecedor",
}: {
  empresa: string;
  fornecedor: string;
  whatsapp: string | null;
  pedidos: PedidoCobranca[];
  unidades: Record<string, string>; // produto_id → unidade
  classe?: string;
  /** O nome do botão. */
  rotulo?: string;
}) {
  const linhas = useMemo(() => linhasDeCobranca(pedidos, (id) => (id ? unidades[id] ?? "" : "")), [pedidos, unidades]);
  const [aberto, setAberto] = useState(false);
  const [escolhidas, setEscolhidas] = useState<Set<string>>(() => new Set(linhas.filter((l) => l.marcada).map((l) => l.chave)));
  const [fecho, setFecho] = useState(FECHO_PADRAO);
  const [editado, setEditado] = useState<string | null>(null);
  const [copiado, setCopiado] = useState(false);

  const gerado = useMemo(
    () => textoDaCobranca({ empresa, fornecedor, pedidos, linhas, escolhidas, fecho }),
    [empresa, fornecedor, pedidos, linhas, escolhidas, fecho],
  );
  const texto = editado ?? gerado;
  const total = linhas.filter((l) => escolhidas.has(l.chave)).reduce((s, l) => s + (l.valor ?? 0), 0);
  const nada = escolhidas.size === 0;
  const temNumero = String(whatsapp ?? "").replace(/\D/g, "").length >= 10;
  const variosPedidos = new Set(linhas.map((l) => l.pedidoId)).size > 1;

  if (linhas.length === 0) return null;

  function alternar(chave: string) {
    setEditado(null); // mudou a escolha: o texto volta a ser o montado
    setEscolhidas((s) => {
      const n = new Set(s);
      if (n.has(chave)) n.delete(chave);
      else n.add(chave);
      return n;
    });
  }

  return (
    <>
      <button type="button" onClick={() => setAberto(true)} aria-label={rotulo === "Cobrar" ? `Cobrar ${fornecedor} no WhatsApp` : undefined} className={classe}><Icone nome="zap" tamanho={17} />{rotulo}</button>
      {aberto && (
        <QuadroJanela titulo={`Cobrar ${fornecedor}`} largura="g" onFechar={() => setAberto(false)} rodape={
          <>
            <button type="button" disabled={nada} onClick={() => navigator.clipboard.writeText(texto).then(() => { setCopiado(true); setTimeout(() => setCopiado(false), 2000); })} className="btn-secundario max-sm:flex-1">{copiado ? "Copiado" : "Copiar o texto"}</button>
            {nada ? <span aria-disabled="true" className="btn-principal cursor-not-allowed opacity-50 max-sm:flex-1">Abrir no WhatsApp</span>
              : <a href={linkWhatsWeb(whatsapp, texto)} target="_blank" rel="noopener noreferrer" className="btn-principal max-sm:flex-1">Abrir no WhatsApp</a>}
          </>
        }>
          <p className="mb-4 text-[15px] text-texto-suave">Marque o que mandar. A mensagem se monta sozinha e dá para mudar antes de abrir.</p>
          <div className="grid gap-5 md:grid-cols-2">
            <div className="grid content-start gap-4">
              {ORDEM_GRUPOS.map((g) => {
                const doGrupo = linhas.filter((l) => l.grupo === g);
                if (!doGrupo.length) return null;
                return (
                  <fieldset key={g}>
                    <legend className="text-[15px] font-semibold text-texto">{g}</legend>
                    <ul>
                      {doGrupo.map((l) => (
                        <li key={l.chave}>
                          <label className="flex min-h-11 cursor-pointer items-start gap-3 rounded-controle px-2 py-2.5 text-[14.5px] text-texto hover:bg-superficie-suave">
                            <input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-orange-600" checked={escolhidas.has(l.chave)} onChange={() => alternar(l.chave)} />
                            <span className="min-w-0 [overflow-wrap:anywhere]">{l.texto}{variosPedidos && <span className="block text-[13.5px] text-texto-suave">Pedido de {dm(pedidos.find((p) => p.id === l.pedidoId)?.data ?? "")}</span>}</span>
                          </label>
                        </li>
                      ))}
                    </ul>
                  </fieldset>
                );
              })}
              <Campo rotulo="Fim da mensagem"><textarea value={fecho} onChange={(e) => { setEditado(null); setFecho(e.target.value); }} rows={3} className="campo w-full" /></Campo>
            </div>
            <div>
              <Campo rotulo="Mensagem"><textarea value={texto} onChange={(e) => setEditado(e.target.value)} rows={14} className="campo w-full" /></Campo>
              {editado != null && <button type="button" onClick={() => setEditado(null)} className="btn-mini mt-2">Voltar ao texto montado</button>}
              {total > 0 && <p className="mt-2 text-[15px] text-texto-suave">Total marcado: <b className="font-numero text-texto">{moeda(total)}</b></p>}
              {!temNumero && <p className="mt-2 text-[13.5px] text-texto-suave">Este fornecedor está sem WhatsApp no cadastro: escolha o contato quando o WhatsApp abrir.</p>}
            </div>
          </div>
        </QuadroJanela>
      )}
    </>
  );
}
