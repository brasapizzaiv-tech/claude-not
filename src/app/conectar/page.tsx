import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { usuarioDaSessao } from "@/lib/sessao";
import { enderecoDeVolta, lerPedido, nomeDoCliente } from "@/lib/conector/oauth";
import { pessoaAgora, podeLigar, voltasDoCliente } from "@/lib/conector/servidor";
import { ConectarClient, TrocarLogin } from "./client";

export const metadata: Metadata = { title: "Conectar ao Claude", robots: { index: false } };

// Tela do "Permitir" do conector do Claude (migration 0367). O Claude manda o
// dono para cá; se ainda não entrou, o sistema leva ao login e volta (o
// "next" do login). Ele confere o que vai ser liberado e clica em Permitir.
// Só o dono liga (decisão do Rafael, 18/12/2026).

type Busca = Record<string, string | string[] | undefined>;

function primeiro(b: Busca): Record<string, string | undefined> {
  return Object.fromEntries(Object.entries(b).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]));
}

function Mensagem({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <main className="flex flex-1 items-center justify-center bg-painel-fundo px-6 py-10">
      <div className="cartao w-full max-w-md p-6">
        <h1 className="titulo-pagina">{titulo}</h1>
        <div className="mt-3 space-y-3 text-sm text-texto-suave">{children}</div>
      </div>
    </main>
  );
}

export default async function ConectarPage({ searchParams }: { searchParams: Promise<Busca> }) {
  const p = primeiro(await searchParams);
  const lido = lerPedido(p, await voltasDoCliente(p.client_id ?? ""));
  if (lido.tipo === "parar") return <Mensagem titulo="Conexão recusada">{lido.motivo}</Mensagem>;
  if (lido.tipo === "voltar") {
    redirect(enderecoDeVolta(lido.redirectUri, { error: lido.erro, error_description: lido.descricao, state: lido.estado }));
  }
  const pedido = lido.pedido;
  const aqui = `/conectar?${new URLSearchParams(Object.entries(p).filter((e): e is [string, string] => typeof e[1] === "string")).toString()}`;

  const { user } = await usuarioDaSessao();
  if (!user) redirect(`/login?next=${encodeURIComponent(aqui)}`);

  const pessoa = await pessoaAgora(user.id);
  if (!pessoa || !podeLigar(pessoa)) {
    return (
      <Mensagem titulo="Este login não pode ligar o Claude">
        {user.email && (
          <p>
            Você está com o login <strong className="break-words text-texto">{user.email}</strong>.
          </p>
        )}
        <p>Só o dono do restaurante liga o sistema ao Claude. Entre com o login do dono para continuar.</p>
        <TrocarLogin voltar={aqui} />
      </Mensagem>
    );
  }

  return (
    <ConectarClient
      cliente={nomeDoCliente(pedido.redirectUri)}
      pessoa={pessoa.nome ?? user.email ?? "você"}
      empresa={pessoa.empresa.nome}
      pedido={{ client_id: pedido.clienteId, redirect_uri: pedido.redirectUri, code_challenge: pedido.desafio, state: pedido.estado ?? "" }}
      voltar={aqui}
    />
  );
}
