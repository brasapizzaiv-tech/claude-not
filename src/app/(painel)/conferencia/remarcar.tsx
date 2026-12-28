"use client";

// Escolher o novo dia da entrega. O aviso sai do mural e, nesse dia, o app da
// equipe pergunta de novo se chegou.
import { useRouter } from "next/navigation";
import { JanelaForm } from "@/components/janela-form";
import { Campo } from "@/components/pecas";
import { remarcarEntrega } from "./actions";

export function JanelaRemarcar({ id, fornecedor, hoje, dia, onFechar }: { id: string; fornecedor: string; hoje: string; dia?: string | null; onFechar: () => void }) {
  const router = useRouter();
  return (
    <JanelaForm titulo="Remarcar a entrega" sobre={fornecedor} salvar="Remarcar" acao={(fd) => remarcarEntrega(id, String(fd.get("dia") ?? ""))} aoSalvar={() => { onFechar(); router.refresh(); }} onFechar={onFechar}>
      <Campo rotulo="Vai chegar em"><input name="dia" type="date" required min={hoje} defaultValue={dia && dia >= hoje ? dia : ""} className="campo w-full" /></Campo>
      <p className="mt-3 text-[13.5px] text-texto-suave">O aviso sai do mural e, nesse dia, o app da equipe pergunta de novo se chegou.</p>
    </JanelaForm>
  );
}
