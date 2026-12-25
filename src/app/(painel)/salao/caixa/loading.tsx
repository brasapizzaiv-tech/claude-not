// Aparece na hora em que a pessoa abre a Frente de Caixa, enquanto as consultas
// do banco rodam: sem isto a tela mais usada sob pressão parece travada.
//
// O desenho segue a tela de verdade (título, botões e as três colunas) pra nada
// pular de lugar quando o conteúdo chega.
import { Bloco } from "@/components/esqueleto";

export default function Loading() {
  return (
    <div className="pagina">
      <span role="status" aria-live="polite" className="sr-only">
        Carregando a Frente de Caixa…
      </span>

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <Bloco className="h-8 w-40" />
        <div className="flex flex-wrap gap-2">
          <Bloco className="h-11 w-28 rounded-controle" />
          <Bloco className="h-11 w-40 rounded-controle" />
          <Bloco className="h-11 w-32 rounded-controle" />
        </div>
      </div>

      <div className="grid gap-4 lg:h-[70vh] lg:grid-cols-[292px_minmax(0,1fr)_360px]">
        {/* Comandas abertas */}
        <div className="cartao space-y-3 overflow-hidden p-4">
          <Bloco className="h-12 w-full rounded-controle" />
          {[...Array(6)].map((_, i) => (
            <Bloco key={i} className="h-12 w-full rounded-controle" />
          ))}
        </div>
        {/* Consumo */}
        <div className="cartao hidden space-y-4 overflow-hidden p-5 lg:block">
          <Bloco className="h-7 w-48" />
          {[...Array(6)].map((_, i) => (
            <Bloco key={i} className="h-5 w-full" />
          ))}
        </div>
        {/* Pagamento */}
        <div className="cartao hidden p-5 lg:block">
          <Bloco className="h-10 w-44" />
          <div className="mt-5 grid grid-cols-2 gap-2">
            {[...Array(6)].map((_, i) => (
              <Bloco key={i} className="h-12 rounded-controle" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
