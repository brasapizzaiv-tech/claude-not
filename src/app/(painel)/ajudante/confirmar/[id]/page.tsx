import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { usuarioDaSessao } from "@/lib/sessao";
import { ACAO_VALIDADE_MIN } from "@/lib/ajudante/acoes";
import { ConfirmarAcao } from "./confirmar";

// O link que o Claude manda quando prepara uma ação pelo conector (migration
// 0367). Mostra o pedido para o dono conferir e os botões Confirmar e
// Cancelar, que vão para a MESMA rota do cartão do Ajudante
// (/api/ajudante/acao): mesmo prazo, mesmas travas, mesma pessoa.

type Pedido = {
  id: string;
  resumo: string;
  detalhes: string[] | null;
  status: string;
  criado_em: string;
  resultado: string | null;
  user_id: string;
  origem: string | null;
};

const SITUACAO: Record<string, string> = {
  feita: "Feita",
  cancelada: "Cancelada (nada foi feito)",
  erro: "Não deu certo",
  vencida: "Venceu (nada foi feito)",
  executando: "Sendo feita agora",
};

export default async function ConfirmarAcaoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { user } = await usuarioDaSessao();
  const valido = /^[0-9a-f-]{36}$/i.test(id);
  const supabase = await createClient();
  const { data } = valido
    ? await supabase.from("ajudante_acoes").select("id, resumo, detalhes, status, criado_em, resultado, user_id, origem").eq("id", id).maybeSingle()
    : { data: null };
  const p = data as Pedido | null;

  if (!p || !user || p.user_id !== user.id) {
    return (
      <div className="pagina">
        <h1 className="titulo-pagina mb-4">Pedido não encontrado</h1>
        <div className="cartao max-w-xl space-y-3 p-5 text-sm text-texto-suave">
          <p>Este pedido não existe ou foi feito por outro login. Entre com o login de quem pediu ao Claude e abra o link de novo.</p>
          <Link href="/dashboard" className="btn-mini">
            ← Voltar
          </Link>
        </div>
      </div>
    );
  }

  const venceEm = new Date(Date.parse(p.criado_em) + ACAO_VALIDADE_MIN * 60_000).toISOString();

  return (
    <div className="pagina">
      <h1 className="titulo-pagina mb-1">Confirmar pedido {p.origem === "conector" ? "do Claude" : "do Ajudante"}</h1>
      <p className="mb-5 text-sm text-texto-suave">Confira antes. Só acontece se você clicar em Confirmar.</p>
      <div className="cartao max-w-xl space-y-4 p-5">
        <p className="font-semibold text-texto">{p.resumo}</p>
        {(p.detalhes ?? []).length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-sm text-texto-suave">
            {(p.detalhes ?? []).map((d, i) => (
              <li key={i}>{d}</li>
            ))}
          </ul>
        )}
        {p.status === "pendente" ? (
          <ConfirmarAcao id={p.id} venceEm={venceEm} />
        ) : (
          <p className={`pilula ${p.status === "feita" ? "pilula-ok" : p.status === "erro" ? "pilula-urgente" : "pilula-neutra"}`}>
            {SITUACAO[p.status] ?? p.status}
            {p.resultado ? `: ${p.resultado}` : ""}
          </p>
        )}
      </div>
    </div>
  );
}
