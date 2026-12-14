import Link from "next/link";
import { Icone } from "@/components/icone";
import { Enviar } from "@/components/enviar";
import { ASSUNTOS, type ModoIA, type resumoRascunhos } from "@/lib/wpp-atendente";
import { salvarAtendente } from "./actions";
import { RascunhoCartao, type RascunhoTela } from "./rascunho";
import { HistoricoCartao } from "./historico";
import { JeitoCartao } from "./estudo";
import { Interruptores } from "./interruptores";
import type { SituacaoEstudo } from "@/lib/wpp-estudo-ia";
import type { SituacaoHistorico } from "@/lib/wpp-historico-meta";

export const DIAS = 7;
export const POR_TELA = 60;
export const VER = [
  { chave: "avaliar", rotulo: "Para avaliar" },
  { chave: "todas", rotulo: "Todas" },
  { chave: "boas", rotulo: "Boas" },
  { chave: "corrigidas", rotulo: "Corrigidas" },
  { chave: "ruins", rotulo: "Ruins" },
  { chave: "faltou", rotulo: "Faltou saber" },
] as const;
export type Ver = (typeof VER)[number]["chave"];

export type DadosTela = {
  ver: Ver;
  assunto: string | null;
  contador: Record<Ver, number>;
  cartoes: RascunhoTela[];
  /** Rascunhos do período inteiro (sem filtro). */
  noPeriodo: number;
  /** A lista bateu no limite da tela. */
  cheio: boolean;
  modo: ModoIA;
  /** Assuntos em que ela responde sozinha. */
  assuntos: string[];
  avisaEspera: boolean;
  /** Anotar pedido pela conversa (etapa 4). */
  pedidos: boolean;
  conhecimento: string | null;
  temChave: boolean;
  escutaCelular: boolean;
  r: ReturnType<typeof resumoRascunhos>;
  custo: number;
  faltas: string[];
  leitura: string | null;
  /** Histórico antigo do celular; null = WhatsApp do celular não conectado. */
  historico: SituacaoHistorico | null;
  /** Jeito da casa: o texto aprovado e o estudo das conversas antigas. */
  estudo: SituacaoEstudo;
};

const SITUACAO: Record<ModoIA, string> = { desligado: "Desligada", silencioso: "Só rascunho, não envia", responde: "Respondendo os clientes sozinha" };

