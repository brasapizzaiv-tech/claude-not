import Link from "next/link";
import { Explicacao, Numeros } from "@/components/painel-pecas";
import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro, conferir } from "@/lib/supabase/todas";
import { faixaDeHora, porcento, quando, situacaoDoEnvio, voltou } from "@/lib/campanhas-tela";
import { situacaoDoCupom, type Cupom } from "@/lib/cupons-tela";
import { hojeSP } from "@/lib/etiqueta-vencimentos";
import { moedaBR } from "@/lib/format";
import { listarModelosCompletos } from "@/lib/whatsapp";
import { GATILHOS, explicarFalhaWpp } from "@/lib/whatsapp-catalogo";
import { GATILHO_TESTE } from "@/lib/wpp-botao";
import { JANELA_H, SAIU_OK, retorno, vendasDepois, type EnvioRetorno } from "@/lib/wpp-retorno";
import type { LinhaDeEnvio } from "../campanhas/envios";
import { Gatilhos, type GatilhoSalvo, type NumerosGatilho } from "./gatilhos-client";

export const metadata = { title: "Gatilhos automáticos · Delivery" };
export const dynamic = "force-dynamic";

type EnvioBase = EnvioRetorno & { gatilho: string };
type Ultimo = EnvioBase & { nome: string | null; telefone: string; erro: string | null };
const AVISO = "mb-4 rounded-controle bg-urgente-fundo px-3.5 py-3 text-[14.5px] text-urgente-texto";
const trintaDiasAtras = () => new Date(Date.now() - 30 * 86400000).toISOString();

