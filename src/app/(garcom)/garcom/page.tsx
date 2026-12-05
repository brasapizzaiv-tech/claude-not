import Link from "next/link";
import { Icone } from "@/components/icone";
import { sessaoGarcom, destinoSemSessaoGarcom } from "@/lib/garcom-auth";
import { redirect } from "next/navigation";
import { BuscaComanda } from "./busca";
import { lerMesasPuladas, numerosDasMesas } from "@/lib/mesas";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const quando = (iso: string) =>
  new Date(iso).toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });

type ItRow = {
  criado_colab_id: string | null;
  descricao: string;
  qtd: number;
  preco_unit: number;
  criado_em: string;
  lancamento_id: string | null;
  criado_por: string | null;
  comanda_id: string;
};

type Grupo = {
  key: string;
  mesa: string;
  numero: number;
  quando: string;
  quem: string;
  total: number;
  itens: { desc: string; qtd: number; preco: number }[];
};

export default async function GarcomPage() {
  const sessao = await sessaoGarcom();
  if (!sessao) redirect(await destinoSemSessaoGarcom());
  const supabase = sessao.db;
  const [{ data: abertas }, { data: cfgRows }, { data: itRows }] = await Promise.all([
    supabase.from("pdv_comandas").select("id, numero, mesa").eq("status", "aberta").order("numero"),
    supabase.from("pdv_config").select("chave, valor"),
    supabase
      .from("pdv_comanda_itens")
      .select("descricao, qtd, preco_unit, criado_em, lancamento_id, criado_por, criado_colab_id, comanda_id")
      .order("criado_em", { ascending: false })
      .limit(150),
  ]);
  const cfg: Record<string, string> = {};
  for (const r of cfgRows ?? []) cfg[r.chave] = r.valor;
  const qtdMesas = Number(cfg.qtd_mesas || 40);

  const porMesa = new Map<string, number[]>();
  for (const c of (abertas as { numero: number; mesa: string | null }[]) ?? []) {
    const nome = c.mesa || "Balcão";
    porMesa.set(nome, [...(porMesa.get(nome) ?? []), c.numero]);
  }

  const nomes = ["Balcão", ...numerosDasMesas(qtdMesas, lerMesasPuladas(cfg.mesas_puladas)).map((n) => `Mesa ${n}`), "Balança"];
  for (const nome of porMesa.keys()) if (!nomes.includes(nome)) nomes.push(nome);

  // Histórico geral de lançamentos (agrupado por pedido), com quem lançou.
  const items = (itRows as ItRow[]) ?? [];
  const comIds = [...new Set(items.map((i) => i.comanda_id))];
  const userIds = [...new Set(items.map((i) => i.criado_por).filter(Boolean))] as string[];
  const colabIds = [...new Set(items.map((i) => i.criado_colab_id).filter(Boolean))] as string[];
  const [{ data: comInfo }, { data: profs }, { data: colabs }] = await Promise.all([
    comIds.length
      ? supabase.from("pdv_comandas").select("id, numero, mesa").in("id", comIds)
      : Promise.resolve({ data: [] as { id: string; numero: number; mesa: string | null }[] }),
    userIds.length
      ? supabase.from("profiles").select("id, nome").in("id", userIds)
      : Promise.resolve({ data: [] as { id: string; nome: string }[] }),
    colabIds.length
      ? supabase.from("colaboradores").select("id, nome").in("id", colabIds)
      : Promise.resolve({ data: [] as { id: string; nome: string }[] }),
  ]);
  const comMap = new Map((comInfo ?? []).map((c) => [c.id, c]));
  const nomeMap = new Map([...(profs ?? []), ...(colabs ?? [])].map((p) => [p.id, p.nome]));

  const grupos: Grupo[] = [];
  const idx = new Map<string, Grupo>();
  for (const it of items) {
    const key = it.lancamento_id || `${it.comanda_id}|${it.criado_em}`;
    let g = idx.get(key);
    if (!g) {
      const c = comMap.get(it.comanda_id);
      g = {
        key,
        mesa: c?.mesa || "Balcão",
        numero: c?.numero ?? 0,
        quando: it.criado_em,
        quem: it.criado_por ? nomeMap.get(it.criado_por) || "—" : it.criado_colab_id ? nomeMap.get(it.criado_colab_id) || "—" : "",
        total: 0,
        itens: [],
      };
      idx.set(key, g);
      grupos.push(g);
    }
    g.itens.push({ desc: it.descricao, qtd: Number(it.qtd), preco: Number(it.preco_unit) });
    g.total += Number(it.qtd) * Number(it.preco_unit);
  }
  const historico = grupos.slice(0, 40);

  return (
    <div className="area-segura min-h-screen bg-painel-fundo p-2 text-texto">
      <div className="flex items-center justify-between px-1 py-2">
        <h1 className="flex items-center gap-2 font-numero text-2xl font-bold tracking-apertada"><Icone nome="garcom" tamanho={19} /> Mesas</h1>
        {sessao.viaColab && sessao.avulso && <span className="text-xs text-texto-suave">{sessao.nome}</span>}
        {sessao.viaColab && !sessao.avulso && sessao.token && (
          <Link href={`/eu/${sessao.token}`} className="link">{sessao.nome} · voltar pro meu app</Link>
        )}
      </div>
      <BuscaComanda mesas={nomes} />
      {/* Mesmo código de cor do painel: laranja = ocupada, neutra = livre. */}
      <div className="mb-2 flex gap-4 px-1 text-xs text-texto-suave">
        <span className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-[5px] bg-primaria" /> Ocupada</span>
        <span className="flex items-center gap-1.5"><span className="h-3.5 w-3.5 rounded-[5px] bg-superficie-suave shadow-[inset_0_0_0_1px_var(--borda)]" /> Livre</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {nomes.map((nome) => {
          const comandas = porMesa.get(nome) ?? [];
          const ocupada = comandas.length > 0;
          return (
            <Link
              key={nome}
              href={`/garcom/mesa/${encodeURIComponent(nome)}`}
              className="cartao flex min-h-[84px] flex-col p-2"
            >
              <span className={`rounded-mesa px-2 py-1.5 text-center text-sm font-bold ${ocupada ? "bg-primaria text-marca-sobre-primaria shadow-brilho" : "bg-superficie-suave text-texto-suave"}`}>
                {nome}
              </span>
              {ocupada && (
                <div className="mt-1 flex flex-wrap gap-1">
                  {comandas.map((n) => (
                    <span key={n} className="pilula">#{n}</span>
                  ))}
                </div>
              )}
            </Link>
          );
        })}
      </div>

      {/* Histórico geral de lançamentos, em ordem (mais recentes primeiro) */}
      <h2 className="flex items-center gap-2 px-1 pb-2 pt-5 text-lg font-bold"><Icone nome="cupom" tamanho={17} /> Últimos lançamentos</h2>
      {historico.length === 0 ? (
        <p className="px-1 pb-6 text-sm text-texto-fraco">Nenhum lançamento ainda.</p>
      ) : (
        <div className="space-y-2 pb-6">
          {historico.map((g) => (
            <div key={g.key} className="cartao p-3">
              <div className="mb-1 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-texto">
                  {g.mesa}
                  {g.numero ? ` · Comanda ${g.numero}` : ""}
                </span>
                <span className="shrink-0 text-texto-suave">
                  {g.quem ? `${g.quem} · ` : ""}
                  {quando(g.quando)}
                </span>
              </div>
              <div className="space-y-0.5 text-sm text-texto">
                {g.itens.map((it, i) => (
                  <div key={i} className="flex justify-between gap-2">
                    <span className="min-w-0 flex-1 whitespace-pre-line">{Number.isInteger(Number(it.qtd)) ? `${it.qtd}× ` : ""}{it.desc}</span>
                    {it.preco > 0 && <span className="shrink-0 text-texto-suave">{brl(it.qtd * it.preco)}</span>}
                  </div>
                ))}
              </div>
              {g.total > 0 && (
                <div className="mt-1 border-t border-borda pt-1 text-right font-numero text-sm font-bold text-texto">
                  {brl(g.total)}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
