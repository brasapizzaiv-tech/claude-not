import Link from "next/link";
import { Icone } from "@/components/icone";
import { listarRecadosTv } from "./actions";
import { RecadosClient } from "./recados-client";
import { LinksDasTvs, type LinkTv } from "./links-tv";
import { headers } from "next/headers";
import { perfilDaSessao } from "@/lib/sessao";
import { apelidoDoEndereco } from "@/lib/empresa";

export const metadata = { title: "Recados da TV" };
export const dynamic = "force-dynamic";

// Recados que aparecem na TV da cozinha quando não há pedido do rodízio
// (a TV vira relógio + painel de recados).
export default async function RecadosTvPage() {
  const recados = await listarRecadosTv();
  // Links das TVs do rodízio: só o dono vê, e só no endereço da própria casa
  // (a chave é uma só no servidor; não aparece em endereço de outra empresa).
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const chave = (process.env.RODIZIO_TV_CHAVE ?? "").trim();
  const souDono = (await perfilDaSessao())?.papel === "dono";
  const links: LinkTv[] = [];
  if (souDono && chave && host && apelidoDoEndereco(host) === null) {
    const origem = `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
    const q = `?chave=${encodeURIComponent(chave)}`;
    links.push(
      { nome: "TV da cozinha", paraQue: "Pizzas pedidas do rodízio, delivery e, sem pedido, o cardápio do dia e os recados.", url: `${origem}/tv${q}` },
      { nome: "TV da saída do rodízio", paraQue: "Pros garçons: mapa do salão com grelhados, observações e atenção de cada mesa, e as pizzas com a mesa.", url: `${origem}/tv/saida${q}` },
    );
  }
  return (
    <div className="pagina">
      <Link href="/cozinha" className="btn-mini">← Tablet da cozinha</Link>
      <h1 className="mt-2 titulo-pagina"><Icone nome="tv" tamanho={20} className="mr-2" /> Recados da TV</h1>
      <p className="mb-4 mt-1 text-sm text-texto-suave">
        Quando não tem pedido do rodízio, a TV da cozinha mostra o relógio, a data e estes recados (até 5 ativos). Um recado com data “até” some sozinho depois dela.
      </p>
      {links.length > 0 && <LinksDasTvs links={links} />}
      <RecadosClient inicial={recados} />
    </div>
  );
}
