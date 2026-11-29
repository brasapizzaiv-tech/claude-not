import { DIAS, GRUPOS } from "@/lib/folgas";
import type { Feriado } from "@/lib/feriados";
import { agendaDaTv, type Evento } from "@/lib/eventos";
import type { AniversarioMural, EntregaMural, FolgaMural, PedidoCompraMural } from "@/app/(painel)/mural/mural";
import { TV } from "@/lib/tv-cores";
import type { MetasTurno } from "@/lib/metas-dia";

// O MURAL PARA O NAVEGADOR DE UMA TV
//
// A tela do painel é escrita em Tailwind, que pede um navegador dos últimos
// anos. O aparelho de Android TV do escritório não é: ele recebeu o texto certo
// e jogou tudo numa lista sem formato, encavalada e cortada na borda.
//
// Então a TV ganha a sua própria versão, escrita como se fosse 2010: estilo
// colado em cada elemento (nada de folha de estilo), caixas em flex, nenhum
// JavaScript. É a mesma saída que a TV da cozinha já usa no "modo simples".
//
// O tamanho vem em `vw` — "por cento da largura da tela". É o que faz o mural
// encher qualquer TV, de 32" a 50", sem ninguém medir nada: quem faz a conta é
// o próprio navegador, e até os antigos sabem fazer essa.

// Cores da TV num lugar só (src/lib/tv-cores.ts) — antes eram escritas aqui e
// o mural ficou com a paleta antiga quando a da cozinha mudou.
const FUNDO = TV.fundo;
const CARTAO = TV.bloco;
const BORDA = TV.borda;
const TEXTO = TV.texto;
const FRACO = TV.fraco;
const LARANJA = TV.laranja;
const CREME = TV.texto;
const ATENCAO = "#e0a04a";

/** De quanto em quanto tempo a TV se recarrega sozinha, em segundos. Sem
 *  JavaScript: é a própria página que pede pro navegador voltar a buscá-la. */
export const RECARREGA_SEG = 60;

function corDoGrupo(grupo: string) {
  return (GRUPOS as Record<string, { cor: string } | undefined>)[grupo]?.cor ?? FRACO;
}

const diaCurto = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

function diasEntre(de: string, ate: string) {
  const [a1, m1, d1] = de.split("-").map(Number);
  const [a2, m2, d2] = ate.split("-").map(Number);
  return Math.round((+new Date(a2, m2 - 1, d2) - +new Date(a1, m1 - 1, d1)) / 86400000);
}

function espera(iso: string | null, hoje: string) {
  if (!iso) return "";
  const n = diasEntre(iso.slice(0, 10), hoje);
  if (n <= 0) return "hoje";
  if (n === 1) return "ontem";
  return `há ${n} dias`;
}

