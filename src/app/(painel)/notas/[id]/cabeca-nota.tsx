"use client";

// O alto da nota aberta: ver a nota e, em Mais, o arquivo, a chave, o dia de
// entrada, estornar e marcar como cancelada.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { avisar, confirmar } from "@/components/dialogo";
import { gravar } from "@/components/gravar";
import { JanelaForm } from "@/components/janela-form";
import { Mais, type ItemMais } from "@/components/mais";
import { Campo } from "@/components/pecas";
import { chaveEmGrupos } from "@/lib/nfe-espelho";
import { cancelarNota, definirEntradaNota, estornarNota } from "../actions";

/** O menu Mais só tem botões: o arquivo desce por um link criado na hora. */
function baixar(endereco: string) {
  const a = document.createElement("a");
  a.href = endereco;
  a.download = "";
  a.click();
}

export function CabecaNota({ id, titulo, texto, situacao, entrada, entradaTexto, chave, temXml, cupom }: {
  id: string;
  titulo: string;
  texto: string;
  situacao: string;
  /** Dia em que a mercadoria entrou (AAAA-MM-DD). */
  entrada: string | null;
  entradaTexto: string;
  /** Só quando a nota tem chave de acesso. */
  chave: string | null;
  temXml: boolean;
  cupom: boolean;
}) {
  const router = useRouter();
  const [dia, setDia] = useState(false);

  async function estornar() {
    if (!(await confirmar("Estornar esta nota?", { detalhe: "As contas dela saem do Contas a pagar e a nota volta para lançar.", perigo: true, okTexto: "Estornar" }))) return;
    if (await gravar(() => estornarNota(id))) router.refresh();
  }
  async function cancelar() {
    if (!(await confirmar("Marcar esta nota como cancelada?", { detalhe: "Use quando o fornecedor cancelou a nota. Ela sai de Para lançar e as contas dela saem do financeiro.", perigo: true, okTexto: "Marcar como cancelada" }))) return;
    if (await gravar(() => cancelarNota(id))) router.refresh();
  }

  const itens: ItemMais[] = [];
  if (chave) {
    if (temXml) itens.push({ nome: "Baixar o XML", icone: "baixar", fazer: () => baixar(`/notas/${id}/xml`) });
    else itens.push({
      nome: "Por que não dá para ver a nota", icone: "duvida",
      fazer: () => void avisar("O arquivo desta nota não está guardado.", cupom
        ? "Cupom lido pelo QR não tem arquivo XML."
        : "O sistema guarda o arquivo desde dezembro de 2026. Para trazer o desta, envie o XML dela em Notas, no botão Importar XML. Se ela tem menos de 90 dias, o dono também pode buscar de novo no SEFAZ automático."),
    });
    itens.push({
      nome: "Copiar a chave de acesso", icone: "copiar", dica: chaveEmGrupos(chave),
      fazer: () => { navigator.clipboard.writeText(chave).then(() => avisar("Chave copiada.")).catch(() => avisar("Não consegui copiar sozinho.", chaveEmGrupos(chave))); },
    });
  }
  if (situacao !== "cancelada") itens.push({ nome: "Dia em que a mercadoria entrou", icone: "dia", dica: entradaTexto, fazer: () => setDia(true) });
  if (situacao === "lancada") itens.push({ nome: "Estornar", icone: "desfazer", dica: "Tira do Contas a pagar e volta para lançar", fazer: () => void estornar() });
  if (situacao === "pendente") itens.push({ nome: "Marcar como cancelada", icone: "proibido", dica: "Quando o fornecedor cancelou a nota", fazer: () => void cancelar() });

  return (
    <div className="mb-4">
      <Link href="/notas" className="btn-mini mb-3">← Notas</Link>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0"><h1 className="titulo-pagina [overflow-wrap:anywhere]">{titulo}</h1><p className="text-[15px] text-texto-suave">{texto}</p></div>
        <div className="flex gap-2">
          {temXml && chave && <Link href={`/notas/${id}/ver`} className="btn-secundario">Ver a nota</Link>}
          {itens.length > 0 && <Mais itens={itens} className="max-sm:[&>div]:left-0 max-sm:[&>div]:right-auto" />}
        </div>
      </div>
      {dia && (
        <JanelaForm titulo="Dia em que a mercadoria entrou" acao={async (fd) => { const r = await definirEntradaNota(id, String(fd.get("dia") ?? "")); return r.ok ? { ok: true } : { ok: false, mensagem: r.erro ?? "Não salvou. Tente de novo." }; }}
          aoSalvar={() => { setDia(false); router.refresh(); }} onFechar={() => setDia(false)}>
          <p className="mb-3 text-[15px] text-texto-suave">A contagem soma o que chegou por este dia. Mude quando o fornecedor emitiu numa semana e entregou na outra.</p>
          <Campo rotulo="Entrou em"><input name="dia" type="date" required defaultValue={entrada ?? ""} className="campo w-full" /></Campo>
        </JanelaForm>
      )}
    </div>
  );
}
