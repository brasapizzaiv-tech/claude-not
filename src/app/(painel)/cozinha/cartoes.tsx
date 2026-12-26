"use client";

// Os cartões do tablet da cozinha: pedido do delivery e pedido do rodízio.
// Nome da pizza em 23 px, e palavra nunca parte ao meio (só quebra entre palavras).
// A TV da cozinha tem o cartão dela (components/rodizio-card.tsx).
import { Icone } from "@/components/icone";
import { horaAlvo, partesDoItem, type PedidoCozinha } from "@/lib/cozinha-delivery";
import { deliveryAtrasado, rodizioAtrasado } from "@/lib/cozinha-tablet";
import { ehMassa, minutosDesde, rotuloMolho, tempoEspera, type FracaoRodizio, type PedidoRodizio } from "@/lib/rodizio";
import { separarQtd } from "@/lib/sabores-linhas";
import { TV } from "@/lib/tv-cores";

export const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });

const semPartir: React.CSSProperties = { overflowWrap: "normal", wordBreak: "keep-all" };
const quadro = (atrasado: boolean): React.CSSProperties => ({
  borderRadius: 18, background: TV.bloco, boxShadow: atrasado ? `inset 0 0 0 3px ${TV.atraso}` : `inset 0 0 0 1px ${TV.borda}`,
});
export const estiloAcao = (cor: "ok" | "info", preso = false): React.CSSProperties => ({
  border: 0, borderRadius: 14, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap", opacity: preso ? 0.45 : 1,
  background: cor === "ok" ? TV.ok : TV.info, color: cor === "ok" ? TV.sobreOk : TV.sobreInfo,
});

function Observacao({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ alignSelf: "flex-start", fontSize: 18, fontWeight: 700, lineHeight: 1.25, padding: "6px 12px", borderRadius: 10, background: TV.atencaoFundo, color: TV.atencao }}>
      <Icone nome="alerta" tamanho={17} className="mr-1.5" />{children}
    </div>
  );
}

// Escolha em dobro ("2x Legumes"): a quantidade em destaque, igual ao papel.
function Escolha({ texto, tamanho, forte }: { texto: string; tamanho: number; forte: boolean }) {
  const dobro = separarQtd(texto);
  return (
    <div style={{ fontSize: tamanho, fontWeight: forte || dobro ? 700 : 500, color: forte || dobro ? TV.texto : TV.medio, lineHeight: 1.25, paddingLeft: 24, textIndent: -14, ...semPartir }}>
      {dobro
        ? <><span style={{ display: "inline-block", background: TV.laranja, color: TV.fundo, fontWeight: 700, borderRadius: 8, padding: "0 8px", marginRight: 6, textIndent: 0 }}>{dobro.qtd}x</span>{dobro.resto}</>
        : <>• {texto}</>}
    </div>
  );
}