export default async function GatilhosPage() {
  const supabase = await createClient(), desde = trintaDiasAtras();
  const [mods, { data: gRows }, { data: cupRows }, { data: cfg }, envios30, { data: ultRows }] = await Promise.all([
    listarModelosCompletos(),
    supabase.from("wpp_gatilhos").select("chave, ativo, modelo, idioma, variaveis, dias, cupom, imagem_url").then(conferir),
    supabase.from("cupons").select("id, codigo, tipo, valor, minimo, validade, max_usos, usos, ativo, uma_vez_por_cliente").eq("ativo", true).order("codigo").then(conferir),
    supabase.from("wpp_config").select("intervalo_auto_dias, auto_hora_ini, auto_hora_fim, preco_marketing").maybeSingle().then(conferir),
    buscarTodasOuErro<EnvioBase>((de, ate) =>
      supabase.from("wpp_envios").select("id, gatilho, cliente_id, enviado_em, criado_em, status")
        .not("gatilho", "is", null).neq("gatilho", GATILHO_TESTE).in("status", [...SAIU_OK]).gte("enviado_em", desde)
        .order("enviado_em").order("id").range(de, ate)),
    supabase.from("wpp_envios").select("id, gatilho, cliente_id, nome, telefone, status, enviado_em, criado_em, erro").not("gatilho", "is", null).neq("gatilho", GATILHO_TESTE).order("criado_em", { ascending: false }).limit(40).then(conferir),
  ]);
  const ultimos = (ultRows as Ultimo[] | null) ?? [];
  // Quem comprou depois da mensagem (os 30 dias e a lista de últimos envios).
  const vendas = await vendasDepois(supabase, [...new Map<string, EnvioRetorno>([...envios30, ...ultimos].map((e) => [e.id, e])).values()]);
  const numeros: Record<string, NumerosGatilho> = {}, tot: NumerosGatilho = { enviadas: 0, compraram: 0, valor: 0 };
  for (const e of envios30) {
    const v = vendas.get(e.id);
    for (const s of [(numeros[e.gatilho] ??= { enviadas: 0, compraram: 0, valor: 0 }), tot]) {
      s.enviadas++;
      if (v) { s.compraram++; s.valor += v.valor; }
    }
  }
  const salvos: Record<string, GatilhoSalvo> = Object.fromEntries(((gRows ?? []) as (GatilhoSalvo & { chave: string })[]).map((g) => [g.chave, g]));
  const c = cfg as { intervalo_auto_dias: number; auto_hora_ini: string; auto_hora_fim: string; preco_marketing: number | null } | null;
  const preco = c?.preco_marketing != null ? Number(c.preco_marketing) : null, ret = retorno(tot.enviadas, tot.valor, preco);
  const titulo = Object.fromEntries(GATILHOS.map((g) => [g.chave, g.titulo])), agora = Date.parse(new Date().toISOString()), hoje = hojeSP(), cupons = (cupRows as Cupom[] | null) ?? [];
  // Gatilho ligado mandando um cupom vencido ou esgotado: o cliente recebe um
  // código que o app recusa (aconteceu numa campanha em 12/12/2026).
  const ruins = Object.entries(salvos).filter(([, g]) => { const x = g.ativo && cupons.find((y) => y.codigo === g.cupom); return !!x && situacaoDoCupom(x, hoje) !== "valendo"; });

  const envios: LinhaDeEnvio[] = ultimos.map((e) => {
    const v = vendas.get(e.id), em = e.enviado_em ?? e.criado_em, saiu = (SAIU_OK as readonly string[]).includes(e.status);
    return {
      id: e.id, quem: e.nome ?? e.telefone, sobre: `${titulo[e.gatilho] ?? e.gatilho}, ${quando(em)}`, situacao: situacaoDoEnvio(e, v?.valor ?? null),
      detalhe: v ? `${v.rotulo[0].toUpperCase()}${v.rotulo.slice(1)}, ${quando(v.em)}` : e.status === "falha" ? explicarFalhaWpp(e.erro).titulo : saiu ? (agora - Date.parse(em) > JANELA_H * 3600000 ? "Não comprou" : "Ainda não comprou") : undefined,
    };
  });

  return (
    <div className="pagina">
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0">
          <h1 className="titulo-pagina">Gatilhos automáticos</h1>
          <p className="mt-0.5 text-[15px] text-texto-suave">Saem das {faixaDeHora(c?.auto_hora_ini ?? "10:00", c?.auto_hora_fim ?? "20:00")}{c?.intervalo_auto_dias ? `, no máximo uma a cada ${c.intervalo_auto_dias} dias por cliente` : ""}.</p>
        </div>
        <Explicacao botao="Como contamos" titulo="Como contamos as vendas" className="btn-secundario max-sm:flex-1">
          <p>Conta como venda quando o cliente comprou em até {JANELA_H / 24} dias depois de receber a mensagem: no delivery, no app ou no balcão com o nome na comanda. Pedido de convênio não conta.</p>
          <p>O retorno é quanto essas pessoas compraram para cada R$ 1,00 gasto na Meta.</p>
        </Explicacao>
        <Link href="/delivery/whatsapp" className="btn-secundario max-sm:flex-1">Horário e limites</Link>
      </div>
      {!mods.ok && <p role="alert" className={AVISO}>Não consegui ler os modelos na Meta: {mods.erro}</p>}
      {ruins.length > 0 && <p role="alert" className={AVISO}>{ruins.map(([chave, g]) => `“${titulo[chave] ?? chave}” está mandando o cupom ${g.cupom}, que venceu ou esgotou`).join("; ")}. Quem recebe não consegue usar. Mude o cupom no gatilho ou a data em <Link href="/delivery/cupons" className="link">Cupons</Link>.</p>}
      <Numeros itens={[
        { nome: "Enviadas em 30 dias", valor: tot.enviadas.toLocaleString("pt-BR") },
        { nome: "Compraram", valor: String(tot.compraram), sobre: porcento(tot.compraram, tot.enviadas) || undefined },
        { nome: "Vendas", valor: moedaBR(tot.valor), destaque: true },
        { nome: "Custo na Meta", valor: ret ? moedaBR(ret.custo) : "Falta o preço" },
        { nome: "Retorno", valor: voltou(ret?.porReal) ?? "Sem conta", sobre: "para cada R$ 1,00" },
      ]} />
      {preco == null && <p className="mb-4 rounded-controle bg-aviso-fundo px-3.5 py-3 text-[14.5px] text-aviso-texto">Para ver o custo e o retorno, informe o preço por mensagem em <Link href="/delivery/whatsapp" className="link">Modelos e limites</Link>.</p>}
      <Gatilhos modelos={mods.ok ? mods.modelos : []} salvos={salvos} cupons={cupons} hoje={hoje} numeros={numeros} preco={preco} envios={envios} />
    </div>
  );
}
