import { createClient } from "@/lib/supabase/server";
import { Enviar } from "@/components/enviar";
import { salvarConfigPdv } from "../../actions";
import { lerNotaDinheiro } from "@/lib/caixa-novo";

export const metadata = { title: "Buffet, serviço e cupom" };

// Configurações do salão que moravam no alto da tela do Cardápio (redesenho de
// 29/11/2026): buffet (quilo, livre, tara), serviço, mesas e o que sai no cupom.

const virgula = (v: string | undefined) => (Number(v || 0) ? String(v).replace(".", ",") : "");
const DIAS: [number, string][] = [
  [1, "Segunda"],
  [2, "Terça"],
  [3, "Quarta"],
  [4, "Quinta"],
  [5, "Sexta"],
  [6, "Sábado"],
];

export default async function ConfigCardapioPage({ searchParams }: { searchParams: Promise<{ salvo?: string; erro?: string }> }) {
  const sp = await searchParams;
  const supabase = await createClient();
  const { data } = await supabase.from("pdv_config").select("chave, valor");
  const config: Record<string, string> = {};
  for (const r of (data as { chave: string; valor: string }[] | null) ?? []) config[r.chave] = r.valor;

  return (
    <div className="pagina">
      <h1 className="titulo-pagina">Buffet, serviço e cupom</h1>
      <p className="mb-4 mt-1 text-texto-suave">Preço do buffet, taxa de serviço, mesas e o que sai impresso no cupom.</p>
      {sp.salvo === "1" && <p role="status" className="pilula pilula-ok mb-4">Configurações salvas</p>}
      {sp.erro === "1" && <p role="alert" className="pilula pilula-urgente mb-4">Não deu pra salvar. Confira a internet e tente de novo.</p>}
      {sp.erro === "valor" && <p role="alert" className="pilula pilula-urgente mb-4">Nada foi salvo: um dos valores não dá pra entender. Escreva como 94,90.</p>}

      <form action={salvarConfigPdv} className="grid gap-4 xl:grid-cols-2">
        <section className="cartao space-y-4 p-5">
          <h2 className="rotulo">Buffet</h2>
          <div className="flex flex-wrap items-end gap-4">
            <label className="block">
              <span className="mb-1 block text-sm text-texto-suave">Preço por kg</span>
              <input name="preco_kg" inputMode="decimal" defaultValue={virgula(config.preco_kg)} placeholder="0,00" className="campo w-32" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm text-texto-suave">Buffet livre (teto R$)</span>
              <input name="buffet_livre" inputMode="decimal" defaultValue={virgula(config.buffet_livre)} placeholder="0,00" className="campo w-32" />
            </label>
            <label className="block">
              <span className="mb-1 block text-sm text-texto-suave">Tara padrão (kg)</span>
              <input name="tara_padrao" inputMode="decimal" defaultValue={virgula(config.tara_padrao)} placeholder="0,000" className="campo w-28" />
            </label>
          </div>
          <p className="text-xs text-texto-suave">Buffet livre: acima desse valor no quilo, cobra o fixo (0 = desligado).</p>
          <div>
            <p className="mb-2 text-sm text-texto-suave">Preço por dia da semana (vazio = usa o preço de cima)</p>
            <table className="text-sm">
              <thead className="rotulo text-left">
                <tr>
                  <th className="py-1 pr-3">Dia</th>
                  <th className="py-1 pr-3">Livre (teto R$)</th>
                  <th className="py-1">Por kg (R$)</th>
                </tr>
              </thead>
              <tbody>
                {DIAS.map(([d, nome]) => (
                  <tr key={d}>
                    <td className="py-1 pr-3 text-texto-suave">{nome}</td>
                    <td className="py-1 pr-3">
                      <input name={`buffet_livre_${d}`} aria-label={`Livre na ${nome}`} inputMode="decimal" defaultValue={virgula(config[`buffet_livre_${d}`])} placeholder="—" className="campo w-28" />
                    </td>
                    <td className="py-1">
                      <input name={`preco_kg_${d}`} aria-label={`Quilo na ${nome}`} inputMode="decimal" defaultValue={virgula(config[`preco_kg_${d}`])} placeholder="—" className="campo w-28" />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <div className="space-y-4">
          <section className="cartao space-y-4 p-5">
            <h2 className="rotulo">Salão e serviço</h2>
            <div className="flex flex-wrap items-end gap-4">
              <label className="block">
                <span className="mb-1 block text-sm text-texto-suave">Quantidade de mesas</span>
                <input name="qtd_mesas" inputMode="numeric" defaultValue={config.qtd_mesas ?? "40"} className="campo w-28" />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm text-texto-suave">Números que o salão pula</span>
                <input name="mesas_puladas" inputMode="numeric" defaultValue={config.mesas_puladas ?? ""} placeholder="Ex.: 13" className="campo w-28" />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm text-texto-suave">Serviço (%)</span>
                <input name="servico_percent" inputMode="decimal" defaultValue={config.servico_percent ?? "10"} className="campo w-24" />
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" name="servico_so_noite" defaultChecked={config.servico_so_noite === "1"} className="size-5" />
                Serviço só à noite, a partir de
              </label>
              <input type="time" name="servico_inicio" aria-label="Início do serviço" defaultValue={config.servico_inicio || "18:00"} className="campo" />
            </div>
            <label className="block">
              <span className="mb-1 block text-sm text-texto-suave">Nota fiscal no dinheiro: o que já vem marcado no caixa</span>
              <select name="caixa_nota_dinheiro" defaultValue={lerNotaDinheiro(config) ?? ""} className="campo w-full">
                <option value="">Nada marcado: quem recebe escolhe sempre</option>
                <option value="sem">Sem nota</option>
                <option value="semcpf">Nota sem CPF</option>
                <option value="cpf">Nota com CPF</option>
              </select>
            </label>
          </section>

          <section className="cartao space-y-3 p-5">
            <h2 className="rotulo">Cupom</h2>
            <label className="block">
              <span className="mb-1 block text-sm text-texto-suave">Nome do restaurante</span>
              <input name="nome_restaurante" defaultValue={config.nome_restaurante ?? ""} placeholder="Brasa Restaurante" className="campo w-full" />
            </label>
            <div className="grid gap-3 sm:grid-cols-[1fr_200px]">
              <label className="block">
                <span className="mb-1 block text-sm text-texto-suave">Endereço</span>
                <input name="cupom_endereco" defaultValue={config.cupom_endereco ?? ""} className="campo w-full" />
              </label>
              <label className="block">
                <span className="mb-1 block text-sm text-texto-suave">Telefone / WhatsApp</span>
                <input name="cupom_telefone" type="tel" inputMode="tel" defaultValue={config.cupom_telefone ?? ""} className="campo w-full" />
              </label>
            </div>
            <label className="block">
              <span className="mb-1 block text-sm text-texto-suave">Mensagem no fim do cupom</span>
              <input name="cupom_msg" defaultValue={config.cupom_msg ?? ""} placeholder="Obrigado pela preferência!" className="campo w-full" />
            </label>
          </section>

          <Enviar className="btn-principal px-6">Salvar configurações</Enviar>
        </div>
      </form>
    </div>
  );
}
