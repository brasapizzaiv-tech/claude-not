// Importa o resumo de compras por cliente exportado do Suitable (CRM → "todos os
// registros", arquivo .xls que na verdade é uma tabela HTML) para
// clientes_historico_externo (migration 0343). Não mexe em pedido, comanda nem
// caixa: é um dado a mais do cliente, usado pelas campanhas do WhatsApp.
//
//   node --env-file=.env.local scripts/importar-historico-suitable.mjs "<arquivo.xls>"            (só mostra)
//   node --env-file=.env.local scripts/importar-historico-suitable.mjs "<arquivo.xls>" --gravar   (grava)
//
// Opções: --ate=AAAA-MM-DD (último dia que o Suitable conta; padrão: a última
// compra do arquivo) · --empresa=<uuid> · --ensaio=<migration.sql> (aplica a
// migration, importa, mostra os números e DESFAZ tudo).
//
// O arquivo tem nome e telefone de cliente: fica fora do git.
import fs from "node:fs";
import pg from "pg";

const args = process.argv.slice(2);
const arquivo = args.find((a) => !a.startsWith("--"));
const opt = (n) => args.find((a) => a.startsWith(`--${n}=`))?.split("=").slice(1).join("=") ?? null;
const gravar = args.includes("--gravar");
const ensaio = opt("ensaio");
const EMPRESA = opt("empresa") ?? "00000000-0000-4000-8000-000000000001";
if (!arquivo) { console.error("Informe o arquivo exportado do Suitable."); process.exit(1); }

const html = fs.readFileSync(arquivo, "utf8");
const limpa = (s) => s.replace(/<[^>]+>/g, "").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").trim();
const linhas = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/g)].map((c) => limpa(c[1])));
const cab = linhas[0] ?? [];
const col = Object.fromEntries(["Telefone", "Nº pedidos", "Total gasto", "1ª compra", "Últ. compra"].map((n) => [n, cab.indexOf(n)]));
const faltam = Object.entries(col).filter(([, i]) => i < 0).map(([n]) => n);
if (faltam.length) { console.error("O arquivo não tem a(s) coluna(s): " + faltam.join(", ")); process.exit(1); }

// A mesma regra do banco (fone_chave): DDD + 8 últimos dígitos.
const digitos = (t) => (t ?? "").replace(/\D/g, "");
const chave = (t) => { let d = digitos(t); if (d.length >= 12 && d.startsWith("55")) d = d.slice(2); return d.length >= 10 ? d.slice(0, 2) + d.slice(-8) : null; };
const dataISO = (s) => { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s ?? ""); return m ? `${m[3]}-${m[2]}-${m[1]}` : null; };
const valor = (s) => Number(String(s ?? "").replace(/[^\d,]/g, "").replace(",", ".")) || 0;

// Uma pessoa pode ter mais de uma linha no Suitable (telefone escrito de dois jeitos): soma.
const pessoas = new Map();
for (const l of linhas.slice(1)) {
  const k = chave(l[col["Telefone"]]);
  const pedidos = Number(l[col["Nº pedidos"]]) || 0;
  const ultima = dataISO(l[col["Últ. compra"]]);
  if (!k || pedidos <= 0 || !ultima) continue;
  const primeira = dataISO(l[col["1ª compra"]]) ?? ultima;
  const a = pessoas.get(k);
  if (!a) pessoas.set(k, { pedidos, total: valor(l[col["Total gasto"]]), primeira, ultima });
  else { a.pedidos += pedidos; a.total += valor(l[col["Total gasto"]]); if (ultima > a.ultima) a.ultima = ultima; if (primeira < a.primeira) a.primeira = primeira; }
}
const ate = opt("ate") ?? [...pessoas.values()].reduce((m, p) => (p.ultima > m ? p.ultima : m), "0000-00-00");
console.log(`Arquivo: ${linhas.length - 1} linhas · ${pessoas.size} pessoas com compra · Suitable conta até ${ate.split("-").reverse().join("/")}`);

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
try {
  await db.query("begin");
  if (ensaio) await db.query(fs.readFileSync(ensaio, "utf8"));

  const { rows: clientes } = await db.query(
    `select cl.id, cl.telefone, (select count(*) from delivery_pedidos d where d.cliente_id = cl.id and d.status = 'entregue')
            + (select count(*) from pdv_comandas c where c.cliente_id = cl.id and c.status = 'fechada') as daqui
       from clientes cl where cl.empresa_id = $1 and cl.ativo`, [EMPRESA]);
  // Um cadastro por pessoa recebe o histórico: o que já comprou aqui; senão o do telefone com o 9.
  const porPessoa = new Map();
  for (const c of clientes) {
    const k = chave(c.telefone); if (!k) continue;
    const nota = Number(c.daqui) * 1000 + (digitos(c.telefone).length >= 11 ? 1 : 0);
    const a = porPessoa.get(k);
    if (!a || nota > a.nota || (nota === a.nota && c.id < a.id)) porPessoa.set(k, { id: c.id, nota });
  }
  const gravarLinhas = [];
  let semCadastro = 0;
  for (const [k, p] of pessoas) {
    if (p.ultima > ate) continue; // não conta nada depois do corte
    const c = porPessoa.get(k);
    if (!c) { semCadastro++; continue; }
    gravarLinhas.push([c.id, EMPRESA, p.pedidos, Math.round(p.total * 100) / 100, p.primeira, p.ultima, ate]);
  }
  console.log(`Casaram com o cadastro: ${gravarLinhas.length} · sem cadastro aqui: ${semCadastro}`);

  if (gravar || ensaio) {
    await db.query(`delete from clientes_historico_externo where empresa_id = $1 and fonte = 'suitable'`, [EMPRESA]);
    for (let i = 0; i < gravarLinhas.length; i += 500) {
      const lote = gravarLinhas.slice(i, i + 500);
      const params = lote.flat();
      const vals = lote.map((_, j) => `($${j * 7 + 1}, $${j * 7 + 2}, 'suitable', $${j * 7 + 3}, $${j * 7 + 4}, $${j * 7 + 5}, $${j * 7 + 6}, $${j * 7 + 7})`).join(", ");
      await db.query(`insert into clientes_historico_externo (cliente_id, empresa_id, fonte, pedidos, total, primeira, ultima, ate) values ${vals}`, params);
    }
    const n = async (tipo, dias = null, min = null) => (await db.query(`select count(*)::int n from wpp_publico($1, $2, $3, $4)`, [EMPRESA, tipo, dias, min])).rows[0].n;
    console.log(`Público das campanhas agora: todos ${await n("todos")} · nunca compraram ${await n("nunca")} · compraram em 30 dias ${await n("recentes", 30)}`);
    console.log(`Não compram há mais de: 30 dias ${await n("inativos", 30)} · 60 dias ${await n("inativos", 60)} · 90 dias ${await n("inativos", 90)} · 180 dias ${await n("inativos", 180)}`);
    console.log(`Compraram 3+ vezes ${await n("frequentes", null, 3)} · 5+ ${await n("frequentes", null, 5)} · 10+ ${await n("frequentes", null, 10)} · com cashback ${await n("cashback")}`);
  }
  if (gravar && !ensaio) { await db.query("commit"); console.log("GRAVADO."); }
  else { await db.query("rollback"); console.log(ensaio ? "ENSAIO: tudo desfeito, nada ficou no banco." : "Só mostrei. Para gravar, rode de novo com --gravar."); }
} catch (e) {
  await db.query("rollback").catch(() => {});
  console.error("Deu erro, nada foi gravado:", e.message);
  process.exitCode = 1;
} finally {
  await db.end();
}
