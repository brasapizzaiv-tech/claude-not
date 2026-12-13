import type { ResumoRecompra } from "@/lib/wpp-recompra";
import { textoRetorno } from "@/lib/wpp-retorno";

const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const diaMes = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });

/**
 * "Voltaram a pedir?": de quem comprou depois da mensagem da campanha, quem
 * pediu de novo em 30, 60 e 90 dias. `vendido` = as primeiras compras (o mesmo
 * número do "Valeu a pena?"); `custo` = o custo na Meta, null sem o preço.
 */
export function Recompra({ recompra, vendido, custo }: { recompra: ResumoRecompra; vendido: number; custo: number | null }) {
  if (recompra.reativados === 0) return null;
  const n = recompra.reativados;
  const ultima = recompra.faixas[recompra.faixas.length - 1];
  const comRecompra = custo ? (vendido + ultima.valor) / custo : null;
  return (
    <div className="mb-4 rounded-cartao bg-painel-cartao p-4 text-sm">
      <p className="font-semibold">Voltaram a pedir?</p>
      <p className="mb-3 text-texto-suave">
        {n === 1 ? "A pessoa que comprou" : `Das ${n} pessoas que compraram`} depois da mensagem: quem pediu de novo depois daquela primeira compra. Cada prazo conta do dia da primeira compra de cada pessoa.
      </p>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {recompra.faixas.map((f) => (
          <div key={f.dias} className="rounded-cartao bg-painel-fundo p-3">
            <div className="rotulo">Em {f.dias} dias</div>
            <div className="font-numero text-xl font-semibold">{f.pessoas} de {n}<span className="ml-1 text-sm text-texto-suave">{Math.round((f.pessoas / n) * 100)}%</span></div>
            <div className="text-xs text-texto-suave">{f.pedidos === 0 ? "nenhum pedido novo" : `${f.pedidos} ${f.pedidos === 1 ? "pedido" : "pedidos"} · ${brl(f.valor)}`}</div>
            {f.pedidos > 0 && <div className="text-xs text-texto-suave">{f.comCupom} com cupom · {f.pedidos - f.comCupom} sem</div>}
            {f.contandoAte && <div className="mt-1"><span className="pilula pilula-neutra">contando até {diaMes(f.contandoAte)}</span></div>}
          </div>
        ))}
        <div className="rounded-cartao bg-destaque p-3">
          <div className="rotulo">Retorno com a recompra</div>
          <div className="font-numero text-xl font-semibold">{comRecompra != null ? textoRetorno(comRecompra) : "—"}</div>
          <div className="text-xs text-texto-suave">primeira compra + o que pediram de novo em {ultima.dias} dias</div>
        </div>
      </div>
      <p className="mt-2 text-xs text-texto-suave">Pedido sem cupom é o melhor sinal: a pessoa voltou pelo restaurante, não pelo desconto.</p>
    </div>
  );
}