/** A tela da atendente: rascunhos à esquerda, interruptores, números e ajustes à direita. */
export function TelaAtendente({ ver, assunto, contador, cartoes, noPeriodo, cheio, modo, assuntos, avisaEspera, pedidos, conhecimento, temChave, escutaCelular, r, custo, faltas, leitura, historico, estudo }: DadosTela) {
  const ligada = modo !== "desligado";
  const link = (v: Ver, a: string | null) => {
    const qs = new URLSearchParams();
    if (v !== "avaliar") qs.set("ver", v);
    if (a) qs.set("assunto", a);
    const s = qs.toString();
    return `/delivery/whatsapp/atendente${s ? `?${s}` : ""}`;
  };

  return (
    <div className="pagina">
      <h1 className="flex items-center gap-2 titulo-pagina"><Icone nome="zap" tamanho={19} /> Atendente do WhatsApp</h1>
      {modo === "responde" ? (
        <p className="mb-5 text-sm text-texto-suave">
          <b className="text-texto">A resposta automática está ligada:</b> a IA envia a resposta ao cliente nos assuntos liberados nesta tela e fica quieta quando alguém da equipe está na conversa.
          Cada resposta fica guardada aqui: marque como boa ou ruim, ou corrija o pedaço errado, que ela aprende com as correções.
        </p>
      ) : (
        <p className="mb-5 text-sm text-texto-suave">
          A IA lê o que os clientes escrevem e guarda aqui o que ela responderia. <b className="text-texto">Nada é enviado ao cliente.</b> Marque
          cada resposta como boa ou ruim, ou corrija o pedaço errado; quando estiver bom, ligue a resposta automática nesta tela.
        </p>
      )}
      {!temChave && (
        <p role="alert" className="mb-4 rounded-controle bg-urgente-fundo px-3 py-2 text-sm text-urgente-texto">Falta a chave da IA neste sistema: sem ela nenhum rascunho é escrito.</p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="min-w-0">
          <JeitoCartao key={estudo.estudo?.id ?? "sem-estudo"} e={estudo} />
          <nav aria-label="Quais rascunhos mostrar" className="mb-3 flex flex-wrap gap-2">
            {VER.map((v) => (
              <Link key={v.chave} href={link(v.chave, assunto)} aria-current={v.chave === ver ? "page" : undefined} className="filtro">
                {v.rotulo} <span className="filtro-contador">{contador[v.chave]}</span>
              </Link>
            ))}
          </nav>
          {assunto && (
            <p className="mb-3 flex flex-wrap items-center gap-2 text-sm text-texto-suave">
              Só o assunto <span className="pilula">{ASSUNTOS.find((a) => a.chave === assunto)?.rotulo}</span>
              <Link href={link(ver, null)} className="btn-mini">Ver todos os assuntos</Link>
            </p>
          )}
          <div className="space-y-3">
            {cartoes.map((x) => <RascunhoCartao key={x.id} r={x} />)}
            {cartoes.length === 0 && (
              <div className="cartao p-5 text-sm text-texto-suave">
                {!ligada
                  ? <>A atendente está desligada. Ligue <b className="text-texto">Ler as mensagens e escrever rascunhos</b> nesta tela: os primeiros aparecem uns 2 minutos depois que um cliente escrever.</>
                  : noPeriodo === 0
                    ? "Nenhum rascunho ainda. Eles aparecem uns 2 minutos depois que um cliente escreve no WhatsApp da loja."
                    : "Nenhum rascunho neste filtro."}
              </div>
            )}
          </div>
          {cheio && <p className="mt-3 text-xs text-texto-fraco">Mostrando os {POR_TELA} mais recentes dos últimos {DIAS} dias.</p>}
        </div>

        <div className="min-w-0 space-y-6">
          <div className="cartao-foco p-5">
            <span className="rotulo text-painel-foco-rotulo">Agora</span>
            <p className="mt-1 font-semibold">{SITUACAO[modo]}</p>
            <span className="rotulo mt-4 block text-painel-foco-rotulo">Últimos {DIAS} dias</span>
            <p className="numero-grande mt-1 text-[34px]">{r.geral.total}</p>
            <p className="text-sm opacity-80">{r.geral.total === 1 ? "vez em que um cliente escreveu" : "vezes em que um cliente escreveu"}</p>
            <p className="mt-3 text-sm">{r.geral.responderia} responderia · {r.geral.chamaria} chamaria uma pessoa · {r.geral.quieta} ficaria quieta</p>
            {r.geral.enviadas > 0 && <p className="mt-1 text-sm"><b>{r.geral.enviadas}</b> {r.geral.enviadas === 1 ? "resposta enviada ao cliente" : "respostas enviadas aos clientes"}</p>}
            <p className="mt-1 text-sm">
              {r.geral.avaliadas > 0 ? <><b>{r.geral.pctBoas}% boas</b> em {r.geral.avaliadas} avaliada{r.geral.avaliadas === 1 ? "" : "s"}{r.geral.corrigidas > 0 ? ` (${r.geral.corrigidas} corrigida${r.geral.corrigidas === 1 ? "" : "s"})` : ""}</> : "Nenhuma avaliada ainda"}
              {r.erros > 0 ? ` · ${r.erros} sem resposta da IA` : ""}
            </p>
            <p className="mt-1 text-xs opacity-70">Custo da IA no período: US$ {custo.toFixed(2).replace(".", ",")}</p>
          </div>

          <Interruptores modo={modo} assuntos={assuntos} avisaEspera={avisaEspera} pedidos={pedidos} temChave={temChave} />

          <form action={salvarAtendente} className="cartao space-y-3 p-4 text-sm">
            <label className="block">
              <span className="mb-1 block font-semibold">O que a IA sabe</span>
              <span className="mb-2 block text-xs text-texto-suave">
                Escreva o que não está no cadastro: dias e preço do rodízio e do buffet, como funciona a reserva, marmitas, formas de pagamento no salão.
                Horário e taxa do delivery e o cardápio do app ela já lê sozinha.
              </span>
              <textarea name="ia_conhecimento" defaultValue={conhecimento ?? ""} rows={10} maxLength={12000} className="campo w-full" placeholder={"Ex.: Rodízio de pizzas: sexta e sábado, das 18:30 às 22:00, R$ 00,00 por pessoa.\nReservas: pelo WhatsApp, com nome, horário e número de pessoas."} />
            </label>
            <Enviar className="btn-principal">Salvar</Enviar>
          </form>

          {!escutaCelular && (
            <div className="cartao p-4 text-sm">
              <h2 className="font-semibold">Respostas do celular ainda não chegam</h2>
              <p className="mt-1 text-texto-suave">
                Pra comparar com o que a equipe respondeu (e pra IA ficar quieta quando alguém da equipe assume a conversa), a Meta precisa avisar o sistema das mensagens mandadas pelo celular da loja. No painel de desenvolvedores da Meta,
                no app do WhatsApp, em Webhooks, assine o campo <b className="text-texto">smb_message_echoes</b>. Depois disso a coluna &quot;A equipe respondeu&quot; se preenche sozinha.
              </p>
            </div>
          )}

          {r.porAssunto.length > 0 && (
            <div className="cartao p-4 text-sm">
              <h2 className="mb-2 font-semibold">Por assunto</h2>
              <table className="w-full">
                <thead>
                  <tr className="text-left"><th className="rotulo pb-1 font-normal">Assunto</th><th className="rotulo pb-1 text-right font-normal">Vezes</th><th className="rotulo pb-1 text-right font-normal">Boas</th><th><span className="sr-only">Abrir</span></th></tr>
                </thead>
                <tbody>
                  {r.porAssunto.map((a) => (
                    <tr key={a.chave} className="border-t border-borda">
                      <td className="py-1.5 pr-2">{a.rotulo}</td>
                      <td className="py-1.5 text-right font-numero">{a.total}</td>
                      <td className="whitespace-nowrap py-1.5 pl-3 text-right font-numero">{a.pctBoas == null ? "—" : `${a.pctBoas}%`}{a.avaliadas > 0 && <span className="ml-1 text-xs text-texto-fraco">de {a.avaliadas}</span>}</td>
                      <td className="py-1.5 pl-3 text-right"><Link href={link("todas", a.chave)} aria-label={`Ver os rascunhos de ${a.rotulo}`} className="btn-mini">Ver</Link></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {faltas.length > 0 && (
            <div className="cartao p-4 text-sm">
              <h2 className="font-semibold">O que faltou ela saber</h2>
              <p className="mb-2 text-xs text-texto-suave">Vale escrever a resposta em &quot;O que a IA sabe&quot;.</p>
              <ul className="space-y-1 text-texto-suave">{faltas.map((f) => <li key={f} className="break-words">• {f}</li>)}</ul>
            </div>
          )}

          {historico && <HistoricoCartao h={historico} />}

          {leitura && (
            <details className="cartao p-4 text-sm">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold">Ver tudo o que a IA lê do cadastro</summary>
              <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap break-words text-xs text-texto-suave">{leitura}</pre>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}
