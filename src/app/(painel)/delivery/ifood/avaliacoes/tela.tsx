import Link from "next/link";
import { Icone } from "@/components/icone";
import type { TelaAvaliacoes } from "../../ifood-actions";
import { ResponderAvaliacao } from "./responder";

// A regra do iFood: o link da política de avaliações fica à vista na tela.
const POLITICA = "https://portal.ifood.com.br/evaluation-policies";

const SITUACAO: Record<string, { nome: string; pilula: string }> = {
  CREATED: { nome: "recebida", pilula: "pilula-neutra" },
  NOT_REPLIED: { nome: "esperando sua resposta", pilula: "pilula-urgente" },
  REPLIED: { nome: "respondida", pilula: "pilula-info" },
  PUBLISHED: { nome: "publicada", pilula: "pilula-ok" },
  INVALID: { nome: "invalidada pelo iFood", pilula: "pilula-neutra" },
  DISCARDED: { nome: "descartada pelo iFood", pilula: "pilula-neutra" },
};

function quando(texto: string): string {
  const d = new Date(texto);
  if (!texto || Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }).replace(", ", " às ");
}

const nota = (n: number) => n.toLocaleString("pt-BR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** A tela inteira, já com os dados na mão (a página só busca e entrega). */
export function TelaAvaliacoesIfood({ d, de, ate }: { d: TelaAvaliacoes; de: string; ate: string }) {
  const esperando = d.avaliacoes.filter((a) => a.status === "NOT_REPLIED").length;

  const endereco = (p: number) => {
    const s = new URLSearchParams();
    if (d.lojaId && d.lojas.length > 1) s.set("loja", d.lojaId);
    if (de) s.set("de", de);
    if (ate) s.set("ate", ate);
    if (p > 1) s.set("pagina", String(p));
    const t = s.toString();
    return `/delivery/ifood/avaliacoes${t ? `?${t}` : ""}`;
  };

  return (
    <div className="pagina">
      <div className="mb-3"><Link href="/delivery/ifood" className="btn-mini">← Voltar</Link></div>
      <h1 className="mb-1 flex items-center gap-2 titulo-pagina"><Icone nome="estrela" tamanho={19} /> Avaliações do iFood</h1>
      <p className="mb-4 text-sm text-texto-suave">As notas e os comentários que os clientes deixam no app do iFood. Nota abaixo de 5 com comentário espera a sua resposta por 6 dias; depois disso o iFood publica sem ela.</p>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <div className="space-y-4">
          <div className="cartao p-5">
            <div className="rounded-controle bg-destaque p-4">
              <span className="rotulo block">Nota da loja no iFood</span>
              <span className="numero-grande text-4xl">{d.resumo?.nota != null ? nota(d.resumo.nota) : "—"}</span>
              <span className="block text-xs text-texto-suave">{d.resumo?.nota != null ? "média das avaliações dos últimos 3 meses" : "a loja ainda não tem nota"}</span>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div className="rounded-controle bg-superficie-suave p-3">
                <span className="rotulo block">Avaliações</span>
                <span className="font-numero text-xl font-bold">{d.resumo?.total ?? 0}</span>
              </div>
              <div className="rounded-controle bg-superficie-suave p-3">
                <span className="rotulo block">Contam na nota</span>
                <span className="font-numero text-xl font-bold">{d.resumo?.validas ?? 0}</span>
              </div>
            </div>
          </div>

          <form method="get" action="/delivery/ifood/avaliacoes" className="cartao space-y-3 p-5">
            <h2 className="font-bold">Período</h2>
            {d.lojas.length > 1 && (
              <div>
                <label htmlFor="loja" className="rotulo mb-1 block">Loja</label>
                <select id="loja" name="loja" defaultValue={d.lojaId ?? ""} className="campo w-full">
                  {d.lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
                </select>
              </div>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="de" className="rotulo mb-1 block">De</label>
                <input id="de" name="de" type="date" defaultValue={de} className="campo w-full" />
              </div>
              <div>
                <label htmlFor="ate" className="rotulo mb-1 block">Até</label>
                <input id="ate" name="ate" type="date" defaultValue={ate} className="campo w-full" />
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button type="submit" className="btn-secundario">Filtrar</button>
              {(de || ate) && <Link href={d.lojaId && d.lojas.length > 1 ? `/delivery/ifood/avaliacoes?loja=${d.lojaId}` : "/delivery/ifood/avaliacoes"} className="btn-mini">Ver todas</Link>}
            </div>
          </form>

          <div className="cartao p-5 text-sm">
            <h2 className="mb-2 font-bold">Como o iFood trata as avaliações</h2>
            <ul className="list-disc space-y-1 pl-5 text-texto-suave">
              <li>Nota 5, ou nota sem comentário, é publicada na hora e não aceita resposta.</li>
              <li>A resposta tem de 10 a 300 letras e não pode ter xingamento, dado do cliente nem link.</li>
              <li>Depois da resposta o cliente tem 5 dias para mudar a nota.</li>
            </ul>
            <p className="mt-3">
              As regras completas estão na{" "}
              <a href={POLITICA} target="_blank" rel="noopener noreferrer" className="link">Política de Avaliações do iFood</a>.
            </p>
          </div>
        </div>

        <div className="cartao p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold">
              {d.total === 1 ? "1 avaliação" : `${d.total} avaliações`}{de || ate ? " no período" : ""}
            </h2>
            {esperando > 0 && <span className="pilula pilula-urgente">{esperando === 1 ? "1 esperando resposta nesta página" : `${esperando} esperando resposta nesta página`}</span>}
          </div>

          {!d.configurado ? (
            <p className="text-sm text-texto-suave">O servidor ainda não tem as chaves do aplicativo do iFood.</p>
          ) : d.lojas.length === 0 ? (
            <p className="text-sm text-texto-suave">Nenhuma loja do iFood ligada. Ligue a loja em <Link href="/delivery/ifood" className="link">Delivery → iFood</Link>.</p>
          ) : d.semModulo ? (
            <p className="text-sm text-texto-suave">O iFood ainda não liberou as avaliações para este aplicativo. Enquanto isso, veja e responda pelo Portal do Parceiro do iFood, em Avaliações.</p>
          ) : d.erro ? (
            <p role="alert" className="text-sm text-urgente-texto">{d.erro}</p>
          ) : d.avaliacoes.length === 0 ? (
            <p className="text-sm text-texto-suave">{de || ate ? "Nenhuma avaliação neste período. Mude as datas ou toque em Ver todas." : "A loja ainda não recebeu avaliação no iFood. Elas aparecem aqui um dia depois de o cliente avaliar o pedido."}</p>
          ) : (
            <ul className="divide-y divide-borda">
              {d.avaliacoes.map((a) => {
                const s = SITUACAO[a.status] ?? { nome: "situação não informada", pilula: "pilula-neutra" };
                return (
                  <li key={a.id} className="py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <span className="inline-flex items-center gap-1 font-numero text-lg font-bold">
                        <Icone nome="estrela" tamanho={16} /> {a.nota != null ? nota(a.nota) : "—"}
                      </span>
                      <span className="font-semibold">{a.cliente || "Cliente do iFood"}</span>
                      <span className={`pilula ${s.pilula}`}>{s.nome}</span>
                      {!a.publica && <span className="pilula pilula-neutra">só a loja vê</span>}
                      <span className="ml-auto text-xs text-texto-suave">
                        {quando(a.criadaEm)}{a.pedido?.numero ? <> · pedido <span className="font-numero">nº {a.pedido.numero}</span></> : null}
                      </span>
                    </div>
                    {a.comentario
                      ? <p className="mt-2 text-sm">{a.comentario}</p>
                      : <p className="mt-2 text-sm text-texto-fraco">Sem comentário.</p>}
                    {a.perguntas.map((p, i) => (
                      <p key={i} className="mt-1 text-xs text-texto-suave">{p.titulo} {p.respostas.join(", ")}</p>
                    ))}
                    {a.respostas.map((r, i) => (
                      <div key={i} className="mt-2 rounded-controle bg-superficie-suave p-3 text-sm">
                        <span className="rotulo block">{r.daLoja ? "Resposta da loja" : "Cliente"}{quando(r.em) ? ` · ${quando(r.em)}` : ""}</span>
                        {r.texto}
                      </div>
                    ))}
                    {a.status === "NOT_REPLIED" && d.lojaId && (
                      <div className="mt-3 flex"><ResponderAvaliacao lojaId={d.lojaId} avaliacaoId={a.id} cliente={a.cliente} /></div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {d.paginas > 1 && (
            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-borda pt-3">
              {d.pagina > 1 ? <Link href={endereco(d.pagina - 1)} className="btn-mini">← Mais novas</Link> : <span />}
              <span className="text-sm text-texto-suave">Página <span className="font-numero">{d.pagina}</span> de <span className="font-numero">{d.paginas}</span></span>
              {d.pagina < d.paginas ? <Link href={endereco(d.pagina + 1)} className="btn-mini">Mais antigas →</Link> : <span />}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
