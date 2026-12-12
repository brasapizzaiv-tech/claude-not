import { RodizioCard } from "@/components/rodizio-card";
import { TV } from "@/lib/tv-cores";
import { CARDS_POR_COLUNA, type PedidoRodizio } from "@/lib/rodizio";

// O QUADRO DE PEDIDOS DO RODÍZIO
//
// Um arquivo só, usado pelas duas versões da TV (a que atualiza sozinha pelo
// navegador e a simples, que recarrega a página inteira): antes o mesmo quadro
// estava escrito duas vezes, e mudar uma e esquecer a outra era questão de
// tempo.
//
// A divisão SALGADAS | DOCES existe porque são dois fornos e duas pessoas. Mas
// na maior parte da noite só um lado tem pedido — e aí metade da TV ficava
// preta enquanto o outro lado espremia seis cartões. Agora, quando só um tipo
// tem fila, ele toma a tela toda e se abre em duas colunas de cartões: cabe o
// dobro, com a letra do mesmo tamanho.
//
// MASSAS (12/12/2026) é o terceiro grupo: a porção pequena pedida pela folha da
// mesa. A regra continua a mesma — só aparece a coluna que tem pedido. Com os
// três ao mesmo tempo, as colunas ficam mais estreitas e o cartão um pouco
// menor (o nome quebra a linha, nunca abrevia).

export function QuadroRodizio({
  salgadas,
  doces,
  massas = [],
  agora,
}: {
  salgadas: PedidoRodizio[];
  doces: PedidoRodizio[];
  massas?: PedidoRodizio[];
  agora: number;
}) {
  const grupos = ([
    { titulo: "SALGADAS", cor: TV.laranja, lista: salgadas },
    { titulo: "DOCES", cor: TV.rosa, lista: doces },
    { titulo: "MASSAS", cor: TV.areia, lista: massas },
  ] as const).filter((g) => g.lista.length > 0);

  if (grupos.length <= 1) {
    const g = grupos[0] ?? { titulo: "SALGADAS", cor: TV.laranja, lista: salgadas };
    return (
      <div style={{ flex: 1, minHeight: 0, padding: "20px 24px 0" }}>
        <Coluna titulo={g.titulo} cor={g.cor} lista={g.lista} agora={agora} cabem={CARDS_POR_COLUNA * 2} duasColunas />
      </div>
    );
  }

  const tres = grupos.length === 3;
  return (
    <div style={{ flex: 1, minHeight: 0, display: "flex", gap: tres ? 18 : 24, padding: "20px 24px 0" }}>
      {grupos.map((g) => (
        <div key={g.titulo} style={{ flex: 1, minWidth: 0 }}>
          <Coluna titulo={g.titulo} cor={g.cor} lista={g.lista} agora={agora} cabem={CARDS_POR_COLUNA} escala={tres ? 0.8 : 1} />
        </div>
      ))}
    </div>
  );
}

function Coluna({
  titulo,
  cor,
  lista,
  agora,
  cabem,
  duasColunas = false,
  escala = 1,
}: {
  titulo: string;
  cor: string;
  lista: PedidoRodizio[];
  agora: number;
  cabem: number;
  duasColunas?: boolean;
  escala?: number;
}) {
  const visiveis = lista.slice(0, cabem);
  const resto = lista.length - visiveis.length;
  return (
    <div style={{ display: "flex", flexDirection: "column", minHeight: 0, height: "100%" }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 12 }}>
        <span style={{ fontSize: "2.8vh", fontWeight: 900, letterSpacing: "0.12em", color: cor }}>{titulo}</span>
        <span style={{ fontSize: "2.1vh", fontWeight: 700, color: TV.fraco }}>{lista.length}</span>
      </div>
      <div
        style={
          duasColunas
            ? { display: "flex", flexWrap: "wrap", gap: 12, alignContent: "flex-start" }
            : { display: "flex", flexDirection: "column", gap: 12 }
        }
      >
        {visiveis.map((p) => (
          <div key={p.id} style={duasColunas ? { width: "calc(50% - 6px)" } : undefined}>
            <RodizioCard p={p} agora={agora} tv escala={escala} />
          </div>
        ))}
      </div>
      {resto > 0 && (
        <div style={{ marginTop: 12, textAlign: "center", fontSize: "2.4vh", fontWeight: 800, color: cor }}>
          +{resto} na fila
        </div>
      )}
    </div>
  );
}
