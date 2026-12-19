import Link from "next/link";
import { Enviar } from "@/components/enviar";
import { createClient } from "@/lib/supabase/server";
import { salvarConfigFiscal } from "./actions";
import { TesteNota } from "./teste-nota";
import { LocalFiscal } from "./local-fiscal";
import { APURACOES, MODOS_CALCULADORA, REGIMES, type Oficial } from "@/lib/fiscal/reforma";

export const metadata = { title: "Configuração fiscal (NF-e / NFC-e)" };

const campo =
  "campo w-full";

function Campo({ nome, label, def, ph }: { nome: string; label: string; def: string; ph?: string }) {
  return (
    <div>
      <label className="mb-1 block text-xs text-texto-suave">{label}</label>
      <input name={nome} defaultValue={def} placeholder={ph} className={campo} />
    </div>
  );
}

export default async function FiscalPage() {
  const supabase = await createClient();
  const { data } = await supabase.from("config_fiscal").select("chave, valor");
  const cfg: Record<string, string> = {};
  for (const r of data ?? []) cfg[r.chave] = r.valor ?? "";
  const v = (k: string) => cfg[k] ?? "";
  const [{ data: municipios }, { data: versao }] = await Promise.all([
    supabase.from("fiscal_tabelas_oficiais").select("codigo, descricao, grupo").eq("lista", "municipio").eq("grupo", v("uf") || "-").order("descricao").limit(1000),
    supabase.from("fiscal_tabelas_oficiais").select("versao").eq("lista", "cclasstrib").limit(1).maybeSingle(),
  ]);
  const simples = (v("crt") || "1") !== "3";

  return (
    <div className="pagina">
      <Link href="/dashboard" className="btn-mini">← Início</Link>
      <h1 className="mt-2 titulo-pagina">Configuração fiscal (NF-e / NFC-e)</h1>
      <p className="mt-1 text-sm text-texto-suave">
        Dados da empresa e do emissor. O <b>certificado digital</b> fica no painel do emissor
        (você sobe lá) — aqui guardamos só o <b>token de API</b>.
      </p>

      {v("emissor_ambiente") === "producao" ? (
        <div className="mt-4 rounded-cartao border-2 border-red-300 bg-red-50 px-4 py-3 text-sm text-red-800 dark:border-red-900 dark:bg-red-950/30 dark:text-red-200">
          <span className="mr-1.5 inline-block h-2.5 w-2.5 rounded-full bg-red-500 align-middle" /> <b>PRODUÇÃO ligada</b>: toda NFC-e emitida no caixa vale de verdade na SEFAZ (série {v("nfce_serie") || "padrão do Focus"}).
        </div>
      ) : (
        <div className="mt-4 cartao bg-superficie-suave px-4 py-3 text-sm">
          <p className="font-semibold">Checklist pra ligar a produção</p>
          <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-texto-suave">
            <li>Nota de teste em homologação <b>autorizada</b> (botão lá embaixo).</li>
            <li>No painel do Focus: certificado A1 da empresa enviado e <b>CSC + ID do CSC de produção</b> cadastrados (aba Documentos Fiscais → NFC-e). Pode ser o mesmo CSC que o Suitable usa (ID 1).</li>
            <li>No painel do Focus: copiar o <b>token de produção</b> (é diferente do de homologação).</li>
            <li>Aqui: série <b>11</b> (o Suitable usa a 10 — não pode repetir), ambiente <b>Produção</b>, token de produção, e Salvar.</li>
            <li>Fazer uma venda de R$ 1 no caixa e emitir a NFC-e dela. Conferir a nota no site da SEFAZ-RS pelo QR do cupom.</li>
          </ol>
        </div>
      )}

      <form action={salvarConfigFiscal} className="mt-6 space-y-6">
        {/* Empresa */}
        <section className="cartao p-4">
          <h2 className="mb-3 text-sm font-semibold text-texto">Empresa</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Campo nome="razao_social" def={v("razao_social")} label="Razão social" />
            <Campo nome="nome_fantasia" def={v("nome_fantasia")} label="Nome fantasia" />
            <Campo nome="cnpj" def={v("cnpj")} label="CNPJ" ph="00.000.000/0000-00" />
            <Campo nome="ie" def={v("ie")} label="Inscrição Estadual" />
            <div>
              <label htmlFor="fiscal-crt" className="mb-1 block text-xs text-texto-suave">Regime tributário</label>
              <select id="fiscal-crt" name="crt" defaultValue={v("crt") || "1"} className={campo}>
                {REGIMES.map((r) => <option key={r.valor} value={r.valor}>{r.nome}</option>)}
              </select>
            </div>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Campo nome="cep" def={v("cep")} label="CEP" />
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-texto-suave">Logradouro</label>
              <input name="logradouro" defaultValue={v("logradouro")} className={campo} />
            </div>
            <Campo nome="numero" def={v("numero")} label="Número" />
            <Campo nome="bairro" def={v("bairro")} label="Bairro" />
            <LocalFiscal uf={v("uf")} municipio={v("municipio")} codigo={v("cod_municipio")} lista={(municipios as Oficial[]) ?? []} />
          </div>
        </section>

        {/* Emissor */}
        <section className="cartao p-4">
          <h2 className="mb-3 text-sm font-semibold text-texto">Emissor (API)</h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs text-texto-suave">Emissor</label>
              <select name="emissor" defaultValue={v("emissor") || "focusnfe"} className={campo}>
                <option value="focusnfe">Focus NFe</option>
                <option value="plugnotas">PlugNotas</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-texto-suave">Ambiente</label>
              <select name="emissor_ambiente" defaultValue={v("emissor_ambiente") || "homologacao"} className={campo}>
                <option value="homologacao">Homologação (teste)</option>
                <option value="producao">Produção (valendo)</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs text-texto-suave">Série da NFC-e</label>
              <input name="nfce_serie" defaultValue={v("nfce_serie")} placeholder="Ex.: 11" inputMode="numeric" className={campo} />
            </div>
            <div className="sm:col-span-3">
              <label className="mb-1 block text-xs text-texto-suave">Token de API do emissor ({v("emissor_ambiente") === "producao" ? "PRODUÇÃO" : "homologação"})</label>
              <input name="emissor_token" type="password" autoComplete="off" placeholder={v("emissor_token") ? "configurado — deixe vazio pra manter" : "token do Focus"} className={campo} />
              <p className="mt-1 text-mini text-texto-fraco">O Focus tem um token pra homologação e OUTRO pra produção. Ao trocar o ambiente, troque o token junto. O token salvo não aparece aqui: pra trocar, cole o novo.</p>
            </div>
            <div>
              <label className="mb-1 block text-xs text-texto-suave">Série da NF-e (nota pra empresa)</label>
              <input aria-label="vazio = a do painel do Focus" name="nfe_serie" defaultValue={v("nfe_serie")} placeholder="vazio = a do painel do Focus" inputMode="numeric" className={campo} />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs text-texto-suave">Token de HOMOLOGAÇÃO (opcional, pra nota de teste na Nota avulsa)</label>
              <input name="emissor_token_homologacao" type="password" autoComplete="off" placeholder={v("emissor_token_homologacao") ? "configurado — deixe vazio pra manter" : "token de homologação do Focus"} className={campo} />
              <p className="mt-1 text-mini text-texto-fraco">Com ele, a Nota avulsa pode emitir uma nota de teste, sem valor fiscal, mesmo com o caixa em produção.</p>
            </div>
            <div>
              <label className="mb-1 block text-xs text-texto-suave">CSC (código do QR)</label>
              <input name="csc" type="password" autoComplete="off" placeholder={v("csc") ? "configurado — deixe vazio pra manter" : ""} className={campo} />
            </div>
            <Campo nome="csc_id" def={v("csc_id")} label="ID do CSC" />
          </div>
        </section>

        {/* Reforma tributária: só cadastro, a emissão não lê nada daqui */}
        <section className="cartao p-4">
          <h2 className="mb-1 text-sm font-semibold text-texto">Reforma tributária (IBS e CBS)</h2>
          <p className="mb-3 max-w-3xl text-mini text-texto-fraco">Por enquanto é só cadastro. Nada deste quadro muda a nota que sai hoje.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {simples && (
              <div>
                <label htmlFor="fiscal-apuracao" className="mb-1 block text-xs text-texto-suave">Como a empresa paga o IBS e a CBS</label>
                <select id="fiscal-apuracao" name="ibscbs_apuracao" defaultValue={v("ibscbs_apuracao")} className={campo}>
                  {APURACOES.map((a) => <option key={a.valor} value={a.valor}>{a.nome}</option>)}
                </select>
                <p className="mt-1 text-mini text-texto-fraco">Quem decide é o contador. Deixe como está até a resposta.</p>
              </div>
            )}
            <div>
              <p className="mb-1 text-xs text-texto-suave">Calculadora da Receita</p>
              <p className="flex min-h-11 flex-wrap items-center gap-2 text-sm">
                <span className={`pilula ${(v("calculadora_modo") || "desligada") === "desligada" ? "pilula-neutra" : "pilula-ok"}`}>{MODOS_CALCULADORA[v("calculadora_modo")] ?? "Desligada"}</span>
                {versao?.versao && <span className="text-texto-suave">Listas oficiais: versão {versao.versao}</span>}
              </p>
            </div>
          </div>
          {simples && <Link href="/fiscal/aliquotas" className="btn-mini mt-3">Alíquotas do Simples do mês</Link>}
        </section>

        {/* Padrões fiscais (para o buffet, que não tem item) */}
        <section className="cartao p-4">
          <h2 className="mb-3 text-sm font-semibold text-texto">Padrões (buffet / serviço)</h2>
          <div className="grid grid-cols-3 gap-3">
            <Campo nome="ncm_buffet" def={v("ncm_buffet")} label="NCM do buffet" ph="Ex.: 21069090" />
            <Campo nome="cfop_padrao" def={v("cfop_padrao")} label="CFOP padrão" ph="Ex.: 5102" />
            <Campo nome="csosn_padrao" def={v("csosn_padrao")} label="CSOSN padrão" ph="Ex.: 102" />
          </div>
          <p className="mt-2 text-mini text-texto-fraco">
            Usados quando um produto não tiver os campos fiscais próprios (ex.: o buffet). O contador informa os valores certos.
          </p>
        </section>

        <Enviar className="btn-principal min-h-11 px-5 text-sm">
          Salvar configuração fiscal
        </Enviar>
      </form>

      <div className="mt-6">
        <TesteNota />
      </div>
    </div>
  );
}
