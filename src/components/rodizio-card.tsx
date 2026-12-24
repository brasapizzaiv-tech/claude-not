"use client";
import { Icone } from "@/components/icone";

// Card de um pedido do rodízio — o mesmo desenho na TV (só leitura) e no
// tablet da cozinha (com botões). Feito pra ser lido de longe: mesa e sabor
// grandes, selo colorido da fração, tempo de espera.
import { FRACAO_ROTULO, STATUS_COR, ESPERA_ALERTA_MIN, ehMassa, minutosDesde, rotuloMolho, rotuloStatus, tempoEspera, type PedidoRodizio } from "@/lib/rodizio";
import { TV } from "@/lib/tv-cores";

export function RodizioCard({
  p,
  agora,
  escala = 1,
  tv = false,
  acoes,
  acoesEmbaixo = false,
}: {
  p: PedidoRodizio;
  agora: number;
  escala?: number;          // 1 = TV; 0.85 = tablet (mais cards na tela)
  tv?: boolean;             // na TV o cartão mede pela ALTURA da tela
  acoes?: React.ReactNode;  // botões do tablet
  acoesEmbaixo?: boolean;   // coluna estreita (3 colunas no tablet): botões numa linha embaixo, pro nome não espremer
}) {
  const cor = STATUS_COR[p.status];
  const esperaMin = minutosDesde(p.criado_em, agora);
  const atrasado = p.status === "pendente" && esperaMin >= ESPERA_ALERTA_MIN;
  // No tablet o cartão é medido em pixels, porque o tablet é sempre o mesmo
  // aparelho. Na TV não: o mesmo projeto tem que servir numa de 32" e numa de
  // 50", então tudo é medido em "por cento da altura da tela" — os números
  // continuam sendo os do projeto de 1080p, só mudam de unidade. Era isto que
  // faltava: em pixel fixo, a TV de 768p cortava o sexto cartão.
  const px = tv
    ? (n: number) => `${((n * escala) / 10.8).toFixed(2)}vh`
    : (n: number) => `${Math.round(n * escala)}px`;
  // Nome do sabor NUNCA abreviado: nome comprido só diminui a letra e quebra
  // em quantas linhas precisar ("Bacon com Cebola Caramelizada" tem que caber).
  const nome = p.sabor.trim();
  const maiorPalavra = Math.max(...nome.split(/\s+/).map((w) => w.length));
  const tamSabor = nome.length > 30 || (!tv && maiorPalavra > 12) ? 24 : nome.length > 20 || (!tv && maiorPalavra > 9) ? 28 : 34;
  // No tablet a palavra nunca parte: o nome ocupa pelo menos a maior palavra e, se
  // faltar largura, quem desce pra linha de baixo é o botão.
  const quebra: React.CSSProperties = tv ? { overflowWrap: "anywhere" } : { overflowWrap: "normal" };
  // Massa (porção da folha da mesa): selo "MASSA" no lugar da fração e o molho
  // numa linha própria, pra cozinha ler as duas escolhas separadas.
  const massa = ehMassa(p);
  const molho = massa ? (p.molho ?? "").trim() : "";

  const tempo = (
    <div style={{ textAlign: "right", minWidth: px(100), flexShrink: 0 }}>
      <div
        style={{
          fontSize: px(26),
          fontWeight: 900,
          color: atrasado ? TV.atraso : cor.texto,
          fontVariantNumeric: "tabular-nums",
        }}
      >
        {p.status === "pronto" ? "✓" : tempoEspera(p.criado_em, agora)}
      </div>
      {p.garcom && <div style={{ fontSize: px(13), color: cor.texto, opacity: 0.7 }}>{p.garcom.split(" ")[0]}</div>}
    </div>
  );

  return (
    <div
      style={{
        background: cor.fundo,
        borderLeft: `${px(14)} solid ${cor.borda}`,
        borderRadius: px(16),
        padding: `${px(14)} ${px(18)}`,
        display: "flex",
        alignItems: "center",
        flexWrap: tv ? undefined : "wrap",
        gap: px(18),
        minHeight: px(96),
        boxShadow: atrasado ? `0 0 0 3px ${TV.atraso} inset` : undefined,
      }}
    >
      {/* mesa */}
      <div style={{ textAlign: "center", minWidth: px(96) }}>
        <div style={{ fontSize: px(14), letterSpacing: "0.15em", color: cor.texto, opacity: 0.8, fontWeight: 700 }}>MESA</div>
        <div style={{ fontSize: px(56), lineHeight: 1, fontWeight: 900, color: "#fff", fontVariantNumeric: "tabular-nums" }}>{p.mesa}</div>
      </div>

      {/* sabor + detalhes */}
      <div style={tv ? { flex: 1, minWidth: 0 } : { flex: "1000 1 0%", minWidth: "min-content" }}>
        <div style={{ display: "flex", alignItems: "center", gap: px(10), flexWrap: "wrap" }}>
          <span
            style={{
              fontSize: px(13),
              fontWeight: 900,
              letterSpacing: "0.08em",
              padding: `${px(3)} ${px(10)}`,
              borderRadius: px(8),
              background: massa ? TV.areia : p.fracao === "inteira" ? TV.texto : p.fracao === "meia" ? TV.aviso : TV.rosa,
              color: "#111",
            }}
          >
            {massa ? "MASSA" : FRACAO_ROTULO[p.fracao]}
          </span>
          {p.quantidade > 1 && (
            <span style={{ fontSize: px(22), fontWeight: 900, color: "#fff" }}>{p.quantidade}×</span>
          )}
          <span style={{ fontSize: px(12), fontWeight: 700, color: cor.borda, letterSpacing: "0.1em" }}>{rotuloStatus(p)}</span>
        </div>
        <div
          style={{
            fontSize: px(tamSabor),
            lineHeight: 1.1,
            fontWeight: 900,
            color: "#fff",
            marginTop: px(4),
            ...quebra,
          }}
        >
          {nome}
        </div>
        {molho && (
          <div style={{ fontSize: px(24), lineHeight: 1.15, fontWeight: 800, color: TV.areia, marginTop: px(2), ...quebra }}>{rotuloMolho(molho)}</div>
        )}
        {p.observacao && (
          <div style={{ fontSize: px(20), color: TV.aviso, fontWeight: 700, marginTop: px(2) }}><Icone nome="alerta" tamanho={18} className="mr-1.5" /> {p.observacao}</div>
        )}
      </div>

      {acoesEmbaixo ? null : tempo}

      {acoes && acoesEmbaixo
        ? <div style={{ flexBasis: "100%", display: "flex", alignItems: "center", gap: px(12) }}><div style={{ flex: 1, minWidth: 0 }}>{acoes}</div>{tempo}</div>
        : acoes && <div style={{ flex: "1 0 auto" }}>{acoes}</div>}
    </div>
  );
}