export function CartaoDelivery({ p, agora, preso, onPronto }: { p: PedidoCozinha; agora: number; preso: boolean; onPronto: () => void }) {
  const atrasado = deliveryAtrasado(p, agora);
  const alvo = horaAlvo(p);
  const retirada = p.tipo === "retirada";
  return (
    <article data-pedido={p.id} style={{ ...quadro(atrasado), padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span className="font-numero" style={{ fontSize: 42, fontWeight: 700, lineHeight: 1 }}>{p.numero ?? "—"}</span>
          <span style={{ fontSize: 16, fontWeight: 700, padding: "6px 12px", borderRadius: 999, background: retirada ? TV.areiaFundo : TV.infoFundo, color: retirada ? TV.areia : TV.info }}>
            {retirada ? "Retirada" : "Entrega"}
          </span>
          <span className="font-numero" title="Há quanto tempo está na cozinha" style={{ marginLeft: "auto", fontSize: 24, fontWeight: 700, whiteSpace: "nowrap", color: atrasado ? TV.atencao : TV.texto }}>
            {minutosDesde(p.desde, agora)} min
          </span>
        </div>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginTop: 6, fontSize: 17 }}>
          <span style={{ flex: 1, minWidth: 0, color: TV.suave, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{p.nome}</span>
          {alvo && (
            <span style={{ whiteSpace: "nowrap", fontWeight: 700, color: atrasado ? TV.atencao : p.agendado_para ? TV.texto : TV.suave }}>
              {p.agendado_para ? (retirada ? "retira às" : "entrega às") : "previsão"} {hhmm(alvo)}
            </span>
          )}
        </div>
      </div>

      {/* itens, do jeito que saem no papel */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {p.itens.length === 0 && <div style={{ fontSize: 18, color: TV.suave }}>Sem itens</div>}
        {p.itens.map((it, i) => {
          const { nome, sabores, linhas } = partesDoItem(it.descricao);
          return (
            <div key={i} style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <div style={{ fontSize: 23, fontWeight: 700, lineHeight: 1.2, ...semPartir }}>
                <span style={{ color: TV.destaque }}>{it.qtd}×</span> {nome}
              </div>
              {sabores && <div style={{ fontSize: 23, fontWeight: 700, lineHeight: 1.2, ...semPartir }}>{sabores}</div>}
              {linhas.map((l, j) =>
                l.tipo === "etapa" ? (
                  <div key={j} style={{ fontSize: 15, fontWeight: 700, color: TV.areia, marginTop: 4 }}>{l.texto}</div>
                ) : l.tipo === "borda" ? (
                  <div key={j} style={{ alignSelf: "flex-start", fontSize: 18, fontWeight: 700, color: TV.destaque, border: `2px solid ${TV.laranja}`, borderRadius: 10, padding: "2px 10px", margin: "2px 0" }}>{l.texto}</div>
                ) : l.tipo === "obs" ? (
                  <Observacao key={j}>{l.texto}</Observacao>
                ) : (
                  <Escolha key={j} texto={l.texto} tamanho={l.tipo === "sabor" ? 23 : 19} forte={l.tipo === "sabor"} />
                ),
              )}
            </div>
          );
        })}
        {p.observacao && <Observacao>{p.observacao}</Observacao>}
      </div>

      <button type="button" data-chave={`d:${p.id}`} onClick={onPronto} disabled={preso} aria-busy={preso} aria-label={`Pedido ${p.numero ?? ""}: pronto`} style={{ ...estiloAcao("ok", preso), marginTop: "auto", minHeight: 62, flex: "none", fontSize: 22 }}>
        Pronto
      </button>
    </article>
  );
}

const FRACAO: Record<FracaoRodizio, string> = { inteira: "Inteira", meia: "Meia", quarto: "1/4" };

function Selo({ fundo, cor, children }: { fundo: string; cor: string; children: React.ReactNode }) {
  return <span style={{ padding: "1px 9px", borderRadius: 999, background: fundo, color: cor, fontWeight: 700, whiteSpace: "nowrap" }}>{children}</span>;
}

/** `embaixo`: coluna estreita (três lado a lado) — o botão vira uma linha
 *  inteira embaixo, pro nome da pizza não ficar espremido ao lado dele. */
export function CartaoRodizio({ p, agora, preso, embaixo = false, onAvancar, onOpcoes }: {
  p: PedidoRodizio; agora: number; preso: boolean; embaixo?: boolean; onAvancar: () => void; onOpcoes: () => void;
}) {
  const massa = ehMassa(p);
  const atrasado = rodizioAtrasado(p, agora);
  const molho = massa ? (p.molho ?? "").trim() : "";
  // Massa não tem forno: um toque e saiu.
  const pronto = massa || p.status === "forno";
  const acao = pronto ? "Pronto" : "No forno";
  return (
    <article data-pedido={p.id} style={{ ...quadro(atrasado), padding: "8px 12px 8px 4px", display: "flex", flexDirection: embaixo ? "column" : "row", alignItems: embaixo ? "stretch" : "center", gap: embaixo ? 4 : 8 }}>
      <button
        type="button"
        onClick={onOpcoes}
        aria-haspopup="dialog"
        aria-label={`Mesa ${p.mesa}, ${p.sabor}: opções do pedido`}
        style={{ flex: 1, minWidth: 0, minHeight: 72, display: "flex", alignItems: "center", gap: 10, border: 0, padding: "4px 0", borderRadius: 14, background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}
      >
        <span style={{ width: 62, flex: "none", textAlign: "center" }}>
          <span style={{ display: "block", fontSize: 14, fontWeight: 600, color: TV.suave }}>mesa</span>
          <span className="font-numero" style={{ display: "block", fontSize: 38, fontWeight: 700, lineHeight: 1 }}>{p.mesa}</span>
        </span>
        <span style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", gap: 4 }}>
          <span style={{ fontSize: 23, fontWeight: 700, lineHeight: 1.15, ...semPartir }}>
            {p.quantidade > 1 && <span style={{ color: TV.destaque }}>{p.quantidade}× </span>}{p.sabor.trim()}
          </span>
          {molho && <span style={{ fontSize: 20, fontWeight: 700, lineHeight: 1.15, color: TV.areia, ...semPartir }}>{rotuloMolho(molho)}</span>}
          <span style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 8px", fontSize: 17, fontWeight: 600, color: atrasado ? TV.atencao : TV.suave }}>
            {massa
              ? <Selo fundo={TV.areiaFundo} cor={TV.areia}>Massa</Selo>
              : <Selo fundo={p.fracao === "inteira" ? TV.bloco2 : TV.aviso} cor={p.fracao === "inteira" ? TV.texto : TV.fundo}>{FRACAO[p.fracao]}</Selo>}
            {p.tipo === "doce" && <Selo fundo={TV.rosaFundo} cor={TV.rosa}>Doce</Selo>}
            <span style={{ whiteSpace: "nowrap" }}>{tempoEspera(p.criado_em, agora)}</span>
            {p.status === "forno" && !massa && <span style={{ color: TV.info }}><Icone nome="fogo" tamanho={18} titulo="No forno" /></span>}
            {p.garcom && <span style={{ color: TV.suave }}>{p.garcom.split(" ")[0]}</span>}
          </span>
          {p.observacao && <Observacao>{p.observacao}</Observacao>}
        </span>
      </button>
      <button
        type="button"
        data-chave={`r:${p.id}`}
        onClick={onAvancar}
        disabled={preso}
        aria-busy={preso}
        aria-label={`Mesa ${p.mesa}, ${p.sabor}: ${acao.toLowerCase()}`}
        style={{ ...estiloAcao(pronto ? "ok" : "info", preso), flex: "none", width: embaixo ? "auto" : 124, height: embaixo ? 56 : 64, marginLeft: embaixo ? 8 : 0, fontSize: 20 }}
      >
        {acao}
      </button>
    </article>
  );
}
