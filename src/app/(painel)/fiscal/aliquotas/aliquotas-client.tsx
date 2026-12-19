"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { BotaoAcao } from "@/components/enviar";
import { avisar, confirmar } from "@/components/dialogo";
import { ANEXOS, PRIMEIRO_MES, anexoTemIss, lerPorcentagem, mesPorExtenso, pct } from "@/lib/fiscal/reforma";
import { excluirAliquotaSimples, salvarAliquotaSimples } from "../actions";

export type Aliquota = {
  id: string; mes: string; anexo: string; p_cbs: number; p_ibs: number | null;
  p_cbs_sem_redist_iss: number | null; p_ibs_sem_redist_iss: number | null;
  fator_r: boolean | null; impedimento_sublimite: boolean; origem: string; obs: string | null; informado_em: string;
};

const numero = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v).replace(".", ","));

export function AliquotasClient({ linhas, falhou }: { linhas: Aliquota[]; falhou: boolean }) {
  const router = useRouter();
  const [editando, setEditando] = useState<Aliquota | null>(null);
  const [anexo, setAnexo] = useState("I");
  const [versao, setVersao] = useState(0); // recria o formulário: campos voltam ao valor certo
  const [msg, setMsg] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);

  function abrir(a: Aliquota | null) {
    setEditando(a);
    setAnexo(a?.anexo ?? "I");
    setMsg(null);
    setVersao((v) => v + 1);
  }

  // No clique, e não em <form action>: ali o React limparia o que a pessoa
  // digitou mesmo quando o servidor recusa.
  async function salvar() {
    if (!form.current?.reportValidity()) return;
    const fd = new FormData(form.current);
    setMsg(null);
    const alta = [fd.get("p_cbs"), fd.get("p_ibs")].some((v) => Number(lerPorcentagem(v) ?? 0) > 10);
    if (alta && !(await confirmar("Alíquota acima de 10%. Está certo?", { detalhe: "No Simples, CBS e IBS costumam ficar bem abaixo disso. Confira a vírgula: 1,16 é diferente de 116." }))) return;
    try {
      const r = await salvarAliquotaSimples(fd);
      if (!r.ok) { await avisar("Não salvei.", r.mensagem); return; }
      abrir(null);
      setMsg("Alíquotas salvas.");
      router.refresh();
    } catch {
      await avisar("Não salvei.", "Confira a internet e tente de novo.");
    }
  }

  async function excluir(a: Aliquota) {
    if (!(await confirmar(`Excluir as alíquotas de ${mesPorExtenso(a.mes)}, Anexo ${a.anexo}?`))) return;
    try {
      const r = await excluirAliquotaSimples(a.id);
      if (!r.ok) { await avisar("Não excluí.", r.mensagem); return; }
      if (editando?.id === a.id) abrir(null);
      router.refresh();
    } catch {
      await avisar("Não excluí.", "Confira a internet e tente de novo.");
    }
  }

  const campo = (nome: string, rotulo: string, valor: string, exemplo: string) => (
    <div>
      <label htmlFor={`al-${nome}`} className="mb-1 block text-xs text-texto-suave">{rotulo}</label>
      <input id={`al-${nome}`} name={nome} defaultValue={valor} placeholder={exemplo} inputMode="decimal" autoComplete="off" className="campo w-full font-numero" />
    </div>
  );

  return (
    <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(320px,420px)_minmax(0,1fr)]">
      <form key={versao} ref={form} onSubmit={(e) => e.preventDefault()} className="cartao space-y-3 p-5">
        <h2 className="text-lg font-semibold">{editando ? `Editar ${mesPorExtenso(editando.mes)}` : "Lançar um mês"}</h2>
        {editando && <input type="hidden" name="id" value={editando.id} />}
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="al-mes" className="mb-1 block text-xs text-texto-suave">Mês em que vale</label>
            <input id="al-mes" name="mes" type="month" min={PRIMEIRO_MES} required defaultValue={editando?.mes.slice(0, 7) ?? ""} className="campo w-full" />
          </div>
          <div>
            <label htmlFor="al-origem" className="mb-1 block text-xs text-texto-suave">De onde veio</label>
            <select id="al-origem" name="origem" defaultValue={editando?.origem ?? "pgdas"} className="campo w-full">
              <option value="pgdas">PGDAS-D</option>
              <option value="contador">Contador passou</option>
            </select>
          </div>
        </div>
        <div>
          <label htmlFor="al-anexo" className="mb-1 block text-xs text-texto-suave">Anexo do Simples</label>
          <select id="al-anexo" name="anexo" value={anexo} onChange={(e) => setAnexo(e.target.value)} className="campo w-full">
            {ANEXOS.map((a) => <option key={a.valor} value={a.valor}>{a.nome}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {campo("p_cbs", "CBS (%)", numero(editando?.p_cbs), "Ex.: 1,1612")}
          {campo("p_ibs", "IBS (%)", numero(editando?.p_ibs), "Ex.: 0,0129")}
        </div>
        {anexoTemIss(anexo) && (
          <div className="space-y-3 rounded-controle bg-superficie-suave p-3">
            <p className="text-mini text-texto-suave">Só para serviço: as mesmas duas sem redistribuir o ISS, e o fator r.</p>
            <div className="grid grid-cols-2 gap-3">
              {campo("p_cbs_sem_redist_iss", "CBS sem redistribuir (%)", numero(editando?.p_cbs_sem_redist_iss), "Ex.: 2,3591")}
              {campo("p_ibs_sem_redist_iss", "IBS sem redistribuir (%)", numero(editando?.p_ibs_sem_redist_iss), "Ex.: 0,0260")}
            </div>
            <div>
              <label htmlFor="al-fator" className="mb-1 block text-xs text-texto-suave">Fator r</label>
              <select id="al-fator" name="fator_r" defaultValue={editando?.fator_r == null ? "" : editando.fator_r ? "sim" : "nao"} className="campo w-full">
                <option value="">Não se aplica</option>
                <option value="sim">28% ou mais</option>
                <option value="nao">Menos de 28%</option>
              </select>
            </div>
          </div>
        )}
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" name="impedimento_sublimite" defaultChecked={editando?.impedimento_sublimite} className="h-5 w-5" />
          <span>A empresa passou do sublimite (o IBS fica vazio)</span>
        </label>
        <div>
          <label htmlFor="al-obs" className="mb-1 block text-xs text-texto-suave">Observação</label>
          <input id="al-obs" name="obs" defaultValue={editando?.obs ?? ""} maxLength={300} className="campo w-full" />
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <BotaoAcao aoClicar={salvar} className="btn-principal px-5 text-sm">Salvar alíquotas</BotaoAcao>
          {editando && <button type="button" onClick={() => abrir(null)} className="btn-mini">Cancelar</button>}
        </div>
        {msg && <p role="status" className="text-sm text-texto-suave">{msg}</p>}
      </form>

      <section className="cartao min-w-0 p-5">
        <h2 className="mb-3 text-lg font-semibold">Meses lançados</h2>
        {falhou ? (
          <p className="text-sm text-texto-suave">Não consegui buscar os meses. Confira a internet e recarregue a página.</p>
        ) : linhas.length === 0 ? (
          <p className="text-sm text-texto-suave">Nenhum mês lançado ainda. O primeiro que vale é janeiro de 2027: quando o contador passar as alíquotas, use &quot;Lançar um mês&quot;.</p>
        ) : (
          <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Meses lançados (role para os lados se precisar)">
            <table className="w-full min-w-[520px] text-sm">
              <thead className="rotulo text-left">
                <tr>
                  <th className="py-2 pr-3">Mês</th>
                  <th className="px-3 py-2 text-right">CBS</th>
                  <th className="px-3 py-2 text-right">IBS</th>
                  <th className="py-2 pl-3"><span className="sr-only">Ações</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-borda">
                {linhas.map((a) => (
                  <tr key={a.id} className={editando?.id === a.id ? "bg-destaque" : ""}>
                    <td className="py-2.5 pr-3">
                      <div className="font-semibold first-letter:uppercase">{mesPorExtenso(a.mes)}</div>
                      <div className="text-mini text-texto-fraco">
                        Anexo {a.anexo}, {a.origem === "contador" ? "o contador passou" : "do PGDAS-D"}{a.impedimento_sublimite ? ", acima do sublimite" : ""}{a.obs ? `. ${a.obs}` : ""}
                      </div>
                    </td>
                    <td className="px-3 py-2.5 text-right font-numero">{pct(a.p_cbs)}</td>
                    <td className="px-3 py-2.5 text-right font-numero">{pct(a.p_ibs)}</td>
                    <td className="py-2.5 pl-3">
                      <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => abrir(a)} className="btn-mini">Editar</button>
                        <BotaoAcao aoClicar={() => excluir(a)} className="btn-mini btn-perigo">Excluir</BotaoAcao>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
