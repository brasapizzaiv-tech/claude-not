import Link from "next/link";
import { lerMarca } from "@/lib/marca";
import { listarMassas } from "../actions";
import { ImprimirFolha } from "./imprimir";
import { CSS_IMPRESSAO_FOLHA, FolhaMassas } from "./folha";

export const metadata = { title: "Folha da mesa · massas" };
export const dynamic = "force-dynamic";

export default async function FolhaMassasPage() {
  const [linhas, marca] = await Promise.all([listarMassas(), lerMarca()]);
  const nomes = (g: string) => linhas.filter((l) => l.ativo && l.grupo === g).map((l) => l.nome);
  const massas = nomes("massa");
  const molhos = nomes("molho");
  const casa = marca.nome || "";

  return (
    <div className="pagina">
      <style>{CSS_IMPRESSAO_FOLHA}</style>

      <div className="print:hidden">
        <Link href="/cozinha/massas" className="btn-mini">← Massas do rodízio</Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="titulo-pagina">Folha da mesa</h1>
            <p className="mt-1 max-w-3xl text-sm text-texto-suave">
              Sai numa folha A4 deitada com duas cópias: corte na linha do meio e cada metade vai pra uma mesa. Na janela de impressão, deixe em “Paisagem” e margens em “Nenhuma”. Mudou a lista de massas ou de molhos? Imprima de novo.
            </p>
          </div>
          {massas.length > 0 && <ImprimirFolha />}
        </div>
      </div>

      {massas.length === 0 ? (
        <p className="cartao mt-5 p-6 text-sm text-texto-suave print:hidden">
          Ainda não tem massa na folha. Volte em “← Massas do rodízio” e use “+ Adicionar”.
        </p>
      ) : (
        <div className="mt-5 overflow-x-auto pb-2">
          <FolhaMassas casa={casa} logoUrl={marca.logoUrl} massas={massas} molhos={molhos} />
        </div>
      )}
    </div>
  );
}
