import type { Metadata } from "next";
import { lerTempos } from "@/lib/delivery-tempos";
import { soRetiradaAte } from "@/lib/delivery-so-retirada";
import { emFalta } from "@/lib/sabor-em-falta";
import { createAdminClient } from "@/lib/supabase/admin";
import { empresaAtualId } from "@/lib/empresa";
import { disponivelAgora, type Horarios } from "@/lib/disponibilidade";
import { pixConfigurado } from "@/lib/pix";
import { listarFormas } from "@/lib/formas-pagamento-server";
import { estadoDelivery, lerConfigHorarios, slotsAgendamento, textoAbertura, turnoAberto } from "@/lib/delivery-horarios";
import { fechadosDoDelivery } from "@/lib/feriados-fechados";
import { PedirClient } from "./pedir-client";
import { lerMarca } from "@/lib/marca";
import { carregarVitrine } from "@/lib/vitrine";
import { buscarTodas } from "@/lib/supabase/todas";
import { garantirMarmitasDeHoje } from "@/lib/marmitas-do-cardapio";
import { lerConfigPizzas, pizzasAgora } from "@/lib/pizzas-horario";
import { aPartirDosCombos, type EtapaPreco } from "@/lib/combo-preco";
import { lerModoTaxa } from "@/lib/delivery-areas";
import { lerCidades } from "@/lib/delivery-cidades";

export async function generateMetadata(): Promise<Metadata> {
  const { nome } = await lerMarca();
  return { title: `Peça online · ${nome}`, description: "Monte seu pedido e receba em casa ou retire no balcão." };
}
export const dynamic = "force-dynamic";