export function MuralTv({
  folgas,
  solicitacoes,
  feriados = [],
  eventos = [],
  aniversarios = [],
  entregas = [],
  hoje,
  ajuste = 1,
  empresaNome = "",
  metas = null,
}: {
  folgas: FolgaMural[];
  solicitacoes: PedidoCompraMural[];
  feriados?: Feriado[];
  eventos?: Evento[];
  aniversarios?: AniversarioMural[];
  entregas?: EntregaMural[];
  hoje: string;
  /** Empurrãozinho pra letra: 1 é o tamanho calculado, 1.2 aumenta 20%. */
  ajuste?: number;
  /** Nome curto da empresa dona da chave ("Brasa", "Beeis"). */
  empresaNome?: string;
  /** Metas do turno de agora (buffet/rodízio + delivery). */
  metas?: MetasTurno | null;
}) {
  // Tudo que mede letra passa por aqui, pra o ?tamanho= do endereço valer na
  // tela inteira de uma vez.
  const t = (vw: number) => `${(vw * ajuste).toFixed(2)}vw`;

  const todosPendentes = folgas.filter((f) => f.status === "Pendente");
  const todosAbertos = solicitacoes.filter((s) => s.status === "pendente");
  const esperando = entregas.length + todosPendentes.length + todosAbertos.length;
  // Entrega de fornecedor primeiro: é a que tem gente esperando do outro lado.
  // No máximo 2 na caixa (28/11/2026: com mais, a lista era cortada no pé e
  // tapava as "Próximas datas"); o resto vira "e mais N".
  const MAX_ESPERA = 2;
  const entregasTv = entregas.slice(0, MAX_ESPERA);
  const pendentes = todosPendentes.slice(0, Math.max(0, MAX_ESPERA - entregasTv.length));
  const abertos = todosAbertos.slice(0, Math.max(0, MAX_ESPERA - entregasTv.length - pendentes.length));
  const restoEspera = esperando - entregasTv.length - pendentes.length - abertos.length;

  const porDia = new Map<string, FolgaMural[]>();
  for (const f of folgas) {
    if (f.status !== "Aprovado" || f.data < hoje) continue;
    const lista = porDia.get(f.data) ?? [];
    lista.push(f);
    porDia.set(f.data, lista);
  }
  const dias = [...porDia.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  const mostrados = dias.slice(0, 7);

  // Feriado e evento na mesma caixa, em ordem de data: de longe ninguém quer
  // saber de qual cadastro a linha veio.
  const datas = agendaDaTv(feriados, eventos, hoje, 4);

  const hora = new Date().toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Sao_Paulo",
  });

  const caixaDoPedido = {
    background: "rgba(33,25,21,0.08)",
    borderRadius: "0.6vw",
    padding: "0.8vw 1vw",
    marginBottom: "0.6vw",
  };

  return (
    <div
      style={{
        // Preso na tela em vez de seguir o fluxo da página: sem a folha de
        // estilo do sistema (que o navegador da TV não aplica), o <body> volta
        // a ter a margem de fábrica e empurraria tudo, criando barra de
        // rolagem numa tela que ninguém rola.
        position: "fixed",
        top: 0,
        left: 0,
        width: "100%",
        height: "100%",
        boxSizing: "border-box",
        overflow: "hidden",
        background: FUNDO,
        color: TEXTO,
        fontFamily: "system-ui, -apple-system, Roboto, Arial, sans-serif",
        padding: "2vw",
        display: "flex",
        flexDirection: "column",
      }}
    >
      {/* A TV se atualiza pedindo a própria página de novo. Sem isto ela ficaria
          parada no que estava quando alguém ligou o aparelho. */}
      <meta httpEquiv="refresh" content={String(RECARREGA_SEG)} />

      {/* ---------- Cabeçalho + metas de hoje ---------- */}
      {/* As metas do turno ficam na linha do título (28/11/2026): numa faixa à
          parte elas empurravam a tela pra baixo e cortavam as listas. Cartões
          baixos, número e meta na mesma linha, barra fina. Sem gap: margem. */}
      <div style={{ display: "flex", alignItems: "stretch", marginBottom: "1.2vw" }}>
        <div style={{ width: "26%", display: "flex", flexDirection: "column", justifyContent: "center" }}>
          <div style={{ fontSize: t(2.2), fontWeight: 700, lineHeight: 1.1 }}>Mural do escritório</div>
          <div style={{ fontSize: t(1.1), color: FRACO, marginTop: "0.3vw" }}>atualiza sozinho · {hora}</div>
        </div>
        {metas && metas.linhas.some((l) => l.meta != null || l.contador > 0) ? (
          metas.linhas.map((l) => {
            const pct = l.meta ? Math.min(100, Math.round((l.contador / l.meta) * 100)) : 0;
            const bateu = l.meta != null && l.contador >= l.meta;
            const cor = bateu ? TV.ok : LARANJA;
            return (
              <div key={l.chave} style={{ flex: 1, boxSizing: "border-box", marginLeft: "1.2vw", background: CARTAO, border: `0.15vw solid ${bateu ? TV.ok : BORDA}`, borderRadius: "1vw", padding: "0.7vw 1.2vw" }}>
                <div style={{ fontSize: t(1.05), color: FRACO }}>{metas.turno === "almoco" ? "Almoço" : "Noite"} · {l.rotulo}</div>
                <div style={{ display: "flex", alignItems: "baseline" }}>
                  <span style={{ fontSize: t(3.2), fontWeight: 700, lineHeight: 1.05, color: cor }}>{l.contador}</span>
                  <span style={{ fontSize: t(1.35), color: bateu ? TV.ok : TEXTO, marginLeft: "0.8vw", fontWeight: 700 }}>
                    {l.meta == null ? "sem meta" : bateu ? `META BATIDA! (${l.meta})` : `meta ${l.meta} · faltam ${l.meta - l.contador}`}
                  </span>
                </div>
                {l.meta != null ? (
                  <div style={{ marginTop: "0.4vw", height: "0.7vw", background: FUNDO, borderRadius: "1vw", overflow: "hidden" }}>
                    <div style={{ width: `${pct}%`, height: "100%", background: cor }} />
                  </div>
                ) : null}
              </div>
            );
          })
        ) : (
          <div style={{ flex: 1, fontSize: t(1.2), color: FRACO, alignSelf: "center", marginLeft: "1.2vw" }}>O que a equipe pediu e está esperando resposta.</div>
        )}
      </div>

      <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
        {/* ---------- Coluna da esquerda: o que espera, e as datas ---------- */}
        <div
          style={{
            width: "34%",
            boxSizing: "border-box",
            marginRight: "1.4vw",
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
          }}
        >
        {/* ---------- 1. Esperando você ---------- */}
        <div
          style={{
            boxSizing: "border-box",
            background: CREME,
            color: FUNDO,
            borderRadius: "1vw",
            padding: "1.6vw",
            overflow: "hidden",
          }}
        >
          <div style={{ fontSize: t(1.2), opacity: 0.7 }}>Esperando você</div>
          <div style={{ fontSize: t(4.2), fontWeight: 700, lineHeight: 1.05 }}>{esperando}</div>

          {esperando === 0 ? (
            <div style={{ fontSize: t(1.3), opacity: 0.75, marginTop: "1vw" }}>
              Nada esperando resposta.
            </div>
          ) : (
            <div style={{ marginTop: "1vw" }}>
              {entregasTv.map((e) => (
                <div key={`e${e.id}`} style={caixaDoPedido}>
                  <div style={{ fontSize: t(1.5), fontWeight: 700 }}>
                    {e.fornecedor} — {e.situacao === "nao_veio" ? "NÃO VEIO" : "SEM RESPOSTA"}
                  </div>
                  <div style={{ fontSize: t(1.15), opacity: 0.75 }}>
                    entrega {diaCurto(e.dia)}
                    {e.situacao === "nao_veio" ? ` · avisado por ${e.por ?? "equipe"} ${espera(e.em, hoje)}` : " · ninguém conferiu"}
                    {e.obs ? ` · ${e.obs}` : ""}
                  </div>
                </div>
              ))}
              {pendentes.map((f) => (
                <div key={`f${f.id}`} style={caixaDoPedido}>
                  <div style={{ fontSize: t(1.5), fontWeight: 700 }}>{f.nome} quer folga</div>
                  <div style={{ fontSize: t(1.15), opacity: 0.75 }}>
                    {DIAS[new Date(`${f.data}T12:00:00`).getDay()]}, {diaCurto(f.data)} · {f.turno}
                    {f.criadoEm ? ` · pediu ${espera(f.criadoEm, hoje)}` : ""}
                  </div>
                </div>
              ))}
              {abertos.map((s) => (
                <div key={`c${s.id}`} style={caixaDoPedido}>
                  <div style={{ fontSize: t(1.5), fontWeight: 700 }}>
                    {s.item}
                    {s.urgente ? " — URGENTE" : ""}
                  </div>
                  <div style={{ fontSize: t(1.15), opacity: 0.75 }}>
                    {s.nome}
                    {s.quantidade ? ` · ${s.quantidade}` : ""}
                    {s.criadoEm ? ` · pediu ${espera(s.criadoEm, hoje)}` : ""}
                  </div>
                </div>
              ))}
              {restoEspera > 0 ? (
                <div style={{ fontSize: t(1.2), opacity: 0.75, fontWeight: 700 }}>e mais {restoEspera} esperando no painel</div>
              ) : null}
            </div>
          )}
        </div>

        {/* ---------- 2. As datas que vêm aí ---------- */}
        {/* Uma caixa de verdade, embaixo do cartão creme, e não mais uma
            tira no pé da tela: ali as datas saíam numa linha só, apertadas,
            e o navegador da TV ainda grudava tudo (ele não conhece o `gap`
            do flex, então todo espaço virava zero — "DATASSeg", "FECHASeg").
            Aqui cada data tem duas linhas suas e o espaço vem de margem, que
            qualquer navegador entende. */}
        {datas.length > 0 && (
          <div
            style={{
              flex: 1,
              minHeight: 0,
              boxSizing: "border-box",
              background: CARTAO,
              borderRadius: "1vw",
              padding: "1.4vw",
              marginTop: "1.4vw",
              overflow: "hidden",
            }}
          >
            <div style={{ fontSize: t(1.2), color: FRACO, marginBottom: "0.8vw" }}>
              Próximas datas
            </div>
            {datas.map((l) => (
              <div key={l.id} style={{ borderBottom: `1px solid ${BORDA}`, paddingBottom: "0.7vw", marginBottom: "0.7vw" }}>
                <div style={{ display: "flex", alignItems: "baseline" }}>
                  <div style={{ flex: 1, fontSize: t(1.4), fontWeight: 700 }}>{l.quando}</div>
                  {/* A decisão (ou a hora do evento) à direita, na cor dela: é
                      o que se lê primeiro. */}
                  <div style={{ fontSize: t(1.25), fontWeight: 700, color: l.cor, whiteSpace: "nowrap", marginLeft: "0.8vw" }}>
                    {l.destaque}
                  </div>
                </div>
                <div style={{ fontSize: t(1.15), color: FRACO, marginTop: "0.2vw" }}>
                  {l.titulo}
                  {l.detalhe ? ` · ${l.detalhe}` : ""}
                </div>
              </div>
            ))}
          </div>
        )}

        </div>

        {/* ---------- 3. Folgas que vêm aí ---------- */}
        <div
          style={{
            flex: 1,
            boxSizing: "border-box",
            background: CARTAO,
            borderRadius: "1vw",
            padding: "1.4vw",
            overflow: "hidden",
          }}
        >
          <div style={{ fontSize: t(1.2), color: FRACO, marginBottom: "0.8vw" }}>
            Folgas aprovadas · próximos 45 dias
          </div>

          {mostrados.length === 0 ? (
            <div style={{ fontSize: t(1.4), color: FRACO }}>Nenhuma folga marcada pra frente.</div>
          ) : (
            mostrados.map(([data, lista]) => {
              const falta = diasEntre(hoje, data);
              const semGerente = lista.some((f) => f.gerente);
              return (
                <div
                  key={data}
                  style={{
                    display: "flex",
                    alignItems: "baseline",
                    borderBottom: `1px solid ${BORDA}`,
                    padding: "0.55vw 0",
                  }}
                >
                  <div style={{ width: "25%", fontSize: t(1.5), fontWeight: 700, whiteSpace: "nowrap" }}>
                    {DIAS[new Date(`${data}T12:00:00`).getDay()]}, {diaCurto(data)}
                  </div>
                  <div style={{ width: "14%", fontSize: t(1.15), color: FRACO, whiteSpace: "nowrap" }}>
                    {falta === 0 ? "hoje" : falta === 1 ? "amanhã" : `em ${falta} dias`}
                  </div>
                  <div style={{ flex: 1, fontSize: t(1.35) }}>
                    {lista.map((f, i) => (
                      <span key={f.id} style={{ whiteSpace: "nowrap" }}>
                        {i > 0 ? <span style={{ color: BORDA }}> · </span> : null}
                        <span style={{ color: corDoGrupo(f.grupo) }}>●</span> {f.nome.split(" ")[0]}
                        <span style={{ color: FRACO, fontSize: t(1.05) }}> {f.turno === "dia inteiro" ? "dia todo" : f.turno}</span>
                        {f.gerente ? " (ger.)" : ""}
                      </span>
                    ))}
                    {semGerente ? (
                      <span
                        style={{
                          color: ATENCAO,
                          fontWeight: 700,
                          marginLeft: "0.8vw",
                          whiteSpace: "nowrap",
                        }}
                      >
                        sem gerente
                      </span>
                    ) : null}
                  </div>
                </div>
              );
            })
          )}

          {dias.length > mostrados.length ? (
            <div style={{ fontSize: t(1.15), color: FRACO, marginTop: "0.8vw" }}>
              e mais {dias.length - mostrados.length} dia(s) com folga marcada
            </div>
          ) : null}

          {/* ---------- Aniversários ---------- */}
          {/* Pedido do Rafael (03/10/2026): a TV do caixa lembra os aniversários
              da equipe. Próximos 30 dias, o de hoje em destaque. Fica no pé do
              cartão das folgas, onde sobra espaço (na coluna da esquerda
              apertava as "Próximas datas"). Sem `gap`: a TV não entende. */}
          {aniversarios.length > 0 && (
            <div style={{ marginTop: "1.6vw", paddingTop: "1vw", borderTop: `1px solid ${BORDA}` }}>
              <div style={{ fontSize: t(1.2), color: FRACO, marginBottom: "0.5vw" }}>Aniversários</div>
              <div style={{ fontSize: t(1.35), lineHeight: 1.7 }}>
                {aniversarios.slice(0, 8).map((an) => (
                  <span key={`${an.nome}${an.data}`} style={{ whiteSpace: "nowrap", marginRight: "1.6vw", color: an.dias === 0 ? ATENCAO : TEXTO, fontWeight: an.dias === 0 ? 700 : 400 }}>
                    🎂 <span style={{ fontWeight: 700 }}>{an.dias === 0 ? "HOJE" : diaCurto(an.data)}</span> {an.nome}
                    {an.dias === 1 ? <span style={{ color: FRACO, fontSize: t(1.05) }}> amanhã</span> : null}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <div style={{ fontSize: t(1), color: BORDA, marginTop: "0.8vw", textAlign: "right" }}>
        <span style={{ color: LARANJA }}>{empresaNome}</span> · mural
      </div>
    </div>
  );
}
