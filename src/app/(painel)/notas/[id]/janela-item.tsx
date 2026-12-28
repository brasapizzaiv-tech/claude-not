"use client";

// Os três pontos do item: quanto entra no estoque, para quem é, o tamanho da
// embalagem e o cadastro de produto novo.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { QuadroJanela } from "@/components/janela";
import { Campo } from "@/components/pecas";
import { lerTamanho, textoTamanho } from "@/lib/embalagens";
import { moedaBR } from "@/lib/format";
import { avisoDaQuantidade, lerQuantidade, qtdBR, type ItemNota, type ProdutoNota } from "@/lib/nota-itens-tela";
import { adicionarTamanhoProduto, definirDestinoItemNota, definirFatorItemNota, definirUnidadeProduto } from "../actions";
import { ProdutoNovo, UNIDADES } from "./produto-novo";

const TITULO = "text-[15.5px] font-semibold text-texto";
const escrito = (n: number) => String(Math.round(n * 1e6) / 1e6).replace(".", ",");

export function JanelaItem({ item, produto, maior, colaboradores, onFechar }: {
  item: ItemNota;
  produto: ProdutoNota | null;
  maior: number | null;
  colaboradores: { id: string; nome: string }[];
  onFechar: () => void;
}) {
  const router = useRouter();
  const [novo, setNovo] = useState(false);
  const [un, setUn] = useState(produto?.unidade || "un");
  // Dois jeitos de dizer a mesma coisa: quanto vem em cada um, ou o total que veio
  // (quando a divisão não fecha). O último mexido manda.
  const [cada, setCada] = useState(item.fator !== 1 ? escrito(item.fator) : "");
  const [total, setTotal] = useState(item.fator !== 1 ? escrito(item.fator * item.qtd) : "");
  const [porTotal, setPorTotal] = useState(false);
  const [destino, setDestino] = useState(item.destino ?? "");
  const [quem, setQuem] = useState(item.colaboradorId ?? "");

  const lidoTotal = lerQuantidade(total);
  const fator = porTotal ? (lidoTotal && item.qtd > 0 ? lidoTotal / item.qtd : 1) : (lerQuantidade(cada) ?? 1);
  const unidades = item.qtd * fator;
  const na = item.unidade || "unidade";
  const aviso = destino ? null : avisoDaQuantidade({ ...item, destino: null }, un, maior, fator);
  const tamanho = produto && produto.tamanhos.length > 0 ? lerTamanho(item.descricao) : null;
  const tamanhoNovo = !!tamanho && !!produto && !produto.tamanhos.some((t) => Math.abs(t - tamanho.v) < 0.0001);

  async function salvar() {
    if (destino === "funcionario" && !quem) return avisar("Escolha o funcionário.");
    if (produto && un !== produto.unidade && !(await gravar(() => definirUnidadeProduto(produto.id, un)))) return;
    if (Math.abs(fator - item.fator) > 1e-6 && !(await gravar(() => definirFatorItemNota(item.id, fator)))) return;
    const quemFinal = destino === "funcionario" ? quem : null;
    if ((destino || null) !== item.destino || quemFinal !== item.colaboradorId) {
      const r = await gravar(() => definirDestinoItemNota(item.id, (destino || null) as ItemNota["destino"], quemFinal));
      if (!r) { router.refresh(); return; }
      if (r.notaLancada) await avisar("Feito: o estoque e o CMV já mudaram.", "Esta nota já tinha sido lançada. Para o valor ir para a conta certa, estorne e lance a nota de novo.");
    }
    onFechar();
    router.refresh();
  }

  if (novo) return <ProdutoNovo itemId={item.id} descricao={item.descricao} unidade={item.unidade} onFechar={() => setNovo(false)} onFeito={() => { onFechar(); router.refresh(); }} />;
  return (
    <QuadroJanela titulo={item.descricao || "Item da nota"} sobre={`Na nota: ${qtdBR(item.qtd)} ${item.unidade}`} onFechar={onFechar} rodape={<>
      <button type="button" onClick={onFechar} className="btn-secundario">Voltar</button>
      <BotaoAcao aoClicar={salvar} className="btn-principal">Salvar</BotaoAcao>
    </>}>
      {!produto ? (
        <section className="rounded-controle bg-superficie-suave p-4">
          <p className="text-[15px] text-texto">Este item ainda está sem produto. Escolha na lista da nota, ou cadastre um novo se ele não existir.</p>
          <button type="button" onClick={() => setNovo(true)} className="btn-grafite mt-3">Cadastrar produto novo</button>
        </section>
      ) : (
        <section aria-labelledby="titulo-quanto">
          <h3 id="titulo-quanto" className={TITULO}>Quanto entra no estoque</h3>
          <p className="mb-3 mt-0.5 text-[13.5px] text-texto-suave">Se vocês contam {na === "unidade" ? "a unidade fechada" : `${na} fechado`}, deixe 1. O sistema lembra na próxima nota.</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Campo rotulo={`Em cada ${na}`}><input inputMode="decimal" value={cada} placeholder="1" onFocus={(e) => e.target.select()} onChange={(e) => { setCada(e.target.value); setPorTotal(false); setTotal(""); }} className="campo w-full text-right" /></Campo>
            <Campo rotulo="Ou o total que veio"><input inputMode="decimal" value={total} placeholder={qtdBR(unidades)} onFocus={(e) => e.target.select()} onChange={(e) => { setTotal(e.target.value); setPorTotal(true); setCada(""); }} className="campo w-full text-right" /></Campo>
            <Campo rotulo="Contado em" className="col-span-2 sm:col-span-1">
              <select value={un} onChange={(e) => setUn(e.target.value)} className="campo w-full">{(UNIDADES.includes(un) ? UNIDADES : [un, ...UNIDADES]).map((u) => <option key={u} value={u}>{u}</option>)}</select>
            </Campo>
          </div>
          <p className="mt-3 rounded-controle bg-superficie-suave px-3 py-2.5 text-[15px] text-texto">
            {qtdBR(item.qtd)} {item.unidade} entram como <b>{qtdBR(unidades)} {un}</b>{item.valorTotal !== null && unidades > 0 && `, a ${moedaBR(item.valorTotal / unidades)} por ${un}`}.
          </p>
          {un !== produto.unidade && <p className="mt-2 text-[13.5px] text-texto-suave">Trocar para {un} vale para o cadastro de {produto.nome}, em todas as telas.</p>}
          {aviso === "embalagem" && <p className="mt-2 text-[13.5px] font-semibold text-urgente-texto">Vem em {item.unidade}: diga quanto tem em cada. Se vocês contam {item.unidade} fechado, pode deixar 1.</p>}
          {aviso === "muito" && <p className="mt-2 text-[13.5px] font-semibold text-urgente-texto">A contagem de {produto.nome} não passou de {qtdBR(maior!)} {un} nos últimos 4 meses. Confira: se vocês contam {na} fechado, deixe 1.</p>}
          {produto.tamanhos.length > 0 && (
            <div className="mt-3 flex flex-wrap items-center gap-3 text-[14.5px] text-texto">
              {tamanho ? <span>{textoTamanho(tamanho.v, tamanho.medida)} cada, {qtdBR(unidades)} {un} dão <b>{textoTamanho(unidades * tamanho.v, produto.medida ?? tamanho.medida)}</b>.</span> : <span>Este produto vem em vários tamanhos, e a nota não diz qual.</span>}
              {tamanho && tamanhoNovo && <BotaoAcao className="btn-mini" aoClicar={async () => { if (await gravar(() => adicionarTamanhoProduto(produto.id, tamanho.v))) router.refresh(); }}>Guardar {textoTamanho(tamanho.v, tamanho.medida)} no cadastro</BotaoAcao>}
            </div>
          )}
        </section>
      )}

      <section aria-labelledby="titulo-quem" className="mt-5 border-t border-borda pt-4">
        <h3 id="titulo-quem" className={`${TITULO} mb-2`}>Para quem é</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <select aria-labelledby="titulo-quem" value={destino} onChange={(e) => setDestino(e.target.value as typeof destino)} className="campo w-full">
            <option value="">Para a casa (estoque)</option>
            <option value="socios">Para Ana e Rafa</option>
            <option value="funcionario">Para um funcionário</option>
          </select>
          {destino === "funcionario" && (
            <select aria-label="Qual funcionário" value={quem} onChange={(e) => setQuem(e.target.value)} className="campo w-full">
              <option value="">Escolher quem</option>
              {colaboradores.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
            </select>
          )}
        </div>
        {destino && <p className="mt-2 text-[13.5px] text-texto-suave">{destino === "socios" ? "Fica fora do estoque e do CMV." : "Fica fora do estoque e vai para Compras internas, no nome da pessoa."}</p>}
      </section>
    </QuadroJanela>
  );
}
