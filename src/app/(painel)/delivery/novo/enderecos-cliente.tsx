"use client";

// Novo pedido / Editar pedido: os endereços de entrega do cliente escolhido
// (migration 0356). Só aparece com mais de um; um toque preenche e calcula a taxa.
import { chaveEndereco, textoEndereco, type EnderecoCliente } from "@/lib/cliente-enderecos";

export function EnderecosDoCliente({ lista, nome, atual, aoEscolher }: {
  lista: EnderecoCliente[];
  nome: string;
  /** O que está nos campos agora (marca o escolhido). */
  atual: { logradouro: string; numero: string };
  aoEscolher: (e: EnderecoCliente) => void;
}) {
  if (lista.length < 2) return null;
  return (
    <div>
      <p className="rotulo">Endereços de {nome.trim().split(" ")[0] || "quem está pedindo"}</p>
      <div className="mt-1 flex flex-wrap gap-2">
        {lista.map((e) => {
          const ativo = chaveEndereco(e.logradouro, e.numero) === chaveEndereco(atual.logradouro, atual.numero);
          return (
            <button key={e.id} type="button" aria-pressed={ativo} onClick={() => aoEscolher(e)} className={`btn-mini h-auto min-h-11 whitespace-normal py-2 text-left ${ativo ? "bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : ""}`}>
              {textoEndereco(e)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
