import { Bloco, Cartao, Dado, Explicacao } from "@/components/painel-pecas";
import { plural, voltou } from "@/lib/campanhas-tela";
import { moedaBR } from "@/lib/format";
import type { ResumoRecompra } from "@/lib/wpp-recompra";

const diaMes = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/** De quem comprou depois da mensagem, quem pediu de novo em 30, 60 e 90 dias.
 *  `vendido` = as primeiras compras; `custo` = o custo na Meta, null sem o preço. */
export function Recompra({ recompra, vendido, custo }: { recompra: ResumoRecompra; vendido: number; custo: number | null }) {
  const n = recompra.reativados, ultima = recompra.faixas[recompra.faixas.length - 1];
  if (n === 0) return null;
  return (
    <Cartao titulo="Voltaram a comprar" direita={
      <Explicacao botao="O que é" titulo="Voltaram a comprar" className="btn-mini">
        <p>De quem comprou depois da mensagem, quantos pediram de novo depois daquela primeira compra. Cada prazo conta do dia da primeira compra de cada pessoa.</p>
        <p>Pedido sem cupom é o melhor sinal: a pessoa voltou pelo restaurante, não pelo desconto.</p>
      </Explicacao>}>
      <Bloco>
        {recompra.faixas.map((f) => (
          <div key={f.dias} className="py-1.5">
            <Dado nome={`Em ${f.dias} dias`}>{f.pessoas} de {n}</Dado>
            <p className="text-[13.5px] text-texto-suave">
              {f.pedidos === 0 ? "Nenhum pedido novo" : `${plural(f.pedidos, "pedido", "pedidos")}, ${moedaBR(f.valor)}: ${f.comCupom} com cupom e ${f.pedidos - f.comCupom} sem`}
              {f.contandoAte && `. Ainda contando, até ${diaMes(f.contandoAte)}`}
            </p>
          </div>
        ))}
      </Bloco>
      {custo ? <Bloco><Dado nome="Retorno com essas compras">{voltou((vendido + ultima.valor) / custo)}</Dado><p className="text-[13.5px] text-texto-suave">Para cada R$ 1,00: a primeira compra mais as novas em {ultima.dias} dias.</p></Bloco> : null}
    </Cartao>
  );
}
