import Link from "next/link";
import { Icone } from "@/components/icone";
import { exigirAcesso } from "@/lib/permissoes-server";
import { empresaAtualId } from "@/lib/empresa";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCfg } from "@/lib/marmitas-cfg";
import { addDias, agoraBR, parseLista, segundaDe } from "@/lib/marmitas-regras";
import { ERRADAS, opcoesDaVotacao, piorDia, resumoDias, resumoPratos, resumoVotos, type Avaliacao, type Opcao, type PedidoDaPessoa, type TipoErrada } from "@/lib/kern-pesquisa";
import { lerOpcoesKern } from "@/lib/kern-avisos";
import { enderecosDasFotos } from "@/lib/kern-foto";
import { Ajustes, BotaoResolver, BotaoVotacao, NovaVotacao } from "./partes";

export const metadata = { title: "Pesquisa da Kern · Delivery" };
export const dynamic = "force-dynamic";

const SEMANA = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const diaNome = (iso: string) => SEMANA[new Date(`${iso}T12:00:00Z`).getUTCDay()];
const dm = (iso: string) => `${iso.slice(8)}/${iso.slice(5, 7)}`;
const horaSP = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;

type Errada = { id: string; filial: string; numero: number | null; cliente: string; tipo: TipoErrada; comentario: string | null; foto: string | null; criado_em: string; resolvido_em: string | null; data: string };
type LinhaAvaliacao = Avaliacao & { comentario: string | null; cliente: string; filial: string; criado_em: string };
type Votacao = { id: string; opcoes: Opcao[]; ate: string; encerrada_em: string | null };

/** Uma consulta que falhou não pode virar "ninguém reclamou". */
function linhas<T>(r: { data: unknown; error: { message: string } | null }, oque: string): T[] {
  if (r.error) throw new Error(`${oque}: ${r.error.message}`);
  return (r.data ?? []) as T[];
}

