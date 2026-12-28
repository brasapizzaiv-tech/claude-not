"use server";

import { createClient } from "@/lib/supabase/server";
import { modulosDaSessao } from "@/lib/empresa";
import { podeAcessar } from "@/lib/permissoes";
import { perfilDaSessao } from "@/lib/sessao";

// Busca do topo da tela inicial: "Buscar mesa, comanda, cliente…".
//   12      → a mesa 12 (a comanda aberta dela, se tiver)
//   #318    → a comanda 318 aberta (ou a mesa, se não achar comanda)
//   texto   → a lista de clientes já filtrada
// Cada um só acha o que pode abrir: mesa e comanda pra quem tem Salão, cliente
// pra quem tem o cadastro de clientes.
export async function buscarRapido(termo: string): Promise<{ href: string } | { href: null; mensagem: string }> {
  const q = (termo || "").trim();
  if (!q) return { href: "/dashboard" };
  const perfil = await perfilDaSessao();
  const modulos = await modulosDaSessao();
  const abre = (path: string) => podeAcessar(path, perfil?.papel === "dono", (perfil?.permissoes as string[] | null) ?? [], modulos);
  const so = q.replace(/^#/, "");
  if (/^\d{1,5}$/.test(so) && abre("/salao")) {
    const n = Number(so);
    const supabase = await createClient();
    const { data: abertas, error } = await supabase.from("pdv_comandas").select("id, numero, mesa").eq("status", "aberta");
    if (error) return { href: null, mensagem: "Não consegui buscar. Confira a internet e tente de novo." };
    const lista = (abertas as { id: string; numero: number; mesa: string | null }[]) ?? [];
    const daMesa = lista.find((c) => Number(String(c.mesa ?? "").replace(/\D/g, "")) === n);
    const daComanda = lista.find((c) => c.numero === n);
    // "#" na frente = a pessoa quis dizer comanda; sem "#", mesa primeiro.
    const achada = q.startsWith("#") ? daComanda ?? daMesa : daMesa ?? daComanda;
    if (achada) return { href: `/salao/comandas/${achada.id}` };
    return { href: `/salao/mesa/${n}` };
  }
  if (!abre("/clientes")) return { href: null, mensagem: "Digite o número da mesa ou da comanda." };
  return { href: `/clientes?q=${encodeURIComponent(q.slice(0, 80))}` };
}