export default async function PedirPage() {
  const admin = createAdminClient();

  // O cardápio é montado com a chave administrativa (o cliente não faz
  // login), que passa por cima das regras do banco. Sem o filtro por empresa
  // em cada consulta, ele mostraria os itens de todos os restaurantes
  // misturados. A empresa vem do endereço da página.
  const empresaId = await empresaAtualId();
  if (!empresaId) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-painel-fundo p-6 text-center">
        <p className="text-texto-suave">Não consegui identificar o restaurante deste endereço.</p>
      </div>
    );
  }

  // 1º acesso do dia: as marmitas passam a oferecer os pratos do cardápio de hoje.
  await garantirMarmitasDeHoje(admin, empresaId);
  const desde = new Date(new Date().getTime() - 60 * 86400000).toISOString();
  const [
    { data: itensRows }, { data: catRows }, { data: gruposItem },
    { data: tamanhos }, { data: sabores }, { data: saborPrecos }, { data: bordas }, { data: bordaPrecos },
    { data: grupos }, { data: opcoes }, { data: cfg }, { data: vendidos },
  ] = await Promise.all([
    admin.from("pdv_itens").select("id, nome, categoria, preco, promo_preco, foto_url, foto_mini_url, descricao, horarios, combo").eq("ativo", true).eq("canal_app", true).eq("disponivel", true).order("ordem", { nullsFirst: false }).order("nome").eq("empresa_id", empresaId),
    admin.from("pdv_categorias").select("nome, ordem, horarios, canal_app, disponivel").order("ordem").eq("empresa_id", empresaId),
    admin.from("pdv_item_grupos").select("item_id").eq("empresa_id", empresaId),
    admin.from("pdv_pizza_tamanhos").select("id, nome, max_sabores, fatias, ordem").order("ordem").eq("empresa_id", empresaId),
    admin.from("pdv_pizza_sabores").select("id, nome, foto_url, foto_mini_url, descricao, novo, em_falta_ate").eq("ativo", true).order("ordem").eq("empresa_id", empresaId),
    admin.from("pdv_pizza_sabor_precos").select("sabor_id, tamanho_id, preco").eq("empresa_id", empresaId),
    admin.from("pdv_pizza_bordas").select("id, nome").eq("ativo", true).order("ordem").eq("empresa_id", empresaId),
    admin.from("pdv_pizza_borda_precos").select("borda_id, tamanho_id, preco").eq("empresa_id", empresaId),
    admin.from("pdv_item_grupos").select("id, item_id, nome, min, max, permite_repetir, media, ordem").order("ordem").eq("empresa_id", empresaId),
    // Em blocos: com os combos as opções passam de 1000 (o PostgREST corta).
    buscarTodas((de, ate) => admin.from("pdv_item_opcoes").select("id, grupo_id, nome, preco, sabor_id").eq("ativo", true).order("ordem").order("id").eq("empresa_id", empresaId).range(de, ate)).then((data) => ({ data })),
    admin.from("delivery_config").select("aberto, tempo_preparo_min, aviso, config, taxa_base").eq("empresa_id", empresaId).maybeSingle(),
    admin.from("pdv_comanda_itens").select("item_id").not("item_id", "is", null).gte("criado_em", desde).order("criado_em", { ascending: false }).limit(1000).eq("empresa_id", empresaId),
  ]);

  // "Taxa a partir de": pelo jeito de cobrar que o restaurante escolheu. Por
  // área é a área mais barata; pela distância, a taxa base. (Antes mostrava
  // sempre a taxa base, mesmo com a cobrança por área — 07/12/2026.)
  const { data: areasRows } = await admin.from("delivery_areas").select("valor").eq("ativo", true).eq("empresa_id", empresaId);
  const valoresArea = ((areasRows as { valor: number }[] | null) ?? []).map((a) => Number(a.valor)).filter((v) => Number.isFinite(v));
  const taxaMinima = lerModoTaxa((cfg as { config?: unknown } | null)?.config, valoresArea.length > 0) === "area"
    ? (valoresArea.length ? Math.min(...valoresArea) : 0)
    : Number((cfg as { taxa_base?: number } | null)?.taxa_base ?? 0);

  // Horários de disponibilidade (categoria e item) — só o que está no horário
  // aparece pro cliente agora.
  const agora = new Date().getTime();
  const cats = ((catRows as { nome: string; horarios: Horarios; canal_app: boolean; disponivel: boolean }[]) ?? []);
  const catHorarios = new Map(cats.map((c) => [c.nome, c.horarios]));
  // Categoria desligada pro App ou indisponível esconde os produtos dela.
  const catBloqueada = new Set(cats.filter((c) => c.canal_app === false || c.disponivel === false).map((c) => c.nome));
  const itens = ((itensRows as { id: string; nome: string; categoria: string | null; preco: number; promo_preco: number | null; foto_url: string | null; foto_mini_url: string | null; descricao: string | null; horarios: Horarios; combo: boolean }[]) ?? [])
    .filter((i) => !catBloqueada.has(i.categoria || "Outros"))
    .filter((i) => disponivelAgora(i.horarios, agora))
    .filter((i) => disponivelAgora(catHorarios.get(i.categoria || "Outros") ?? null, agora))
    .map((i) => {
      const promo = Number(i.promo_preco ?? 0);
      return {
        id: i.id, nome: i.nome, categoria: i.categoria || "Outros",
        preco: promo > 0 ? promo : Number(i.preco) || 0,
        preco_antigo: promo > 0 ? Number(i.preco) || 0 : null,
        // Miniatura quando existe (DES-006): o app mostra a foto pequena.
        foto_url: i.foto_mini_url ?? i.foto_url, descricao: i.descricao, combo: !!i.combo,
      };
    });
  // Combo (migration 0263): o card mostra "a partir de" (o mais barato de cada etapa).
  const aPartir = aPartirDosCombos(itens, (grupos as (EtapaPreco & { item_id: string })[]) ?? [], (opcoes as { grupo_id: string; preco: number }[]) ?? []);
  for (const i of itens as (typeof itens[number] & { a_partir?: number | null })[]) if (aPartir.has(i.id)) i.a_partir = aPartir.get(i.id);

  // Pizzas fora do horário (ou desligadas): somem a seção, as Novidades e os destaques.
  const { data: cfgPizzas } = await admin.from("pdv_config").select("chave, valor").eq("empresa_id", empresaId).like("chave", "pizzas_%");
  const temPizzas = pizzasAgora(lerConfigPizzas(Object.fromEntries(((cfgPizzas as { chave: string; valor: string }[] | null) ?? []).map((r) => [r.chave, r.valor]))), agora);
  const pizzaTam = temPizzas ? ((tamanhos as { id: string; nome: string; max_sabores: number; fatias: number | null }[]) ?? []) : [];
  // Sabor "em falta hoje" some do montador e dos combos (28/11/2026).
  const emFaltaIds = new Set(((sabores as { id: string; em_falta_ate: string | null }[]) ?? []).filter((s) => emFalta(s.em_falta_ate, agora)).map((s) => s.id));
  const pizzaSab = temPizzas
    ? ((sabores as { id: string; nome: string; foto_url: string | null; foto_mini_url: string | null; descricao: string | null; novo: boolean | null; em_falta_ate: string | null }[]) ?? [])
      .filter((s) => !emFaltaIds.has(s.id))
      .map(({ foto_mini_url, em_falta_ate: _f, ...s }) => { void _f; return { ...s, foto_url: foto_mini_url ?? s.foto_url }; })
    : [];

  // Horários: aberto pra agora? dá pra agendar? quais horários (e quais lotaram)?
  const ligado = (cfg as { aberto?: boolean } | null)?.aberto !== false;
  const hcfg = lerConfigHorarios((cfg as { config?: unknown } | null)?.config);
  // Dia marcado "Fechado" em Feriados não aceita pedido, nem agendado.
  const fechados = await fechadosDoDelivery(admin, empresaId, agora);
  const estado = estadoDelivery(hcfg, agora, fechados);
  // A lista vai com a folga do tipo mais rápido; a tela filtra pelo tipo escolhido.
  const temposHoje = lerTempos(cfg as { tempo_preparo_min?: number; config?: unknown } | null);
  const slots = slotsAgendamento(hcfg, agora, Math.min(temposHoje.entrega, temposHoje.retirada), fechados);
  const ocupacao = new Map<string, number>();
  if (slots.length) {
    const { data: ags } = await admin
      .from("delivery_pedidos")
      .select("agendado_para")
      .gte("agendado_para", slots[0].iso)
      .lte("agendado_para", slots[slots.length - 1].iso)
      .neq("status", "cancelado");
    for (const a of (ags as { agendado_para: string }[]) ?? []) {
      const k = new Date(a.agendado_para).toISOString();
      ocupacao.set(k, (ocupacao.get(k) ?? 0) + 1);
    }
  }
  const horario = {
    livre: ligado && estado.livre,
    fechaEm: estado.fechaEm,
    proximaAbertura: estado.proximaAbertura?.texto ?? null,
    quandoAbre: textoAbertura(estado) || null,
    podeAgendar: ligado && slots.length > 0,
    aceitaPedido: ligado && turnoAberto(hcfg, agora, fechados) !== null,
    slots: slots.map((s) => ({ iso: s.iso, label: s.label, turno: s.turno, lotado: hcfg.maxPorHorario > 0 && (ocupacao.get(s.iso) ?? 0) >= hcfg.maxPorHorario })),
    pedidoMinimo: hcfg.pedidoMinimo,
    antecedenciaMin: hcfg.antecedenciaMin,
    agora,
  };

  // "Os mais vendidos": itens do cardápio mais lançados nos últimos 60 dias.
  const cont = new Map<string, number>();
  for (const v of (vendidos as { item_id: string }[]) ?? []) cont.set(v.item_id, (cont.get(v.item_id) ?? 0) + 1);
  // Bebida sai muito no salão, mas na vitrine do delivery o lugar é da comida.
  const ehBebida = (cat: string | null) => /bebid|refri|suco|cervej|[aá]gua|drink|vinho|chop|energ|cafe|café|ch[aá]/i.test(cat ?? "");
  const ehBalcao = (cat: string | null) => /doce|bala|chiclete|gulosei|sobremesa/i.test(cat ?? "");
  const maisVendidos = itens
    .filter((i) => cont.has(i.id) && !ehBebida(i.categoria) && !ehBalcao(i.categoria) && Number(i.preco) >= 10)
    .sort((a, b) => (cont.get(b.id) ?? 0) - (cont.get(a.id) ?? 0))
    .slice(0, 6)
    .map((i) => i.id);
  const comItens = new Set(itens.map((i) => i.categoria));
  const ordenadas = ((catRows as { nome: string }[]) ?? []).map((c) => c.nome).filter((c) => comItens.has(c));
  const categorias = [...ordenadas, ...[...comItens].filter((c) => !ordenadas.includes(c)).sort()];
  // Vitrine do app (destaques, sugestões e cupons dos gatilhos) — /delivery/vitrine.
  const vitrine = await carregarVitrine(admin, empresaId, new Set(itens.map((i) => i.id)), {
    tamanhos: new Set(pizzaTam.map((t) => t.id)),
    sabores: new Set(pizzaSab.map((t) => t.id)),
  });
  // Casa fechada: quem está só olhando não "ficou parado" nem "abandonou" nada,
  // então esses dois cupons não aparecem (Rafael, 17/12/2026).
  if (!horario.aceitaPedido) { vitrine.gatilhos.parado = null; vitrine.gatilhos.abandonado = null; }
  const comComplemento = new Set(((gruposItem as { item_id: string }[]) ?? []).map((g) => g.item_id));

  return (
    <PedirClient
      itens={itens}
      categorias={categorias}
      comComplemento={[...comComplemento]}
      pizza={{
        tamanhos: pizzaTam,
        sabores: pizzaSab.map((s) => ({ ...s, novo: !!s.novo })),
        saborPrecos: ((saborPrecos as { sabor_id: string; tamanho_id: string; preco: number }[]) ?? []).map((p) => ({ ...p, preco: Number(p.preco) })),
        bordas: ((bordas as { id: string; nome: string }[]) ?? []),
        bordaPrecos: ((bordaPrecos as { borda_id: string; tamanho_id: string; preco: number }[]) ?? []).map((p) => ({ ...p, preco: Number(p.preco) })),
      }}
      complementos={{
        grupos: ((grupos as { id: string; item_id: string; nome: string; min: number; max: number; permite_repetir: boolean }[]) ?? []),
        opcoes: ((opcoes as { id: string; grupo_id: string; nome: string; preco: number; sabor_id: string | null }[]) ?? []).filter((o) => !o.sabor_id || !emFaltaIds.has(o.sabor_id)).map(({ sabor_id: _s, ...o }) => { void _s; return { ...o, preco: Number(o.preco) }; }),
      }}
      aberto={horario.livre}
      horario={horario}
      tempos={temposHoje}
      soRetiradaAte={soRetiradaAte((cfg as { config?: unknown } | null)?.config)}
      taxaMinima={taxaMinima}
      cidades={lerCidades((cfg as { config?: unknown } | null)?.config)}
      aviso={((cfg as { aviso?: string | null } | null)?.aviso || "").trim() || null}
      maisVendidos={maisVendidos}
      pixAtivo={pixConfigurado()}
      formas={await listarFormas("app")}
      vitrine={vitrine}
    />
  );
}
