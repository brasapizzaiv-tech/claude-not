import { Icone } from "@/components/icone";
import { createClient } from "@/lib/supabase/server";
import { calculadoraInstalada } from "@/lib/fiscal/calculadora";
import type { Oficial } from "@/lib/fiscal/reforma";
import { buscarTodas } from "@/lib/supabase/todas";
import { PerfisClient, type Perfil, type Categoria, type ItemCard } from "./perfis-client";

export const metadata = { title: "Perfis fiscais" };

export default async function PerfisFiscaisPage({ searchParams }: { searchParams: Promise<{ ver?: string }> }) {
  const { ver } = await searchParams;
  const supabase = await createClient();
  const [{ data: perfis }, { data: cats }, itens, { data: cfg }, { data: oficiais }] = await Promise.all([
    supabase.from("perfis_fiscais").select("id, nome, ncm, cest, cfop, csosn, origem, unidade, pis_cst, cofins_cst, homologado, obs, ativo, is_cst, is_classificacao, ibs_cbs_cst, ibs_cbs_classificacao, c_ativ_sn").order("nome"),
    supabase.from("pdv_categorias").select("id, nome, perfil_fiscal_id").order("ordem"),
    buscarTodas<ItemCard>((de, ate) => supabase.from("pdv_itens").select("id, nome, categoria, perfil_fiscal_id").eq("ativo", true).order("nome").order("id").range(de, ate)),
    supabase.from("config_fiscal").select("chave, valor").in("chave", ["ncm_buffet", "cfop_padrao", "csosn_padrao"]),
    supabase.from("fiscal_tabelas_oficiais").select("lista, codigo, descricao, grupo, modelos").in("lista", ["cst_ibscbs", "cclasstrib", "cativsn"]).order("codigo"),
  ]);
  // Só o que vale para NFC-e (modelo 65), o documento do caixa.
  const lista = (nome: string): Oficial[] =>
    (oficiais ?? []).filter((o) => o.lista === nome && (nome === "cst_ibscbs" || o.modelos?.includes("65")));
  const classes = lista("cclasstrib");
  const c: Record<string, string> = {};
  for (const r of cfg ?? []) c[r.chave] = r.valor ?? "";

  return (
    <div className="pagina">
      <h1 className="titulo-pagina"><Icone nome="cupom" tamanho={20} className="mr-2" /> Perfis fiscais</h1>
      <p className="mb-6 mt-1 text-sm text-texto-suave">
        Em vez de preencher NCM/CFOP/CSOSN produto por produto: crie um perfil e aplique na categoria inteira do cardápio. A NFC-e usa o perfil de cada item.
      </p>
      <PerfisClient
        perfis={(perfis as Perfil[]) ?? []}
        categorias={(cats as Categoria[]) ?? []}
        itens={itens}
        oficiais={{ classes, csts: lista("cst_ibscbs").filter((s) => classes.some((k) => k.grupo === s.codigo)), atividades: lista("cativsn") }}
        podeTestar={calculadoraInstalada()}
        verSemPerfil={ver === "sem-perfil"}
        padrao={{ ncm: c.ncm_buffet || "21069090", cfop: c.cfop_padrao || "5102", csosn: c.csosn_padrao || "102" }}
      />
    </div>
  );
}
