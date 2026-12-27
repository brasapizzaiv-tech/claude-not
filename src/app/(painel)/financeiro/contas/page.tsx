import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { modulosDaEmpresa } from "@/lib/modulos-empresa";
import { podeAcessar } from "@/lib/permissoes";
import { perfilDaSessao } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { FILTROS, buscarContas, cortarEmPartes, gruposPorDia, numerosDoTopo, somaContas, type Ordem, type Recorte } from "@/lib/contas-tela";
import { agruparContas, consultarContas, type FiltroContas } from "./consulta";
import { TelaContas } from "./tela-contas";

export const metadata = { title: "Contas a pagar" };

/** Contas que entram de cada vez em Pagas e Todas (completa o dia). */
const PARTE = 60;

export default async function ContasPagarPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const filtros = Object.fromEntries(FILTROS.flatMap((k) => (sp[k] ? [[k, sp[k]!]] : []))) as FiltroContas;
  // Filtrar por dia de pagamento só faz sentido em contas pagas.
  const situacao = sp.status === "pagas" || sp.status === "todas" ? sp.status : !sp.status && (sp.pde || sp.pate) ? "pagas" : "aberto";
  const ordem = (["nome", "nome-desc", "valor", "valor-desc"].includes(sp.ordem ?? "") ? sp.ordem : "") as Ordem;
  const ver = (situacao === "aberto" && ["vencidas", "hoje", "semana"].includes(sp.ver ?? "") ? sp.ver : null) as Recorte | null;
  const busca = sp.q ?? "";
  const partes = Math.min(500, Math.max(1, Math.trunc(Number(sp.partes)) || 1));
  const hoje = hojeSP();

  const supabase = await createClient();
  const perfil = await perfilDaSessao();
  // Quem só dá baixa em boletos não lança nem muda valor.
  const podeLancar = podeAcessar("/financeiro", perfil?.papel === "dono", (perfil?.permissoes as string[] | null) ?? [], await modulosDaEmpresa(perfil?.empresa_id ?? null));

  // Os três números são de TODAS as abertas, com ou sem filtro na lista.
  const semFiltro = situacao === "aberto" && Object.keys(filtros).length === 0;
  const [{ data: catData }, abertas, filtradas] = await Promise.all([
    supabase.from("dre_categorias").select("id, nome, grupo, tipo").eq("ativo", true).order("ordem"),
    consultarContas({}),
    semFiltro ? null : consultarContas({ ...filtros, status: situacao }),
  ]);
  const todasAbertas = agruparContas(abertas);
  const contas = filtradas ? agruparContas(filtradas) : todasAbertas;

  // Em aberto vai inteira (a busca é na hora). Pagas e Todas são milhares: a busca e o
  // total saem daqui, e a tela recebe só as partes que a pessoa abriu.
  let parte: React.ComponentProps<typeof TelaContas>["parte"] = null;
  if (situacao !== "aberto") {
    const achadas = buscarContas(contas, busca);
    parte = { ...cortarEmPartes(gruposPorDia(achadas, situacao, hoje, ordem), PARTE * partes), quantas: achadas.length, total: somaContas(achadas), numero: partes };
  }

  return (
    <TelaContas
      // Busca, ordem e partes não recomeçam a tela (perderia o foco e as marcadas).
      key={`${situacao}|${ver}|${JSON.stringify(filtros)}`}
      situacao={situacao}
      filtros={filtros as Record<string, string>}
      verInicial={ver}
      ordem={ordem}
      buscaInicial={busca}
      hoje={hoje}
      numeros={numerosDoTopo(todasAbertas, hoje)}
      abertas={situacao === "aberto" ? contas : []}
      parte={parte}
      categorias={(catData as { id: string; nome: string; grupo: string; tipo: string }[] | null) ?? []}
      podeLancar={podeLancar}
    />
  );
}