// O que os funcionários da Kern responderam no app das marmitas (0371). Só o
// Brasa vê esta tela: quem administra o app pela Kern não tem acesso.
export default async function PesquisaKernPage({ searchParams }: { searchParams: Promise<{ sem?: string }> }) {
  await exigirAcesso("/delivery");
  const empresaId = await empresaAtualId();
  if (!empresaId) return null;
  const db = createAdminClient();
  const hoje = agoraBR().data;
  const estaSemana = segundaDe(hoje);
  const { sem } = await searchParams;
  const pedida = sem && /^\d{4}-\d{2}-\d{2}$/.test(sem) && !Number.isNaN(Date.parse(sem)) ? segundaDe(sem) : estaSemana;
  const ini = pedida > estaSemana ? estaSemana : pedida;
  const fim = addDias(ini, 5);
  const dias = Array.from({ length: 6 }, (_, i) => addDias(ini, i)).filter((d) => d <= hoje);

  // Uma semana dá perto de 400 marmitas: cabe folgado nas 1000 linhas.
  const [rAv, rPed, rErr, rVot, rDisp, rEquipe, cfg, opc] = await Promise.all([
    db.from("mkt_avaliacoes").select("pedido_id, data, nota, pratos, motivos, comentario, cliente, filial, criado_em").eq("empresa_id", empresaId).gte("data", ini).lte("data", fim).order("criado_em", { ascending: false }).limit(1000),
    db.from("mkt_pedidos").select("id, data, pratos, proteina, salada").eq("empresa_id", empresaId).gte("data", ini).lte("data", fim).limit(1000),
    db.from("mkt_erradas").select("id, filial, numero, cliente, tipo, comentario, foto, criado_em, resolvido_em, data").eq("empresa_id", empresaId).or(`resolvido_em.is.null,data.eq.${hoje},and(data.gte.${ini},data.lte.${fim})`).order("criado_em", { ascending: false }).limit(300),
    db.from("mkt_votacoes").select("id, opcoes, ate, encerrada_em").eq("empresa_id", empresaId).order("criado_em", { ascending: false }).limit(1),
    db.from("mkt_dispositivos").select("colaborador_id").eq("empresa_id", empresaId).limit(1000),
    db.from("dispositivos_push").select("colaborador_id, colaboradores(nome, ativo)").eq("empresa_id", empresaId).limit(1000),
    getCfg(db),
    lerOpcoesKern(db),
  ]);
  const avs = linhas<LinhaAvaliacao>(rAv, "respostas");
  const pedidos = linhas<{ id: string; data: string; pratos: string | null; proteina: string | null; salada: string | null }>(rPed, "pedidos");
  const erradas = linhas<Errada>(rErr, "marmitas erradas");
  const votacao = linhas<Votacao>(rVot, "votação")[0] ?? null;
  const celulares = new Set(linhas<{ colaborador_id: string }>(rDisp, "celulares").map((d) => d.colaborador_id)).size;
  const votos = votacao ? linhas<{ mais: string[]; tira: string[]; sugestao: string | null }>(await db.from("mkt_votos").select("mais, tira, sugestao").eq("votacao_id", votacao.id).order("atualizado_em", { ascending: false }).limit(1000), "votos") : [];

  const equipe = new Map<string, string>();
  for (const d of linhas<{ colaborador_id: string; colaboradores: { nome: string; ativo: boolean } | { nome: string; ativo: boolean }[] | null }>(rEquipe, "equipe")) {
    const c = Array.isArray(d.colaboradores) ? d.colaboradores[0] : d.colaboradores;
    if (c?.ativo) equipe.set(d.colaborador_id, c.nome);
  }
  const quemRecebe = opc.avisar.filter((id) => equipe.has(id));

  const mapa = new Map<string, PedidoDaPessoa>(pedidos.map((p) => [p.id, { id: p.id, data: p.data, pratos: parseLista(p.pratos), proteina: p.proteina ?? "", salada: p.salada && p.salada !== "0" ? (p.salada === "1" ? "Salada" : p.salada) : "" }]));
  const porDia = resumoDias(avs, dias);
  const pior = piorDia(porDia);
  const pratos = resumoPratos(avs, mapa).slice(0, 10);
  const falas = avs.filter((a) => a.comentario);
  const pendentes = erradas.filter((e) => !e.resolvido_em);
  const deHoje = pendentes.filter((e) => e.data === hoje).length;
  // Pendente primeiro; as resolvidas aparecem embaixo, para poder voltar atrás.
  const avisos = [...pendentes, ...erradas.filter((e) => e.resolvido_em)].slice(0, 12);
  const fotos = await enderecosDasFotos(db, avisos.flatMap((e) => (e.foto ? [e.foto] : [])));
  const aberta = !!votacao && !votacao.encerrada_em && votacao.ate >= hoje;
  const contagem = votacao ? resumoVotos(votos, votacao.opcoes) : [];
  const maior = Math.max(1, ...contagem.flatMap((c) => [c.mais, c.tira]));
  const sugestoes = votos.map((v) => v.sugestao).filter(Boolean) as string[];

  const TITULO = "font-numero text-[18px] font-bold tracking-tight";
  const LEGENDA = [["Boa", "bg-ok-texto"], ["Mais ou menos", "bg-borda-forte"], ["Ruim", "bg-urgente-solido"]] as const;

  return (
    <div className="pagina">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <Link href="/delivery/kern" className="btn-mini mb-3"><Icone nome="voltar" tamanho={16} /> Voltar</Link>
          <h1 className="titulo-pagina">Marmitas da Kern: o que acharam</h1>
          <p className="mt-1 text-sm text-texto-suave">
            Semana de {dm(ini)} a {dm(fim)}. {n(avs.length, "resposta", "respostas")} em {n(pedidos.filter((p) => p.data <= hoje).length, "marmita", "marmitas")}.
          </p>
        </div>
        <nav aria-label="Mudar a semana" className="flex gap-2">
          <Link href={`/delivery/kern/pesquisa?sem=${addDias(ini, -7)}`} className="btn-mini"><Icone nome="voltar" tamanho={16} /> Semana anterior</Link>
          {ini < estaSemana && <Link href={`/delivery/kern/pesquisa?sem=${addDias(ini, 7)}`} className="btn-mini">Próxima semana <Icone nome="seguir" tamanho={16} /></Link>}
        </nav>
      </div>

      <div className="grid items-start gap-4 lg:grid-cols-2">
        <section className="cartao-foco min-w-0 p-5">
          <h2 className={TITULO}>{pendentes.length ? `Marmita errada: ${pendentes.length} para resolver` : "Nenhuma marmita errada para resolver"}</h2>
          <p className="mt-0.5 text-sm text-painel-foco-suave">
            {pendentes.length > deHoje ? `${deHoje} de hoje, ${pendentes.length - deHoje} de outros dias. ` : ""}
            {!opc.errada ? "O aviso está desligado nos ajustes." : quemRecebe.length ? `Chega também no celular de ${quemRecebe.map((id) => equipe.get(id)!.split(" ")[0]).join(" e ")}.` : "Ninguém está marcado para receber no celular: escolha nos ajustes."}
          </p>
          {avisos.map((e) => (
            <div key={e.id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-t border-painel-foco-linha pt-3">
              {e.foto && (fotos.has(e.foto) ? (
                <a href={fotos.get(e.foto)} target="_blank" rel="noreferrer" className="block shrink-0" title="Abrir a foto grande">
                  {/* eslint-disable-next-line @next/next/no-img-element -- endereço assinado, muda a cada abertura */}
                  <img src={fotos.get(e.foto)} alt={`Foto da marmita de ${e.cliente}`} width={96} height={96} loading="lazy" className="h-24 w-24 rounded-controle object-cover" />
                </a>
              ) : <span className="text-sm text-painel-foco-suave">A foto não abriu. Recarregue a página.</span>)}
              <div className="min-w-0 flex-1 basis-52">
                <b className="block">{e.filial}{e.numero != null ? `, etiqueta nº ${e.numero}` : ""}: {ERRADAS[e.tipo].toLowerCase()}</b>
                <span className="block text-sm text-painel-foco-suave">{e.cliente}, {e.data === hoje ? "hoje" : dm(e.data)} às {horaSP(e.criado_em)}</span>
                {e.comentario && <span className="block break-words text-sm">{e.comentario}</span>}
              </div>
              <BotaoResolver id={e.id} resolvido={!!e.resolvido_em} />
            </div>
          ))}
        </section>

        <section className="cartao min-w-0 p-5">
          <h2 className={TITULO}>{pior ? `${diaNome(pior)} foi o pior dia` : "Como estava, dia por dia"}</h2>
          <p className="mb-3 mt-0.5 text-sm text-texto-suave">Quantas pessoas acharam a marmita boa, mais ou menos ou ruim.</p>
          <div className="mb-3 flex flex-wrap gap-4 text-sm text-texto-suave">
            {LEGENDA.map(([t, cor]) => <span key={t} className="flex items-center gap-1.5"><i className={`h-3 w-3 rounded-[3px] ${cor}`} />{t}</span>)}
          </div>
          {porDia.map((d) => {
            const t = d.boa + d.meio + d.ruim;
            const partes = [["acharam boa", d.boa, "bg-ok-texto text-painel-cartao"], ["acharam mais ou menos", d.meio, "bg-borda-forte text-texto"], ["acharam ruim", d.ruim, "bg-urgente-solido text-painel-cartao"]] as const;
            return (
              <div key={d.data} className="mb-2 grid grid-cols-[104px_1fr] items-center gap-2.5 text-sm">
                <span className="whitespace-nowrap">{diaNome(d.data)} {dm(d.data)}</span>
                {t === 0 ? <span className="text-texto-fraco">Sem resposta</span> : (
                  <div className="flex h-7 gap-0.5 overflow-hidden rounded-[4px]">
                    {partes.filter((p) => p[1] > 0).map(([txt, q, cor]) => <div key={txt} title={`${q} de ${t} ${txt}`} className={`flex min-w-6 items-center justify-center font-numero text-[13px] font-bold ${cor}`} style={{ flexGrow: q, flexBasis: 0 }}>{q}</div>)}
                  </div>
                )}
              </div>
            );
          })}
        </section>

        <section className="cartao min-w-0 p-5">
          <h2 className={TITULO}>Pratos com mais reclamação</h2>
          <p className="mb-3 mt-0.5 text-sm text-texto-suave">De quem comeu o prato e respondeu, quantos marcaram que não estava bom.</p>
          {pratos.length === 0 ? <p className="text-sm text-texto-fraco">{avs.length ? "Ninguém marcou prato ruim nesta semana." : "Ainda não tem resposta nesta semana."}</p> : (
            <table className="w-full text-sm">
              <thead className="rotulo text-left"><tr><th className="pb-2 pr-2">Prato</th><th className="pb-2 pr-2">Motivo mais marcado</th><th className="w-[32%] pb-2">Reclamaram</th></tr></thead>
              <tbody className="divide-y divide-borda border-t border-borda">
                {pratos.map((p) => (
                  <tr key={p.nome} className="align-top">
                    <td className="py-2.5 pr-2"><b className="block font-semibold">{p.nome}</b><span className="text-texto-suave">{p.dias.map((d) => diaNome(d).toLowerCase()).join(", ")}</span></td>
                    <td className="py-2.5 pr-2">{p.motivo ?? "Não disse"}</td>
                    <td className="py-2.5">
                      <span className="whitespace-nowrap font-numero text-base font-bold">{p.queixas} de {p.comeram}</span>
                      <div className="mt-1.5 h-2 rounded-[4px] bg-superficie-suave"><div className="h-2 rounded-r-[4px] bg-urgente-solido" style={{ width: `${Math.round((p.queixas / p.comeram) * 100)}%` }} /></div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <section className="cartao min-w-0 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className={TITULO}>Votação do cardápio</h2>
              <p className="mt-0.5 text-sm text-texto-suave">
                {!votacao ? "Os funcionários escolhem os pratos que querem mais vezes e os que podem sair." : `${votos.length === 0 ? "Ninguém votou ainda" : votos.length === 1 ? "Votou 1 pessoa" : `Votaram ${votos.length} pessoas`}. ${aberta ? `Aberta até ${dm(votacao.ate)}.` : "Encerrada."}`}
              </p>
            </div>
            {votacao && (aberta || votacao.ate >= hoje) && <BotaoVotacao id={votacao.id} aberta={aberta} />}
          </div>
          {contagem.length > 0 && (
            <div className="mt-3 text-sm">
              <div className="mb-1 grid grid-cols-[1fr_minmax(0,150px)_1fr] gap-2.5 text-texto-suave"><span className="text-right">Pode sair</span><span /><span>Quero mais</span></div>
              {contagem.map((v) => (
                <div key={v.nome} className="mb-2 grid grid-cols-[1fr_minmax(0,150px)_1fr] items-center gap-2.5">
                  <div className="flex items-center justify-end gap-1.5 font-numero font-bold">{v.tira}<i className="h-4 rounded-l-[4px] bg-urgente-solido" style={{ width: `${(v.tira / maior) * 78}%` }} /></div>
                  <span className="text-center leading-tight">{v.nome}</span>
                  <div className="flex items-center gap-1.5 font-numero font-bold"><i className="h-4 rounded-r-[4px] bg-ok-texto" style={{ width: `${(v.mais / maior) * 78}%` }} />{v.mais}</div>
                </div>
              ))}
            </div>
          )}
          {sugestoes.length > 0 && <div className="mt-3 border-t border-borda pt-3 text-sm"><b className="font-semibold">Pratos que sugeriram</b><p className="break-words text-texto-suave">{sugestoes.join("; ")}</p></div>}
          {!aberta && <NovaVotacao opcoes={opcoesDaVotacao(cfg.cardapios.semanas)} hoje={hoje} fim={addDias(hoje, 14)} limite={addDias(hoje, 90)} />}
        </section>

        <section className="cartao min-w-0 p-5">
          <h2 className={TITULO}>O que escreveram</h2>
          <p className="mb-2 mt-0.5 text-sm text-texto-suave">Os comentários da semana, do mais novo para o mais antigo.</p>
          {falas.length === 0 ? <p className="text-sm text-texto-fraco">Ninguém escreveu nesta semana.</p> : falas.map((f) => (
            <div key={f.pedido_id} className="border-t border-borda py-2.5 text-sm">
              <p className="break-words">{f.comentario}</p>
              <span className="text-texto-suave">{f.cliente}, {f.filial}, {diaNome(f.data).toLowerCase()} {dm(f.data)}</span>
            </div>
          ))}
        </section>

        <section className="cartao min-w-0 p-5">
          <h2 className={TITULO}>Ajustes</h2>
          <p className="mt-0.5 text-sm text-texto-suave">
            {celulares === 0 ? "Os avisos para a Kern saem pelo aplicativo Motelli Marmitas. Ninguém ligou ainda." : `${n(celulares, "funcionário da Kern ligou", "funcionários da Kern ligaram")} os avisos no celular.`} O aviso de pedidos abertos sai às {cfg.horaAbertura}.
          </p>
          <Ajustes pesquisa={opc.pesquisa} errada={opc.errada} minutos={opc.minutosFecha} limite={cfg.horaLimite} equipe={[...equipe].map(([id, nome]) => ({ id, nome, marcado: opc.avisar.includes(id) })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"))} />
        </section>
      </div>
    </div>
  );
}
