// TV da SAÍDA DO RODÍZIO (05/12/2026): fica do lado de fora da cozinha, pros
// garçons que passam pizza e grelhados. Mostra o MAPA DO SALÃO (qual mesa tem
// grelhados, qual tem observação, pra qual mesa está saindo pizza) e, ao lado,
// as PIZZAS pedidas com a mesa de cada uma. As MASSAS do rodízio (porção da
// folha da mesa, 12/12/2026) entram na mesma lista, na cor de areia.
//
// Mesmas regras das outras TVs (src/lib/tv-cores.ts): estilo colado no
// elemento, medida em vh/vw sobre um projeto de 1920×1080, nada de CSS moderno
// (sem grid, sem gap) — o aparelho pode ser antigo. Sem estado: serve pra
// versão que se atualiza sozinha e pra versão simples (página que recarrega).
import { TV } from "@/lib/tv-cores";
import { FRACAO_ROTULO, ehMassa, tempoEspera, type PedidoRodizio } from "@/lib/rodizio";
import { MAPA_SALAO, lugarNaArea, type AreaMapa } from "@/lib/salao-mapa";
import { pizzasDaSaida, type DadosSaida, type MesaSaida } from "@/lib/saida-rodizio";

const FONTE = "system-ui, -apple-system, 'Segoe UI', Roboto, Arial, sans-serif";
const ESCURO = "#140d09";

type PizzaDaMesa = { pronta: number; forno: number; pedida: number };

function Mesa({ area, m, dados, pizza }: { area: AreaMapa; m: AreaMapa["mesas"][number]; dados: MesaSaida | undefined; pizza: PizzaDaMesa | undefined }) {
  const l = lugarNaArea(area, m);
  const ocupada = !!dados;
  const grelhados = dados?.grelhados ?? 0;
  const temObs = (dados?.obs.length ?? 0) > 0;
  const temAtencao = (dados?.atencao.length ?? 0) > 0;
  const fundo = grelhados > 0 ? TV.laranja : ocupada ? "#3a2a20" : "transparent";
  const cor = grelhados > 0 ? ESCURO : ocupada ? TV.texto : TV.fraco;
  // Pizza pronta pra esta mesa: contorno verde grosso (é pra lá que vai agora).
  // Reclamação na mesa: contorno vermelho grosso (só perde pra pizza pronta).
  const borda = pizza?.pronta ? `0.55vh solid ${TV.ok}` : temAtencao ? `0.55vh solid ${TV.atraso}` : pizza?.forno || pizza?.pedida ? `0.35vh solid ${TV.info}` : `0.2vh solid ${ocupada ? "#57463b" : TV.borda}`;
  return (
    <div style={{ position: "absolute", left: `${l.left}%`, top: `${l.top}%`, width: `${l.w}%`, height: `${l.h}%`, boxSizing: "border-box", background: fundo, border: borda, borderRadius: "1vh", color: cor, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", overflow: "hidden", textAlign: "center" }}>
      <div style={{ fontSize: "3.6vh", fontWeight: 800, lineHeight: 1, fontVariantNumeric: "tabular-nums" }}>{m.mesa}</div>
      {grelhados > 0 && <div style={{ fontSize: "1.45vh", fontWeight: 800, lineHeight: 1.1, marginTop: "0.3vh", letterSpacing: "0.02em" }}>{grelhados} GRELH.</div>}
      {temAtencao ? (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, background: TV.atraso, color: ESCURO, fontSize: "1.3vh", fontWeight: 800, lineHeight: 1.25 }}>ATENÇÃO</div>
      ) : temObs ? (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, background: TV.aviso, color: ESCURO, fontSize: "1.3vh", fontWeight: 800, lineHeight: 1.25 }}>OBS</div>
      ) : null}
    </div>
  );
}

function Area({ area, largura, mesas, pizzas }: { area: AreaMapa; largura: string; mesas: Map<number, MesaSaida>; pizzas: Map<number, PizzaDaMesa> }) {
  return (
    <div style={{ width: largura, height: "100%", display: "flex", flexDirection: "column", marginRight: "1.2vw" }}>
      <div style={{ fontSize: "1.9vh", fontWeight: 800, letterSpacing: "0.12em", color: TV.fraco, marginBottom: "0.8vh" }}>{area.titulo}</div>
      <div style={{ position: "relative", flex: 1, background: TV.bloco, borderRadius: "1.6vh", border: `0.15vh solid ${TV.borda}` }}>
        <div style={{ position: "absolute", left: "2.5%", right: "2.5%", top: "2%", bottom: "2%" }}>
          {area.mesas.map((m) => <Mesa key={m.mesa} area={area} m={m} dados={mesas.get(m.mesa)} pizza={pizzas.get(m.mesa)} />)}
        </div>
      </div>
    </div>
  );
}

