"use client";

import { useActionState } from "react";
import { Enviar } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { permitir, recusar, trocarLogin, type EstadoConectar } from "./actions";

type Pedido = { client_id: string; redirect_uri: string; code_challenge: string; state: string };

function Campos({ pedido }: { pedido: Pedido }) {
  return (
    <>
      <input type="hidden" name="client_id" value={pedido.client_id} />
      <input type="hidden" name="redirect_uri" value={pedido.redirect_uri} />
      <input type="hidden" name="code_challenge" value={pedido.code_challenge} />
      <input type="hidden" name="state" value={pedido.state} />
    </>
  );
}

/** Sai deste navegador e volta para o "Permitir" depois da senha. */
export function TrocarLogin({ voltar }: { voltar: string }) {
  return (
    <form action={trocarLogin}>
      <input type="hidden" name="voltar" value={voltar} />
      <Enviar className="btn-secundario w-full">
        <Icone nome="sair" tamanho={16} /> Entrar com outro login
      </Enviar>
    </form>
  );
}

export function ConectarClient(props: { cliente: string; pessoa: string; empresa: string; pedido: Pedido; voltar: string }) {
  const [estado, acao] = useActionState<EstadoConectar, FormData>(permitir, {});

  return (
    <main className="flex flex-1 items-center justify-center bg-painel-fundo px-6 py-10">
      <div className="cartao w-full max-w-md space-y-5 p-6">
        <div className="flex items-center gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-controle bg-destaque text-texto-marca-pilula">
            <Icone nome="brilho" tamanho={20} />
          </span>
          <div className="min-w-0">
            <p className="rotulo">{props.empresa}</p>
            <h1 className="titulo-pagina">Conectar ao Claude</h1>
          </div>
        </div>

        <p className="text-sm text-texto">
          O <strong>{props.cliente}</strong> está pedindo para usar o sistema com o login de <strong>{props.pessoa}</strong>.
        </p>

        <ul className="space-y-3 text-sm text-texto-suave">
          <li className="flex gap-2">
            <Icone nome="ver" tamanho={16} className="mt-0.5 shrink-0" />
            <span>
              Ele <strong className="text-texto">consulta</strong> vendas, caixa, delivery, estoque, compras, equipe e o financeiro (contas a pagar e o
              resultado do mês).
            </span>
          </li>
          <li className="flex gap-2">
            <Icone nome="cadeado" tamanho={16} className="mt-0.5 shrink-0" />
            <span>
              Ele também <strong className="text-texto">prepara</strong> tarefas (lembrete, presença, cotação, cadastro…), mas nada acontece sozinho:
              cada uma só é feita quando você abre o link no sistema e clica em <strong className="text-texto">Confirmar</strong>.
            </span>
          </li>
          <li className="flex gap-2">
            <Icone nome="proibido" tamanho={16} className="mt-0.5 shrink-0" />
            <span>Não vê senhas nem telefone, CPF, endereço ou e-mail dos clientes.</span>
          </li>
          <li className="flex gap-2">
            <Icone nome="ajustes" tamanho={16} className="mt-0.5 shrink-0" />
            <span>Você desliga quando quiser em Configurações → Conector do Claude.</span>
          </li>
        </ul>

        {estado.erro && (
          <p role="alert" className="pilula pilula-urgente">
            {estado.erro}
          </p>
        )}

        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <form action={acao} className="flex-1">
            <Campos pedido={props.pedido} />
            <Enviar className="btn-principal w-full">Permitir</Enviar>
          </form>
          <form action={recusar} className="flex-1">
            <Campos pedido={props.pedido} />
            <Enviar className="btn-secundario w-full">Não permitir</Enviar>
          </form>
        </div>

        <div className="space-y-2 border-t border-borda pt-4">
          <p className="text-sm text-texto-suave">Não é este o login certo?</p>
          <TrocarLogin voltar={props.voltar} />
        </div>
      </div>
    </main>
  );
}
