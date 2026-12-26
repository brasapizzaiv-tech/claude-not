"use client";

import { avisar } from "@/components/dialogo";
import { criarComandaMesa } from "./actions";

/** Abre uma comanda na mesa e vai para ela. Se não der, diz o porquê (antes o toque não fazia nada). */
export function FormAbrir({ mesa, className, children }: { mesa: string; className?: string; children: React.ReactNode }) {
  return (
    <form
      className={className}
      action={async (fd) => {
        const r = await criarComandaMesa(fd);
        if (r && !r.ok) void avisar(r.mensagem);
      }}
    >
      <input type="hidden" name="mesa" value={mesa} />
      {children}
    </form>
  );
}
