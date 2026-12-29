"use client";

import { avisar } from "@/components/dialogo";
import { BotaoArquivo } from "@/components/financeiro-pecas";
import { gravar } from "@/components/gravar";
import { moedaBR } from "@/lib/format";
import { importarFaturamentoPlanilha, importarNotasEmitidas } from "./actions";

/** Faturamento da planilha de custo (almoço e noite). */
export function UploadFaturamento() {
  return <BotaoArquivo rotulo="Importar planilha" aceita=".xlsx,.xlsm,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" enviar={async (f) => {
    const fd = new FormData();
    fd.set("arquivo", f);
    const r = await gravar(() => importarFaturamentoPlanilha(fd));
    if (r) await avisar(`${r.dias} ${r.dias === 1 ? "dia importado" : "dias importados"}, ${moedaBR(r.total)}.`, "Nesses dias a planilha vale no lugar do caixa.");
  }} />;
}

/** Relatório de notas do sistema antigo. */
export function UploadVendas() {
  return <BotaoArquivo rotulo="Importar notas" aceita=".xls,.html,.htm,text/html" enviar={async (f) => {
    const texto = await f.text();
    const r = await gravar(() => importarNotasEmitidas(texto));
    if (r) await avisar(`${r.novas} ${r.novas === 1 ? "nota nova" : "notas novas"} e ${r.atualizadas} ${r.atualizadas === 1 ? "atualizada" : "atualizadas"}.`, `O arquivo tinha ${r.total}.`);
  }} />;
}
