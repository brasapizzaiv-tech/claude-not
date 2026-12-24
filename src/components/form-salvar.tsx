"use client";

import { useRef } from "react";
import { avisar } from "@/components/dialogo";

export type Resultado = { ok: true; aviso?: string } | { ok: false; mensagem: string };

// Formulário que só diz "salvo" quando salvou. A ação devolve { ok, mensagem }:
// deu errado, mostra o motivo e deixa tudo como a pessoa digitou (o React limparia
// os campos); deu certo, chama `aoSalvar` (fechar a janela, mostrar o recado).
//
//   <FormSalvar acao={salvarProduto} aoSalvar={() => setAberto(false)}>…</FormSalvar>
export function FormSalvar({ acao, aoSalvar, children, ...form }: {
  acao: (fd: FormData) => Promise<Resultado>;
  aoSalvar?: () => void;
  children: React.ReactNode;
} & Omit<React.ComponentProps<"form">, "action" | "onReset">) {
  const falhou = useRef(false);
  return (
    <form
      {...form}
      onReset={(e) => { if (falhou.current) e.preventDefault(); }}
      action={async (fd) => {
        falhou.current = false;
        let r: Resultado;
        try {
          r = await acao(fd);
        } catch (e) {
          // Sem permissão ou sessão vencida: o Next troca de tela por conta própria.
          if (String((e as { digest?: unknown } | null)?.digest ?? "").startsWith("NEXT_")) throw e;
          r = { ok: false, mensagem: "Não deu para salvar. Confira a internet e tente de novo." };
        }
        if (!r.ok) {
          falhou.current = true;
          void avisar(r.mensagem);
          return;
        }
        if (r.aviso) void avisar(r.aviso);
        aoSalvar?.();
      }}
    >
      {children}
    </form>
  );
}
