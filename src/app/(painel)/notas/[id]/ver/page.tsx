import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { lerEspelho } from "@/lib/nfe-espelho";
import { Icone } from "@/components/icone";
import { CSS_ESPELHO, EspelhoNota } from "./espelho";
import { ImprimirNota } from "./imprimir";

export const metadata = { title: "Ver a nota" };

// A nota inteira, lida do arquivo XML guardado (0365), para conferir e
// imprimir. Quem não enxerga a nota não chega aqui: a regra do banco é a mesma
// de notas_fiscais.
export default async function VerNotaPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const [{ data: nota }, { data: arq }] = await Promise.all([
    supabase.from("notas_fiscais").select("id, emit_nome, numero").eq("id", id).maybeSingle(),
    supabase.from("nota_xml").select("xml").eq("nota_id", id).maybeSingle(),
  ]);
  if (!nota) notFound();
  const espelho = lerEspelho((arq as { xml: string } | null)?.xml ?? "");

  return (
    <div className="pagina print:p-0">
      <style>{CSS_ESPELHO}</style>

      <div className="print:hidden">
        <Link href={`/notas/${id}`} className="btn-mini">← Voltar para a nota</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="titulo-pagina">Ver a nota</h1>
            <p className="mt-1 max-w-3xl text-sm text-texto-suave">
              {(nota as { emit_nome: string | null }).emit_nome ?? "Nota"} · NF {(nota as { numero: string | null }).numero ?? "—"}.
              {espelho ? " Na janela de impressão, escolha “Salvar como PDF” para guardar ou mandar por e-mail." : ""}
            </p>
          </div>
          {espelho && (
            <div className="flex flex-wrap gap-2">
              <a href={`/notas/${id}/xml`} download className="btn-secundario">
                <Icone nome="baixar" tamanho={16} /> Baixar XML
              </a>
              <ImprimirNota />
            </div>
          )}
        </div>
      </div>

      {espelho ? (
        <div className="mt-5 pb-2 print:mt-0 print:pb-0">
          <EspelhoNota e={espelho} />
        </div>
      ) : (
        <p className="cartao mt-5 p-6 text-sm text-texto-suave">
          Esta nota não tem o arquivo XML guardado, então não dá para montar a folha. Volte em “← Voltar para a nota”: lá diz como trazer o arquivo.
        </p>
      )}
    </div>
  );
}
