"use client";

// Batidas do relógio com CPF que não está em nenhum cadastro. Sem esse vínculo
// a batida não vira presença (e a pessoa não aparece "na casa"). O CPF fica
// escondido: o nome que está no relógio e os horários ajudam a reconhecer quem
// é, e quando o nome bate com um cadastro sem CPF ele já vem escolhido.
import { useState } from "react";
import { avisar } from "@/components/dialogo";
import { BotaoAcao } from "@/components/enviar";
import { gravar } from "@/components/gravar";
import { QuadroJanela } from "@/components/janela";
import { vincularCpfPonto } from "./actions";

export type CpfSemDono = { cpf: string; nome: string | null; sugestao: string | null; batidas: number; ultimas: string[] };

const esconder = (cpf: string) => `•••.•••.${cpf.slice(6, 9)}-${cpf.slice(9, 11)}`;
const n = (q: number, um: string, varios: string) => `${q.toLocaleString("pt-BR")} ${q === 1 ? um : varios}`;

export function BatidasSemColaborador({ lista, colaboradores }: { lista: CpfSemDono[]; colaboradores: { id: string; nome: string; temCpf: boolean }[] }) {
  const [aberta, setAberta] = useState(false);
  const [escolha, setEscolha] = useState<Record<string, string>>(() =>
    Object.fromEntries(lista.filter((x) => x.sugestao).map((x) => [x.cpf, x.sugestao as string])),
  );
  if (lista.length === 0) return null;
  const semCpf = colaboradores.filter((c) => !c.temCpf);
  const comCpf = colaboradores.filter((c) => c.temCpf);
  const batidas = lista.reduce((t, x) => t + x.batidas, 0);

  async function ligar(x: CpfSemDono) {
    const r = await gravar(() => vincularCpfPonto(x.cpf, escolha[x.cpf] ?? ""));
    if (r) await avisar("Ligado.", `${n(r.batidas, "batida ligada", "batidas ligadas")} e ${n(r.presencas, "presença marcada", "presenças marcadas")}.`);
  }

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-cartao bg-aviso-fundo px-4 py-3 text-aviso-texto">
        <p className="min-w-0 flex-1 basis-64 text-[15px]">
          <strong className="font-semibold">{n(lista.length, "pessoa do relógio não está", "pessoas do relógio não estão")} no cadastro.</strong> São {n(batidas, "batida que não vira", "batidas que não viram")} presença.
        </p>
        <button type="button" onClick={() => setAberta(true)} className="btn-mini max-sm:w-full">Dizer quem é</button>
      </div>
      {aberta && (
        <QuadroJanela titulo="Quem é cada um" largura="g" onFechar={() => setAberta(false)} camada="z-[60]" rodape={<button type="button" onClick={() => setAberta(false)} className="btn-secundario">Fechar</button>}>
          <p className="text-[15px] text-texto-suave">O relógio mandou batidas de um CPF ou PIS que não está no cadastro. Diga de quem é, uma vez só: o número vai para o cadastro, e as batidas antigas e as próximas ficam ligadas.</p>
          <ul className="mt-3">
            {lista.map((x) => (
              <li key={x.cpf} className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-borda py-3">
                <div className="min-w-0 flex-1 basis-56">
                  <p className="text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{x.nome ?? `CPF ${esconder(x.cpf)}`}</p>
                  <p className="text-[13.5px] text-texto-suave">{x.nome ? `CPF ${esconder(x.cpf)}, ` : ""}{n(x.batidas, "batida", "batidas")}. Últimas: {x.ultimas.join(", ")}</p>
                </div>
                <div className="flex w-full gap-2 sm:w-auto">
                  <select value={escolha[x.cpf] ?? ""} onChange={(e) => setEscolha((s) => ({ ...s, [x.cpf]: e.target.value }))} aria-label={`De quem é o CPF ${esconder(x.cpf)}`} className="campo min-w-0 flex-1 sm:w-56">
                    <option value="">Escolha a pessoa</option>
                    <optgroup label="Sem CPF no cadastro">
                      {semCpf.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                    </optgroup>
                    {comCpf.length > 0 && (
                      <optgroup label="Já têm CPF">
                        {comCpf.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
                      </optgroup>
                    )}
                  </select>
                  <BotaoAcao aoClicar={() => ligar(x)} disabled={!escolha[x.cpf]} className="btn-grafite shrink-0">Ligar</BotaoAcao>
                </div>
              </li>
            ))}
          </ul>
        </QuadroJanela>
      )}
    </>
  );
}
