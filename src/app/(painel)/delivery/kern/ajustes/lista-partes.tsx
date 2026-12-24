"use client";

import { useActionState, useState } from "react";
import { confirmar } from "@/components/dialogo";
import { BotaoAcao, Enviar } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { Chave } from "@/components/kern/comum";
import type { SituacaoModelo } from "@/lib/kern-lista-envio";
import { adicionarNumero, excluirNumero, ligarLista, mandarHoje, pedirAprovacao, testarNumero, type Resposta } from "./actions";

export type NumeroNaTela = { id: string; nome: string; telefone: string; filial: string; hoje: { texto: string; tom: "ok" | "urgente" | "neutra" } | null };
const MODELO: Record<SituacaoModelo["situacao"], [string, string]> = {
  aprovado: ["pilula-ok", "Aprovado pela Meta"],
  analise: ["pilula-info", "Em análise na Meta"],
  recusado: ["pilula-urgente", "Recusado pela Meta"],
  falta: ["pilula-neutra", "Ainda não enviado"],
  "sem-resposta": ["pilula-neutra", "A Meta não respondeu"],
};

export function ListaPartes({ modelo, ligada, numeros, filiais, hora, dono }: { modelo: SituacaoModelo; ligada: boolean; numeros: NumeroNaTela[]; filiais: string[]; hora: string; dono: boolean }) {
  const [r, setR] = useState<Resposta | null>(null);
  const [novo, acao] = useActionState(async (a: Resposta | null, fd: FormData) => { setR(null); return adicionarNumero(a, fd); }, null);
  const recado = r ?? novo;
  const [cor, texto] = MODELO[modelo.situacao];
  const pronto = modelo.situacao === "aprovado";

  return (
    <div className="mt-3 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-controle bg-superficie-suave p-3.5 text-sm">
        <div className="min-w-0 flex-1 basis-56">
          <b className="font-semibold">Modelo da mensagem</b> <span className={`pilula ${cor}`}>{texto}</span>
          <p className="mt-1 text-texto-suave">{pronto ? "Pode mandar para números que não escreveram para o Brasa." : "O WhatsApp só deixa mandar sozinho uma mensagem que a Meta aprovou antes."}{modelo.situacao === "recusado" && modelo.motivo ? ` Motivo: ${modelo.motivo}.` : ""}</p>
        </div>
        {dono && modelo.situacao === "falta" && (
          <BotaoAcao className="btn-mini" aoClicar={async () => {
            if (await confirmar("Enviar o modelo para a Meta aprovar?", { detalhe: "Vai o texto da mensagem e um PDF de exemplo com nomes inventados. Ninguém recebe nada.", okTexto: "Enviar" })) setR(await pedirAprovacao());
          }}>Enviar para aprovação</BotaoAcao>
        )}
      </div>

      {numeros.length === 0 ? <p className="text-sm text-texto-suave">Nenhum número ainda.{dono ? " Adicione abaixo quem vai receber." : ""}</p> : (
        <ul>
          {numeros.map((n) => (
            <li key={n.id} className="flex flex-wrap items-center justify-between gap-3 border-b border-borda py-3 last:border-0">
              <div className="min-w-0 flex-1 basis-52 text-sm">
                <b className="font-semibold">{n.nome}</b>
                <div className="text-texto-suave"><span className="font-numero">{n.telefone}</span>, {n.filial || "todas as filiais"}</div>
                {n.hoje && <span className={`pilula pilula-${n.hoje.tom} mt-1`}>{n.hoje.texto}</span>}
              </div>
              {dono && (
                <div className="flex gap-1.5">
                  <BotaoAcao className="btn-mini" disabled={!pronto} aoClicar={async () => setR(await testarNumero(n.id))}>Enviar teste</BotaoAcao>
                  <BotaoAcao className="btn-icone btn-perigo" title="Excluir" aria-label={`Excluir o número de ${n.nome}`} aoClicar={async () => {
                    if (await confirmar(`Excluir o número de ${n.nome}?`, { detalhe: "Ele para de receber a lista.", perigo: true, okTexto: "Excluir" })) setR(await excluirNumero(n.id));
                  }}><Icone nome="lixeira" tamanho={18} /></BotaoAcao>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {dono && (
        <form action={acao} className="grid items-end gap-3 sm:grid-cols-2">
          <div><label htmlFor="lw-nome" className="mb-1 block text-sm font-semibold">De quem é o número</label><input id="lw-nome" name="nome" required maxLength={60} className="campo w-full" /></div>
          <div><label htmlFor="lw-tel" className="mb-1 block text-sm font-semibold">WhatsApp com DDD</label><input id="lw-tel" name="telefone" type="tel" inputMode="tel" required autoComplete="off" className="campo w-full" /></div>
          <div><label htmlFor="lw-filial" className="mb-1 block text-sm font-semibold">Qual lista recebe</label><select id="lw-filial" name="filial" className="campo w-full"><option value="">Todas as filiais</option>{filiais.map((f) => <option key={f} value={f}>Só {f}</option>)}</select></div>
          <Enviar className="btn-mini justify-self-start">Adicionar número</Enviar>
        </form>
      )}

      {dono && <Chave titulo={`Mandar sozinho às ${hora}`} detalhe="Só nos dias com pedido de marmita." ligada={ligada} trocar={async (v) => setR(await ligarLista(v))} />}
      {dono && numeros.length > 0 && (
        <BotaoAcao className="btn-mini self-start" disabled={!pronto} aoClicar={async () => {
          if (await confirmar("Mandar a lista de hoje agora?", { detalhe: `Vai para ${numeros.map((n) => n.nome).join(", ")}, mesmo que já tenha ido.`, okTexto: "Mandar" })) setR(await mandarHoje());
        }}>Mandar a lista de hoje agora</BotaoAcao>
      )}
      {!dono && <p className="text-sm text-texto-suave">{ligada ? `Ligado: vai sozinha às ${hora}.` : "Desligado."} Só o dono muda os números.</p>}
      {recado?.mensagem && <p role="status" className={`text-sm font-semibold ${recado.ok ? "text-ok-texto" : "text-urgente-texto"}`}>{recado.mensagem}</p>}
    </div>
  );
}
