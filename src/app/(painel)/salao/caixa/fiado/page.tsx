import { createClient } from "@/lib/supabase/server";
import { buscarTodasOuErro } from "@/lib/supabase/todas";
import { listarFormas } from "@/lib/formas-pagamento-server";
import { diaCurto, diaSP, telefoneBR } from "@/lib/caixa-historico";
import { FiadoClient, type ClienteFiado } from "./fiado-client";

export const metadata = { title: "Fiado de clientes · Caixa" };

type Pessoa = { nome: string; telefone: string | null };
type Linha = { id: string; cliente_id: string; tipo: "debito" | "pagamento"; valor: number; descricao: string | null; forma_pagamento: string | null; criado_em: string; clientes: Pessoa | Pessoa[] | null };

// Contas recebidas como "Saldo cliente" no caixa. O saldo soma TUDO, então busca em
// páginas (o banco corta em 1000 linhas).
export default async function FiadoPage() {
  const db = await createClient();
  const [linhas, formas] = await Promise.all([
    buscarTodasOuErro<Linha>((a, b) => db.from("cliente_fiado").select("id, cliente_id, tipo, valor, descricao, forma_pagamento, criado_em, clientes(nome, telefone)").order("criado_em", { ascending: false }).order("id").range(a, b)),
    listarFormas("fiado"),
  ]);
  const porCliente = new Map<string, ClienteFiado>();
  for (const l of linhas) {
    const p = Array.isArray(l.clientes) ? l.clientes[0] : l.clientes;
    const c = porCliente.get(l.cliente_id) ?? { id: l.cliente_id, nome: p?.nome ?? "Cliente", telefone: telefoneBR(p?.telefone), saldo: 0, ultima: null, historico: [] };
    const valor = Number(l.valor), dia = diaSP(l.criado_em), debito = l.tipo === "debito";
    c.saldo = Math.round((c.saldo + (debito ? valor : -valor)) * 100) / 100;
    // Vem da mais nova para a mais velha: a primeira compra que aparece é a última feita.
    if (debito) c.ultima ??= diaCurto(dia);
    c.historico.push({ id: l.id, debito, valor, texto: `${diaCurto(dia)}, ${l.descricao ?? (debito ? "Venda fiada" : "Pagamento")}${l.forma_pagamento ? ` (${l.forma_pagamento})` : ""}` });
    porCliente.set(l.cliente_id, c);
  }
  const clientes = [...porCliente.values()].sort((a, b) => b.saldo - a.saldo || a.nome.localeCompare(b.nome, "pt-BR"));
  return <FiadoClient clientes={clientes} formas={formas.map((f) => f.nome)} />;
}
