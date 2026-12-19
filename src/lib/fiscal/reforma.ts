// Regras das telas da reforma tributária (IBS/CBS). Nada aqui entra na emissão
// de nota: a calculadora da Receita está desligada (config_fiscal
// calculadora_modo). Sem import nenhum: testado em scripts/reforma.test.mjs.

/** Como a empresa do Simples paga IBS/CBS. "" = esperando o contador. */
export const APURACOES = [
  { valor: "", nome: "Esperando o contador" },
  { valor: "das", nome: "Dentro do DAS (guia única do Simples)" },
  { valor: "regular", nome: "Por fora, no regime regular" },
] as const;

export const MODOS_CALCULADORA: Record<string, string> = {
  desligada: "Desligada",
  so_calcula: "Só calcula, sem mandar na nota",
  calcula_e_manda: "Calcula e manda na nota",
};

export const REGIMES = [
  { valor: "1", nome: "Simples Nacional" },
  { valor: "2", nome: "Simples Nacional, acima do sublimite" },
  { valor: "3", nome: "Regime normal (Lucro Presumido ou Real)" },
] as const;

export const ANEXOS = [
  { valor: "I", nome: "Anexo I (comércio e restaurante)" },
  { valor: "II", nome: "Anexo II (indústria)" },
  { valor: "III", nome: "Anexo III (serviços)" },
  { valor: "IV", nome: "Anexo IV (serviços)" },
  { valor: "V", nome: "Anexo V (serviços)" },
] as const;

/** Primeiro mês que a calculadora da Receita aceita. */
export const PRIMEIRO_MES = "2027-01";

/** Item de fiscal_tabelas_oficiais. */
export type Oficial = { codigo: string; descricao: string; grupo: string | null };

/** Porcentagem digitada ("0,7512" ou "0.7512"), em texto para não perder casa
 *  decimal. null = vazio; undefined = não é uma porcentagem de 0 a 100. */
export function lerPorcentagem(v: unknown): string | null | undefined {
  const t = String(v ?? "").trim().replace(/\s*%$/, "").replace(",", ".");
  if (!t) return null;
  if (!/^\d{1,3}(\.\d{1,34})?$/.test(t) || Number(t) > 100) return undefined;
  return t;
}

export type AliquotaSimples = {
  mes: string; anexo: string; p_cbs: string; p_ibs: string | null;
  p_cbs_sem_redist_iss: string | null; p_ibs_sem_redist_iss: string | null;
  fator_r: boolean | null; impedimento_sublimite: boolean;
  origem: "pgdas" | "contador"; obs: string | null;
};

const temIss = (anexo: string) => ["III", "IV", "V"].includes(anexo);
export { temIss as anexoTemIss };

/** Confere o formulário das alíquotas do mês. Erro = frase para a tela. */
export function conferirAliquota(c: Record<string, unknown>): { erro: string } | { dados: AliquotaSimples } {
  const mes = String(c.mes ?? "").trim();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return { erro: "Escolha o mês." };
  if (mes < PRIMEIRO_MES) return { erro: "A calculadora da Receita só vale a partir de janeiro de 2027. Escolha 01/2027 ou depois." };
  const anexo = String(c.anexo ?? "");
  if (!ANEXOS.some((a) => a.valor === anexo)) return { erro: "Escolha o anexo do Simples." };
  const impedimento = c.impedimento_sublimite === true || c.impedimento_sublimite === "on";
  const campos = { p_cbs: "CBS", p_ibs: "IBS", p_cbs_sem_redist_iss: "CBS sem redistribuir o ISS", p_ibs_sem_redist_iss: "IBS sem redistribuir o ISS" } as const;
  const lido = {} as Record<keyof typeof campos, string | null>;
  for (const k of Object.keys(campos) as (keyof typeof campos)[]) {
    const p = lerPorcentagem(c[k]);
    if (p === undefined) return { erro: `${campos[k]}: escreva a porcentagem, de 0 a 100. Ex.: 1,1612` };
    lido[k] = p;
  }
  if (lido.p_cbs === null) return { erro: "Falta a alíquota da CBS." };
  if (lido.p_ibs === null && !impedimento) return { erro: "Falta a alíquota do IBS. Só fica vazia quando a empresa passou do sublimite." };
  const r = String(c.fator_r ?? "");
  const obs = String(c.obs ?? "").trim();
  return {
    dados: {
      mes: `${mes}-01`, anexo, p_cbs: lido.p_cbs, p_ibs: lido.p_ibs,
      p_cbs_sem_redist_iss: temIss(anexo) ? lido.p_cbs_sem_redist_iss : null,
      p_ibs_sem_redist_iss: temIss(anexo) ? lido.p_ibs_sem_redist_iss : null,
      fator_r: temIss(anexo) && (r === "sim" || r === "nao") ? r === "sim" : null,
      impedimento_sublimite: impedimento,
      origem: c.origem === "contador" ? "contador" : "pgdas",
      obs: obs || null,
    },
  };
}

/** CST e cClassTrib do perfil. Vazio pode (espera o contador); código fora da
 *  lista oficial ou de outro CST, não. `atual` = o que já estava gravado: um
 *  valor antigo que ninguém mexeu não impede salvar o resto do perfil. */
export function conferirClassificacao(
  p: { cst: string; classe: string }, classes: Oficial[], csts: Oficial[], atual?: { cst: string; classe: string },
): string | null {
  if (atual && atual.cst === p.cst && atual.classe === p.classe) return null;
  if (p.cst && !csts.some((c) => c.codigo === p.cst)) return `O CST ${p.cst} não está na lista oficial da Receita.`;
  if (!p.classe) return null;
  const c = classes.find((x) => x.codigo === p.classe);
  if (!c) return `A classificação ${p.classe} não está na lista oficial da Receita para NFC-e.`;
  if (p.cst && c.grupo !== p.cst) return `A classificação ${p.classe} é do CST ${c.grupo}, não do ${p.cst}.`;
  return null;
}

/** "2027-01-01" → "janeiro de 2027". */
export function mesPorExtenso(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  const nomes = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
  return `${nomes[m - 1]} de ${a}`;
}

/** 0.0129 → "0,0129%"; 1.5 → "1,50%". */
export function pct(v: number | string | null): string {
  if (v === null || v === "") return "—";
  const [i, d = ""] = String(v).split(".");
  return `${i},${d.padEnd(2, "0")}%`;
}
