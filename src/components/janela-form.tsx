"use client";

// Janela com formulário (dez/2026): o título em cima, os campos no meio (só eles
// rolam) e Voltar / Salvar no pé. Só fecha quando salvou; com algo digitado,
// pergunta antes de sair.
import { useRef } from "react";
import { confirmar } from "@/components/dialogo";
import { Enviar } from "@/components/enviar";
import { FormSalvar, type Resultado } from "@/components/form-salvar";
import { Icone } from "@/components/icone";
import { Janela } from "@/components/janela";

const LARGURAS = { m: "max-w-lg", g: "max-w-3xl" };

export function JanelaForm({ titulo, sobre, topo, salvar = "Salvar", largura = "m", acao, aoSalvar, onFechar, children }: {
  titulo: string;
  /** Linha pequena embaixo do título. */
  sobre?: string;
  /** Entre o título e os campos, fora do que rola (filtros, por exemplo). */
  topo?: React.ReactNode;
  /** O nome do botão principal. */
  salvar?: string;
  largura?: keyof typeof LARGURAS;
  acao: (fd: FormData) => Promise<Resultado>;
  /** Depois de salvar. Sem isso, só fecha. */
  aoSalvar?: () => void;
  onFechar: () => void;
  children: React.ReactNode;
}) {
  const mudou = useRef(false);
  async function fechar() {
    if (mudou.current && !(await confirmar("Fechar sem salvar?", { detalhe: "O que você mudou aqui se perde.", okTexto: "Fechar sem salvar" }))) return;
    onFechar();
  }
  return (
    <Janela rotulo={titulo} onFechar={fechar} camada="z-[60]">
      <FormSalvar acao={acao} aoSalvar={aoSalvar ?? onFechar} onChange={() => { mudou.current = true; }}
        className={`cartao flex max-h-[calc(100dvh-2rem)] w-full flex-col ${LARGURAS[largura]}`}>
        <div className="flex items-start gap-3 px-5 pb-3 pt-5">
          <div className="min-w-0 flex-1">
            <h2 className="font-numero text-xl font-bold leading-tight text-texto [overflow-wrap:anywhere]">{titulo}</h2>
            {sobre && <p className="mt-0.5 text-[13.5px] text-texto-suave">{sobre}</p>}
          </div>
          <button type="button" aria-label="Fechar" onClick={fechar} className="btn-icone -mr-1 -mt-1"><Icone nome="fechar" tamanho={18} /></button>
        </div>
        {topo && <div className="px-5 pb-3">{topo}</div>}
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-5 pt-1">{children}</div>
        <div className="flex justify-end gap-2 border-t border-borda px-5 py-4">
          <button type="button" onClick={fechar} className="btn-secundario max-sm:flex-1">Voltar</button>
          <Enviar className="btn-principal max-sm:flex-1">{salvar}</Enviar>
        </div>
      </FormSalvar>
    </Janela>
  );
}
