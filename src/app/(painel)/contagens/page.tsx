import type { Agendamento, ContagemLinha } from "@/lib/contagens-tela";
import { modulosDaEmpresa } from "@/lib/modulos-empresa";
import { podeAcessar } from "@/lib/permissoes";
import { perfilDaSessao } from "@/lib/sessao";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import type { Contagem } from "@/lib/types";
import { ContagensClient, type Contando, type Pessoa } from "./client";

export const metadata = { title: "Contagens" };

type Cont = Contagem & { contagem_itens: { count: number }[]; contagem_atribuicoes: { categoria_id: string; colaborador_id: string | null }[] };

export default async function ContagensPage() {
  const supabase = await createClient();
  const [lista, { data: cats }, { data: colabs }, { data: ags }, produtos, perfil] = await Promise.all([
    buscarTodasOuErro<Cont>((de, ate) => supabase.from("contagens").select("*, contagem_itens(count), contagem_atribuicoes(categoria_id, colaborador_id)").order("criado_em", { ascending: false }).order("id").range(de, ate)),
    supabase.from("categorias").select("id, nome").order("nome").then(conferir),
    supabase.from("colaboradores").select("id, nome, whatsapp").eq("ativo", true).order("nome").then(conferir),
    supabase.from("contagem_agendamentos").select("*").order("criado_em").then(conferir),
    buscarTodasOuErro<{ id: string; categoria_id: string | null }>((de, ate) => supabase.from("produtos").select("id, categoria_id").eq("ativo", true).order("id").range(de, ate)),
    perfilDaSessao(),
  ]);
  // Nas abertas, quais produtos já foram contados (para o total e para cada pessoa).
  const abertas = lista.filter((c) => c.status !== "finalizada");
  const contados = abertas.length
    ? await buscarTodasOuErro<{ contagem_id: string; produto_id: string }>((de, ate) => supabase.from("contagem_itens").select("contagem_id, produto_id").in("contagem_id", abertas.map((c) => c.id)).order("id").range(de, ate))
    : [];
  const daContagem = new Map<string, Set<string>>();
  for (const i of contados) daContagem.set(i.contagem_id, (daContagem.get(i.contagem_id) ?? new Set()).add(i.produto_id));

  const categorias = (cats ?? []) as { id: string; nome: string }[], pessoas = (colabs ?? []) as Pessoa[];
  const nomeCat = new Map(categorias.map((c) => [c.id, c.nome])), nomePessoa = new Map(pessoas.map((p) => [p.id, p.nome]));
  const linhas: ContagemLinha[] = lista.map((c) => {
    const secoes = new Set(c.contagem_atribuicoes.map((a) => a.categoria_id)), feitos = daContagem.get(c.id);
    const dela = secoes.size ? produtos.filter((p) => p.categoria_id && secoes.has(p.categoria_id)) : produtos, finalizada = c.status === "finalizada";
    return {
      id: c.id, nome: c.descricao ?? "Contagem", data: c.data, finalizada, secoes: secoes.size, pessoas: new Set(c.contagem_atribuicoes.map((a) => a.colaborador_id).filter(Boolean)).size,
      contados: finalizada ? c.contagem_itens?.[0]?.count ?? 0 : dela.filter((p) => feitos?.has(p.id)).length, total: finalizada ? c.contagem_itens?.[0]?.count ?? 0 : dela.length,
    };
  });

  // Quem está contando: a contagem dividida mais nova que ainda não terminou.
  const viva = abertas.find((c) => c.contagem_atribuicoes.some((a) => a.colaborador_id));
  let contando: Contando | null = null;
  if (viva) {
    const porPessoa = new Map<string, string[]>();
    for (const a of viva.contagem_atribuicoes) if (a.colaborador_id) porPessoa.set(a.colaborador_id, [...(porPessoa.get(a.colaborador_id) ?? []), a.categoria_id]);
    contando = {
      id: viva.id, nome: viva.descricao ?? "Contagem",
      pessoas: [...porPessoa].map(([id, cs]) => {
        const meus = produtos.filter((p) => p.categoria_id && cs.includes(p.categoria_id));
        return { id, nome: nomePessoa.get(id) ?? "Pessoa desativada", secoes: cs.map((c) => nomeCat.get(c) ?? "").filter(Boolean).join(", "), contados: meus.filter((p) => daContagem.get(viva.id)?.has(p.id)).length, total: meus.length };
      }).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")),
    };
  }
  const abreCotacoes = podeAcessar("/cotacoes", perfil?.papel === "dono", (perfil?.permissoes as string[] | null) ?? [], await modulosDaEmpresa(perfil?.empresa_id ?? null));
  return <ContagensClient contagens={linhas} contando={contando} agendamentos={(ags ?? []) as Agendamento[]} categorias={categorias} pessoas={pessoas} abreCotacoes={abreCotacoes} />;
}
