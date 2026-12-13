"use client";

// App de pedidos: os endereços em que este cliente já recebeu (migration 0356).
// Só aparece com mais de um — com um só, o app já preenche sozinho.
export type EnderecoApp = { apelido: string | null; logradouro: string; numero: string; complemento: string; bairro: string; cidade: string; referencia: string; cep: string };

const igual = (a: string, b: string) => a.trim().replace(/\s+/g, " ").toLowerCase() === b.trim().replace(/\s+/g, " ").toLowerCase();

export function MeusEnderecos({ lista, atual, aoEscolher }: {
  lista: EnderecoApp[];
  /** O que está nos campos agora (marca o escolhido). */
  atual: { logradouro: string; numero: string };
  aoEscolher: (e: EnderecoApp) => void;
}) {
  if (lista.length < 2) return null;
  return (
    <div>
      <p className="text-xs font-semibold text-texto-suave">Seus endereços (toque pra usar)</p>
      <div className="mt-1 flex flex-col gap-2">
        {lista.map((e, i) => {
          const ativo = igual(e.logradouro, atual.logradouro) && igual(e.numero, atual.numero);
          const texto = [[e.logradouro, e.numero].filter((v) => v.trim()).join(", "), e.bairro, e.cidade].filter((v) => v.trim()).join(" · ");
          return (
            <button
              key={i} type="button" aria-pressed={ativo} onClick={() => aoEscolher(e)}
              className={`min-h-11 rounded-controle px-3 py-2 text-left text-sm ${ativo ? "bg-destaque font-semibold text-texto-marca-pilula shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "border border-borda-forte bg-painel-cartao text-texto"}`}
            >{e.apelido ? `${e.apelido}: ` : ""}{texto}</button>
          );
        })}
      </div>
    </div>
  );
}
