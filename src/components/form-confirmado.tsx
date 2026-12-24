"use client";

import { avisar, confirmar, enviarSeConfirmar } from "@/components/dialogo";

// Formulário que pergunta antes de enviar. Serve pras telas montadas no servidor,
// que não conseguem chamar `confirmar` sozinhas:
//
//   <FormConfirmado action={excluirCupom} pergunta="Excluir o cupom X?" okTexto="Excluir">
//     <input type="hidden" name="id" value={c.id} />
//     <Enviar>excluir</Enviar>
//   </FormConfirmado>
//
// Se a ação devolver { ok: false, mensagem }, o motivo aparece na tela.
export function FormConfirmado({
  action,
  pergunta,
  detalhe,
  okTexto,
  perigo = true,
  className,
  children,
}: {
  action: (fd: FormData) => Promise<void | { ok: boolean; mensagem?: string }>;
  pergunta: string;
  detalhe?: string;
  okTexto?: string;
  perigo?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <form
      action={async (fd) => {
        const r = await action(fd);
        if (r && !r.ok) void avisar(r.mensagem ?? "Não deu certo. Tente de novo.");
      }}
      className={className}
      onSubmit={enviarSeConfirmar(() => confirmar(pergunta, { detalhe, perigo, okTexto }))}
    >
      {children}
    </form>
  );
}