const STATUS: Record<string, { rotulo: string; cor: string; fundo: string }> = {
  pronto: { rotulo: "PRONTA", cor: TV.ok, fundo: "#1c2e20" },
  forno: { rotulo: "NO FORNO", cor: TV.info, fundo: "#1c2c3d" },
  pendente: { rotulo: "PEDIDA", cor: TV.laranja, fundo: "#3a2712" },
};

// Tamanhos do cartão da pizza: a linha vai diminuindo conforme a fila cresce
// (o nome inteiro vale mais que a letra grande). "duas" = duas colunas, último
// recurso: sem o texto do estado, só a cor.
type TamanhoPizza = "g" | "m" | "p" | "duas";
const PIZZA: Record<TamanhoPizza, { passo: number; alt: number; nome: number; mesa: number; larguraMesa: string }> = {
  g: { passo: 7.4, alt: 6.6, nome: 2.8, mesa: 3.7, larguraMesa: "7.4vw" },
  m: { passo: 6, alt: 5.3, nome: 2.5, mesa: 3.2, larguraMesa: "6.6vw" },
  p: { passo: 5, alt: 4.4, nome: 2.3, mesa: 2.8, larguraMesa: "6vw" },
  duas: { passo: 5, alt: 4.4, nome: 2.2, mesa: 2.8, larguraMesa: "3.2vw" },
};

