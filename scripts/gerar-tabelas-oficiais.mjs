// Gera a migration das listas oficiais (CST, cClassTrib, atividades do Simples
// e municípios) a partir da base da calculadora da Receita (SQLite).
// Uso: node scripts/gerar-tabelas-oficiais.mjs <calculadora.db> <saida.sql>
import { DatabaseSync } from "node:sqlite";
import { writeFileSync } from "node:fs";

const [, , base, saida] = process.argv;
if (!base || !saida) { console.error("Uso: node scripts/gerar-tabelas-oficiais.mjs <calculadora.db> <saida.sql>"); process.exit(1); }
const db = new DatabaseSync(base, { readOnly: true });
const q = (s) => db.prepare(s).all();

const versao = q("select VRBD_VERSAO_BASE_DADO v from VERSAO_BASE_DADO order by VRBD_ID desc limit 1")[0].v;
// Só o CST do IBS/CBS: o do Imposto Seletivo usa os mesmos números com outro sentido.
const IBSCBS = "exists (select 1 from TRIBUTO_SITUACAO_TRIBUTARIA x join TRIBUTO t on t.TBTO_ID = x.TRST_TBTO_ID where x.TRST_SITR_ID = s.SITR_ID and t.TBTO_SIGLA = 'CBS')";
const modelos = (tab, id, col) => `(select group_concat(m) from (select distinct d.TPDF_TIPO m from ${tab} l join TIPO_DFE d on d.TPDF_ID = l.${col} where l.${id} and d.TPDF_TIPO in (55, 65) order by 1))`;

const linhas = [
  ...q(`select 'cst_ibscbs' lista, s.SITR_CD codigo, s.SITR_DESCRICAO descricao, null grupo, null modelos, s.SITR_INICIO_VIGENCIA inicio, s.SITR_FIM_VIGENCIA fim
          from SITUACAO_TRIBUTARIA s where ${IBSCBS} order by 2`),
  ...q(`select 'cclasstrib' lista, c.CLTR_CD codigo, c.CLTR_DESCRICAO descricao, s.SITR_CD grupo,
               ${modelos("TIPO_DFE_CLASSIFICACAO", "TDCL_CLTR_ID = c.CLTR_ID", "TDCL_TPDF_ID")} modelos, c.CLTR_INICIO_VIGENCIA inicio, c.CLTR_FIM_VIGENCIA fim
          from CLASSIFICACAO_TRIBUTARIA c join SITUACAO_TRIBUTARIA s on s.SITR_ID = c.CLTR_SITR_ID where ${IBSCBS} order by 2`),
  ...q(`select 'cativsn' lista, a.ATSN_CATIVSN codigo, a.ATSN_DESCRICAO descricao, a.ATSN_ROTULO grupo,
               ${modelos("TIPO_DFE_ATIVIDADE_SIMPLES_NACIONAL", "TDAS_ATSN_ID = a.ATSN_ID", "TDAS_TPDF_ID")} modelos, a.ATSN_INICIO_VIGENCIA inicio, a.ATSN_FIM_VIGENCIA fim
          from ATIVIDADE_SIMPLES_NACIONAL a order by 2`),
  ...q(`select 'municipio' lista, cast(m.MUNI_CD as text) codigo, m.MUNI_NOME descricao, u.UF_SIGLA grupo, null modelos, null inicio, m.MUNI_FIM_VIGENCIA fim
          from MUNICIPIO m join UF u on u.UF_CD = m.MUNI_UF_CD
         where m.MUNI_FIM_VIGENCIA is null order by 2`), // sem os municípios e distritos já extintos
];

const vistos = new Set();
for (const l of linhas) {
  const k = `${l.lista}/${l.codigo}`;
  if (vistos.has(k)) throw new Error(`Código repetido na base: ${k}`);
  vistos.add(k);
}

const t = (v) => (v === null || v === undefined || v === "" ? "null" : `'${String(v).replace(/\s+/g, " ").trim().replace(/'/g, "''")}'`);
const dia = (v) => (v ? `'${String(v).slice(0, 10)}'` : "null");
const arr = (v) => (v ? `'{${v}}'` : "null");
const conta = Object.entries(linhas.reduce((m, l) => ((m[l.lista] = (m[l.lista] ?? 0) + 1), m), {})).map(([k, n]) => `${k} ${n}`).join(", ");

let sql = `-- Listas oficiais da Receita, base ${versao} (${conta}).
-- GERADO por scripts/gerar-tabelas-oficiais.mjs; não editar à mão.
-- Só preenche fiscal_tabelas_oficiais. Não mexe em perfil nem em nota.
-- Troca a lista inteira de uma vez, dentro da transação da migration.

delete from public.fiscal_tabelas_oficiais;
`;
const LOTE = 500;
for (let i = 0; i < linhas.length; i += LOTE) {
  sql += `
insert into public.fiscal_tabelas_oficiais (lista, codigo, descricao, grupo, modelos, inicio, fim, versao)
select v.lista, v.codigo, v.descricao, v.grupo, v.modelos::text[], v.inicio::date, v.fim::date, '${versao}' from (values
${linhas.slice(i, i + LOTE).map((l) => `  (${t(l.lista)}, ${t(l.codigo)}, ${t(l.descricao)}, ${t(l.grupo)}, ${arr(l.modelos)}, ${dia(l.inicio)}, ${dia(l.fim)})`).join(",\n")}
) as v (lista, codigo, descricao, grupo, modelos, inicio, fim);
`;
}
sql += `
do $$
declare n int;
begin
  select count(*) into n from public.fiscal_tabelas_oficiais;
  if n <> ${linhas.length} then raise exception 'Listas oficiais: esperava ${linhas.length} linhas, entraram %', n; end if;
end $$;
`;
writeFileSync(saida, sql);
console.log(versao, conta, "total", linhas.length, Math.round(sql.length / 1024) + " KB");