function Pizza({ p, agora, tamanho }: { p: PedidoRodizio; agora: number; tamanho: TamanhoPizza }) {
  const massa = ehMassa(p);
  const base = STATUS[p.status] ?? STATUS.pendente;
  // Massa não vai pro forno: "FAZENDO" no lugar de "NO FORNO".
  const s = massa && p.status === "forno" ? { ...base, rotulo: "FAZENDO" } : base;
  const t = PIZZA[tamanho];
  // Em duas colunas (fila grande) a palavra "MASSA" sai: a cor de areia já diz.
  const fr = massa ? (tamanho === "duas" ? "" : "MASSA ") : p.fracao === "inteira" ? "" : `${FRACAO_ROTULO[p.fracao]} `;
  // Aqui a linha é curta: "Penne · Bolonhesa", sem a palavra "molho".
  const nome = massa && (p.molho ?? "").trim() ? `${p.sabor.trim()} · ${(p.molho ?? "").trim()}` : p.sabor;
  const qtd = p.quantidade > 1 ? `${p.quantidade}× ` : "";
  const grande = tamanho === "g";
  return (
    <div style={{ display: "flex", alignItems: "center", background: s.fundo, borderLeft: `0.9vh solid ${s.cor}`, borderRadius: "1vh", padding: "0 0.8vw", marginBottom: `${t.passo - t.alt}vh`, height: `${t.alt}vh`, boxSizing: "border-box", overflow: "hidden" }}>
      <div style={{ width: t.larguraMesa, flexShrink: 0, color: TV.texto, fontWeight: 800, fontSize: `${t.mesa}vh`, lineHeight: 1, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
        {tamanho !== "duas" && <span style={{ fontSize: "1.5vh", color: TV.suave, marginRight: "0.3vw", letterSpacing: "0.06em" }}>MESA</span>}{p.mesa}
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: `${t.nome}vh`, fontWeight: 700, color: massa ? TV.areia : p.tipo === "doce" ? TV.rosa : TV.texto, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", lineHeight: 1.15 }}>
          {qtd}{fr}{nome}
          {p.observacao && !grande && <span style={{ color: TV.aviso, fontWeight: 600 }}> · {p.observacao}</span>}
        </div>
        {p.observacao && grande && <div style={{ fontSize: "1.6vh", color: TV.aviso, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.observacao}</div>}
      </div>
      {tamanho !== "duas" && (
        <div style={{ flexShrink: 0, marginLeft: "0.6vw", textAlign: "right" }}>
          <div style={{ fontSize: grande ? "1.8vh" : "1.6vh", fontWeight: 800, color: s.cor, letterSpacing: "0.05em" }}>{s.rotulo}</div>
          {grande && <div style={{ fontSize: "1.4vh", color: TV.fraco }}>{tempoEspera(p.status === "pronto" && p.pronto_em ? p.pronto_em : p.criado_em, agora)}</div>}
        </div>
      )}
    </div>
  );
}

function Legenda({ cor, borda, texto }: { cor: string; borda: string; texto: string }) {
  return (
    <span style={{ display: "inline-flex", alignItems: "center", marginRight: "1.6vw" }}>
      <span style={{ display: "inline-block", width: "2.2vh", height: "2.2vh", borderRadius: "0.5vh", background: cor, border: borda, boxSizing: "border-box", marginRight: "0.5vw" }} />
      {texto}
    </span>
  );
}

// Quantas linhas um texto ocupa numa largura (vw), com a letra em vh. Letra em
// negrito ≈ 0,58 da altura; arredonda pra cima (melhor sobrar que cortar).
const linhasDe = (texto: string, larguraVw: number, fonteVh: number) =>
  Math.max(1, Math.ceil(texto.length / Math.max(6, Math.floor(larguraVw / (fonteVh * 0.58 * 0.5625)))));
// Largura útil do texto de um aviso, por nº de colunas (a coluna da direita tem ~39vw).
const LARGURA_TEXTO: Record<number, number> = { 1: 34, 2: 14.5 };

export function QuadroSaida({ dados, agora, conectado = true }: { dados: DadosSaida; agora: number; conectado?: boolean }) {
  const mesas = new Map(dados.mesas.map((m) => [m.mesa, m]));
  const fila = pizzasDaSaida(dados.pedidos, agora);
  const temMassa = fila.some(ehMassa);
  const pizzasPorMesa = new Map<number, PizzaDaMesa>();
  for (const p of fila) {
    const x = pizzasPorMesa.get(p.mesa) ?? { pronta: 0, forno: 0, pedida: 0 };
    if (p.status === "pronto") x.pronta++; else if (p.status === "forno") x.forno++; else x.pedida++;
    pizzasPorMesa.set(p.mesa, x);
  }
  const comGrelhados = dados.mesas.filter((m) => m.grelhados > 0);
  const comObs = dados.mesas.filter((m) => m.obs.length > 0).map((m) => ({ mesa: m.mesa, texto: m.obs.join(" · ") }));
  // Reclamações: a mais antiga em cima (é a que está esperando há mais tempo).
  const atencoes = dados.mesas
    .flatMap((m) => m.atencao.map((a) => ({ mesa: m.mesa, ...a })))
    .sort((a, b) => (a.desde ?? "").localeCompare(b.desde ?? ""));

  // OBSERVAÇÃO E ATENÇÃO NUNCA FICAM ESCONDIDAS (pedido do Rafael, 05/12): elas
  // ocupam o que precisarem — quebram linha, passam pra duas colunas e, no
  // limite, diminuem a letra — e quem cede espaço são as pizzas, que têm o
  // "+ N na fila". As contas são em vh (tela 16:9, 1vh = 0,5625vw).
  const AT_FONTE = 2.5;
  const atAltura = atencoes.length === 0 ? 0
    : 5.2 + atencoes.reduce((s, a) => s + linhasDe(`${a.texto} · há 10 min`, LARGURA_TEXTO[1], AT_FONTE) * AT_FONTE * 1.2 + 0.7, 0);
  let obsFonte = 2.7, obsColunas: (typeof comObs)[] = [comObs], obsAltura = 5.4;
  if (comObs.length > 0) {
    for (const [fonte, n] of [[2.7, 1], [2.7, 2], [2.3, 2], [2, 2]] as const) {
      const porColuna = Math.ceil(comObs.length / n);
      const cols = Array.from({ length: n }, (_, i) => comObs.slice(i * porColuna, (i + 1) * porColuna)).filter((c) => c.length > 0);
      const alt = 2.7 + Math.max(...cols.map((c) => c.reduce((s, o) => s + linhasDe(o.texto, LARGURA_TEXTO[n], fonte) * fonte * 1.2 + 0.7, 0)));
      obsFonte = fonte; obsColunas = cols; obsAltura = alt;
      if (atAltura + alt <= 46) break;
    }
  }
  const grelhLinhas = Math.min(2, Math.ceil(comGrelhados.length / 9));
  const rodapeAltura = (comGrelhados.length > 0 ? 2.7 + grelhLinhas * 4.2 : 0) + (dados.semMesa.length > 0 ? 4.4 : 0);
  // O que sobra pras pizzas: uma coluna, com a linha diminuindo até caber
  // (grande → média → pequena); só se nem assim couber, duas colunas.
  const livre = Math.max(10, 92 - 3.5 - atAltura - obsAltura - rodapeAltura);
  const cabe = (t: TamanhoPizza) => Math.max(1, Math.floor(livre / PIZZA[t].passo));
  const tamanho: TamanhoPizza = (["g", "m", "p"] as const).find((t) => fila.length <= cabe(t)) ?? "duas";
  const duas = tamanho === "duas";
  const cabem = duas ? Math.max(1, Math.floor((livre - 2.6) / PIZZA.duas.passo)) * 2 : cabe(tamanho);
  const visiveis = fila.slice(0, cabem);
  const sobra = fila.length - visiveis.length;
  const metade = duas ? Math.ceil(visiveis.length / 2) : visiveis.length;
  const colunas = duas ? [visiveis.slice(0, metade), visiveis.slice(metade)] : [visiveis];

  const hora = new Date(agora).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" });
  const titulo = { fontSize: "1.9vh", fontWeight: 800, letterSpacing: "0.12em", color: TV.fraco, marginBottom: "0.8vh" } as const;

  return (
    <div style={{ position: "fixed", top: 0, left: 0, width: "100%", height: "100%", boxSizing: "border-box", background: TV.fundo, color: TV.texto, fontFamily: FONTE, overflow: "hidden", padding: "1.6vh 1.2vw 1.2vh", display: "flex" }}>
      {/* ------------------------------------------------ mapa do salão */}
      <div style={{ width: "58vw", height: "100%", display: "flex", flexDirection: "column" }}>
        <div style={{ flex: 1, display: "flex", minHeight: 0 }}>
          <Area area={MAPA_SALAO[0]} largura="34vw" mesas={mesas} pizzas={pizzasPorMesa} />
          <Area area={MAPA_SALAO[1]} largura="21.6vw" mesas={mesas} pizzas={pizzasPorMesa} />
        </div>
        <div style={{ fontSize: "1.7vh", color: TV.suave, marginTop: "1vh", whiteSpace: "nowrap", overflow: "hidden" }}>
          <Legenda cor={TV.laranja} borda="none" texto="Grelhados" />
          <Legenda cor="#3a2a20" borda="0.2vh solid #57463b" texto="Ocupada" />
          <Legenda cor="transparent" borda={`0.2vh solid ${TV.borda}`} texto="Livre" />
          <Legenda cor={TV.aviso} borda="none" texto="Observação" />
          <Legenda cor={TV.atraso} borda="none" texto="Atenção" />
          <Legenda cor="transparent" borda={`0.5vh solid ${TV.ok}`} texto={temMassa ? "Pronto pra mesa" : "Pizza pronta"} />
        </div>
      </div>

      {/* ------------------------------------------------ pizzas e avisos */}
      <div style={{ flex: 1, minWidth: 0, height: "100%", display: "flex", flexDirection: "column", marginLeft: "0.4vw" }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", marginBottom: "1vh" }}>
          <span style={{ fontSize: "2.8vh", fontWeight: 800, letterSpacing: "0.04em" }}>SAÍDA DO RODÍZIO</span>
          <span style={{ display: "inline-flex", alignItems: "center" }}>
            {!conectado && <span style={{ color: TV.atraso, fontWeight: 800, fontSize: "1.7vh", marginRight: "0.8vw" }}>SEM CONEXÃO</span>}
            <span style={{ width: "1.4vh", height: "1.4vh", borderRadius: "0.7vh", background: conectado ? TV.ok : TV.atraso, display: "inline-block", marginRight: "0.6vw" }} />
            <span style={{ fontSize: "3vh", fontWeight: 800, color: TV.suave, fontVariantNumeric: "tabular-nums" }}>{hora}</span>
          </span>
        </div>

        <div style={titulo}>{temMassa ? "PIZZAS E MASSAS" : "PIZZAS"}{fila.length > 0 ? ` · ${fila.length}` : ""}</div>
        <div style={{ flex: 1, minHeight: 0, overflow: "hidden" }}>
          {fila.length === 0 ? (
            <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: TV.bloco, borderRadius: "1.6vh", color: TV.fraco, fontSize: "2.8vh", fontWeight: 700 }}>Nenhuma pizza pedida</div>
          ) : (
            <>
              <div style={{ display: "flex" }}>
                {colunas.map((col, i) => (
                  <div key={i} style={{ flex: 1, minWidth: 0, marginRight: duas && i === 0 ? "0.6vw" : 0 }}>
                    {col.map((p) => <Pizza key={p.id} p={p} agora={agora} tamanho={tamanho} />)}
                  </div>
                ))}
              </div>
              {sobra > 0 && <div style={{ fontSize: "1.8vh", fontWeight: 700, color: TV.laranja }}>+ {sobra} na fila</div>}
            </>
          )}
        </div>

        {/* Avisos: nunca encolhem nem cortam (flexShrink 0, sem overflow). */}
        <div style={{ flexShrink: 0, marginTop: "1vh" }}>
          {atencoes.length > 0 && (
            <div style={{ background: TV.atencaoFundo, border: `0.25vh solid ${TV.atraso}`, borderRadius: "1.2vh", padding: "0.8vh 0.7vw 0.3vh", marginBottom: "1vh" }}>
              <div style={{ ...titulo, color: TV.atraso }}>ATENÇÃO{atencoes.length > 1 ? ` · ${atencoes.length}` : ""}</div>
              {atencoes.map((a, i) => (
                <div key={i} style={{ display: "flex", alignItems: "flex-start", marginBottom: "0.7vh", fontSize: `${AT_FONTE}vh`, lineHeight: 1.2 }}>
                  <span style={{ background: TV.atraso, color: ESCURO, fontWeight: 800, borderRadius: "0.6vh", padding: "0 0.5vw", marginRight: "0.6vw", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{a.mesa}</span>
                  <span style={{ flex: 1, minWidth: 0, fontWeight: 700, wordWrap: "break-word" }}>
                    {a.texto}
                    {a.desde && <span style={{ color: TV.atencao, fontWeight: 600, fontSize: "1.7vh" }}> · {tempoEspera(a.desde, agora)}</span>}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div style={titulo}>OBSERVAÇÕES{comObs.length > 1 ? ` · ${comObs.length}` : ""}</div>
          {comObs.length === 0 ? (
            <div style={{ fontSize: "1.8vh", color: TV.fraco, marginBottom: "0.6vh" }}>Nenhuma mesa com observação.</div>
          ) : (
            <div style={{ display: "flex", alignItems: "flex-start" }}>
              {obsColunas.map((col, i) => (
                <div key={i} style={{ flex: 1, minWidth: 0, marginRight: i < obsColunas.length - 1 ? "0.8vw" : 0 }}>
                  {col.map((o) => (
                    <div key={o.mesa} style={{ display: "flex", alignItems: "flex-start", marginBottom: "0.7vh", fontSize: `${obsFonte}vh`, lineHeight: 1.2 }}>
                      <span style={{ background: TV.aviso, color: ESCURO, fontWeight: 800, borderRadius: "0.6vh", padding: "0 0.5vw", marginRight: "0.6vw", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{o.mesa}</span>
                      <span style={{ flex: 1, minWidth: 0, fontWeight: 700, wordWrap: "break-word" }}>{o.texto}</span>
                    </div>
                  ))}
                </div>
              ))}
            </div>
          )}

          {comGrelhados.length > 0 && (
            <>
              <div style={{ ...titulo, marginTop: "0.6vh" }}>GRELHADOS</div>
              <div style={{ lineHeight: 1, maxHeight: `${grelhLinhas * 4.2}vh`, overflow: "hidden" }}>
                {comGrelhados.map((m) => (
                  <span key={m.mesa} style={{ display: "inline-block", background: TV.laranja, color: ESCURO, fontWeight: 800, fontSize: "2.5vh", borderRadius: "0.6vh", padding: "0.4vh 0.5vw", margin: "0 0.4vw 0.6vh 0", fontVariantNumeric: "tabular-nums" }}>
                    {m.mesa}<span style={{ fontSize: "1.6vh", fontWeight: 700 }}> ×{m.grelhados}</span>
                  </span>
                ))}
              </div>
            </>
          )}
          {dados.semMesa.length > 0 && (
            <div style={{ marginTop: "0.6vh", background: TV.atencaoFundo, border: `0.2vh solid ${TV.atencao}`, borderRadius: "0.8vh", padding: "0.5vh 0.5vw", fontSize: "1.8vh", lineHeight: 1.25, color: TV.atencao, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
              GRELHADOS SEM MESA: {dados.semMesa.slice(0, 8).map((s) => `comanda ${s.numero} (${s.grelhados})`).join(", ")}{dados.semMesa.length > 8 ? "…" : ""}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
