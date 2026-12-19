"use server";

import { revalidatePath } from "next/cache";
import { empresaAtualId } from "@/lib/empresa";
import { createClient } from "@/lib/supabase/server";
import { emitirNfce, type FocusAmbiente } from "@/lib/fiscal/focus";
import { exigirAcesso } from "@/lib/permissoes-server";
import { explicarErro } from "@/lib/erro-amigavel";
import { APURACOES, conferirAliquota, conferirClassificacao, type Oficial } from "@/lib/fiscal/reforma";
import { calculadoraInstalada, calcularSimples } from "@/lib/fiscal/calculadora";
import { aliquotasDeTeste, lerValor, montarPedido, PRIMEIRA_DATA } from "@/lib/fiscal/calculadora/simples";
import { usuarioDaSessao } from "@/lib/sessao";

// Segredos da configuração: a tela não mostra o valor; campo vazio mantém o atual.
const SEGREDOS = new Set(["emissor_token", "emissor_token_homologacao", "csc"]);

// Salva a configuração fiscal (dados da empresa + emissor). Chave/valor. Só o
// dono (auditoria, 08/11/2026: antes qualquer funcionário logado salvava).
export async function salvarConfigFiscal(formData: FormData) {
  await exigirAcesso("/fiscal");
  const supabase = await createClient();
  const campos = [
    "razao_social",
    "nome_fantasia",
    "cnpj",
    "ie",
    "crt",
    "cep",
    "logradouro",
    "numero",
    "bairro",
    "municipio",
    "uf",
    "cod_municipio",
    "emissor",
    "emissor_token",
    "emissor_ambiente",
    "csc",
    "csc_id",
    "cfop_padrao",
    "csosn_padrao",
    "ncm_buffet",
    "nfce_serie",
    "nfe_serie",
    "emissor_token_homologacao",
  ];
  // "Como a empresa paga o IBS/CBS" só aparece na tela para quem é do Simples;
  // sem o campo, fica o que estava. calculadora_modo NÃO é gravado por aqui.
  const apuracao = lerCampo(formData, "ibscbs_apuracao");
  if (apuracao !== null && APURACOES.some((a) => a.valor === apuracao)) campos.push("ibscbs_apuracao");
  // A chave desta tabela virou o par empresa + nome (migration 0189), então
  // o upsert precisa dizer os dois — senão ele tentaria bater só pelo nome e
  // sobrescreveria o ajuste de outro restaurante.
  const empresaId = await empresaAtualId();
  const linhas = campos
    .map((chave) => ({ empresa_id: empresaId, chave, valor: ((formData.get(chave) as string) ?? "").trim() }))
    .filter((l) => !(SEGREDOS.has(l.chave) && !l.valor));
  const { error } = await supabase.from("config_fiscal").upsert(linhas, { onConflict: "empresa_id,chave" });
  // Antes a falha passava calada e a tela parecia ter salvo.
  if (error) throw new Error(explicarErro(error));
  revalidatePath("/fiscal");
}

const lerCampo = (f: FormData, k: string) => (f.has(k) ? String(f.get(k) ?? "").trim() : null);

/** Municípios de uma UF, da lista oficial da Receita (o maior estado tem 853). */
export async function municipiosDaUf(uf: string): Promise<Oficial[]> {
  await exigirAcesso("/fiscal");
  if (!/^[A-Z]{2}$/.test(uf)) return [];
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("fiscal_tabelas_oficiais").select("codigo, descricao, grupo")
    .eq("lista", "municipio").eq("grupo", uf).order("descricao").limit(1000);
  if (error) throw new Error(explicarErro(error));
  return (data as Oficial[]) ?? [];
}

// ---------- Alíquotas do Simples do mês (migration 0369) ----------
export async function salvarAliquotaSimples(f: FormData): Promise<{ ok: boolean; mensagem?: string }> {
  await exigirAcesso("/fiscal");
  const c = conferirAliquota(Object.fromEntries(f));
  if ("erro" in c) return { ok: false, mensagem: c.erro };
  const supabase = await createClient();
  const id = lerCampo(f, "id");
  const { data, error } = id
    ? await supabase.from("simples_aliquotas_efetivas").update({ ...c.dados, informado_em: new Date().toISOString() }).eq("id", id).select("id")
    : await supabase.from("simples_aliquotas_efetivas").insert(c.dados).select("id");
  if (error?.code === "23505") return { ok: false, mensagem: "Esse mês já está lançado para esse anexo. Use Editar na lista." };
  if (error) return { ok: false, mensagem: explicarErro(error) };
  if (!data?.length) return { ok: false, mensagem: "Esse mês não existe mais. Recarregue a página." };
  revalidatePath("/fiscal/aliquotas");
  return { ok: true };
}

export async function excluirAliquotaSimples(id: string): Promise<{ ok: boolean; mensagem?: string }> {
  await exigirAcesso("/fiscal");
  const supabase = await createClient();
  const { error } = await supabase.from("simples_aliquotas_efetivas").delete().eq("id", id);
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath("/fiscal/aliquotas");
  return { ok: true };
}

// Emite uma NFC-e de TESTE em homologação, para validar token + certificado +
// CSC de ponta a ponta. Usa códigos fiscais típicos de restaurante (o contador
// confirma os definitivos antes de produção).
export async function emitirNotaTeste() {
  await exigirAcesso("/fiscal");
  const supabase = await createClient();
  const { data } = await supabase.from("config_fiscal").select("chave, valor");
  const cfg: Record<string, string> = {};
  for (const r of data ?? []) cfg[r.chave] = r.valor ?? "";

  if (cfg.emissor !== "focusnfe") return { ok: false, mensagem: "Emissor não é o Focus NFe na Config fiscal." };
  if (!cfg.emissor_token) return { ok: false, mensagem: "Falta o token de API na Config fiscal." };
  const ambiente = (cfg.emissor_ambiente as FocusAmbiente) || "homologacao";
  if (ambiente === "producao") {
    return {
      ok: false,
      status: undefined,
      statusHttp: 0,
      numero: undefined,
      chave: undefined,
      urlDanfe: undefined,
      mensagem: "Em PRODUÇÃO a nota de teste não roda — seria uma nota real. Faça uma venda de R$ 1 no caixa e emita a NFC-e dela; se precisar, cancele em até 30 minutos.",
      erros: undefined,
    };
  }

  // Horário de Brasília (UTC-3) com o fuso -03:00. Tira um minutinho pra nunca
  // ficar à frente do relógio da SEFAZ (senão rejeita "data posterior").
  const bras = new Date(Date.now() - 3 * 3600 * 1000 - 60 * 1000);
  const iso = bras.toISOString().slice(0, 19) + "-03:00";
  const ref = "teste-" + Date.now();

  const ncm = cfg.ncm_buffet || "21069090"; // preparações alimentícias (típico)
  const cfop = cfg.cfop_padrao || "5102";
  const csosn = cfg.csosn_padrao || "102";

  const r = await emitirNfce(
    { token: cfg.emissor_token, ambiente },
    ref,
    {
      natureza_operacao: "Venda ao consumidor",
      data_emissao: iso,
      tipo_documento: "1",
      finalidade_emissao: "1",
      consumidor_final: "1",
      presenca_comprador: "1",
      modalidade_frete: "9",
      cnpj_emitente: cfg.cnpj ? cfg.cnpj.replace(/\D/g, "") : undefined,
      serie: (cfg.nfce_serie || "").trim() || undefined,
      items: [
        {
          numero_item: "1",
          codigo_produto: "TESTE",
          descricao: "NOTA FISCAL EMITIDA EM AMBIENTE DE HOMOLOGACAO - SEM VALOR FISCAL",
          cfop,
          unidade_comercial: "UN",
          quantidade_comercial: "1.0000",
          valor_unitario_comercial: "1.00",
          valor_bruto: "1.00",
          codigo_ncm: ncm,
          icms_origem: "0",
          icms_situacao_tributaria: csosn,
        },
      ],
      formas_pagamento: [{ forma_pagamento: "01", valor_pagamento: "1.00" }],
    },
  );

  return {
    ok: r.ok,
    status: r.status,
    statusHttp: r.statusHttp,
    numero: r.numero,
    chave: r.chave,
    urlDanfe: r.urlDanfe,
    mensagem: r.mensagem,
    // resumo curto dos erros de validação (se houver)
    erros: r.erros ? JSON.stringify(r.erros).slice(0, 600) : undefined,
  };
}

// ---------- Perfis fiscais ----------
const soDigitos = (v: unknown) => String(v ?? "").replace(/\D/g, "");

export async function salvarPerfilFiscal(fd: FormData) {
  await exigirAcesso("/fiscal");
  const supabase = await createClient();
  const id = ((fd.get("id") as string) || "").trim() || null;
  const nome = ((fd.get("nome") as string) || "").trim();
  if (!nome) return { ok: false, mensagem: "Nome obrigatório." };
  const ncm = soDigitos(fd.get("ncm"));
  if (ncm && ncm.length !== 8) return { ok: false, mensagem: "NCM tem 8 dígitos." };
  const cest = soDigitos(fd.get("cest"));
  if (cest && cest.length !== 7) return { ok: false, mensagem: "CEST tem 7 dígitos (ex.: 0302100)." };
  const cfop = soDigitos(fd.get("cfop"));
  if (cfop.length !== 4) return { ok: false, mensagem: "CFOP tem 4 dígitos." };
  // CST e cClassTrib só da lista oficial. O que já estava gravado e ninguém
  // mexeu não impede salvar o resto.
  const cst = soDigitos(fd.get("ibs_cbs_cst"));
  const classe = soDigitos(fd.get("ibs_cbs_classificacao"));
  const atividade = soDigitos(fd.get("c_ativ_sn")) || "01";
  const [{ data: oficiais, error: erroLista }, { data: antes }] = await Promise.all([
    supabase.from("fiscal_tabelas_oficiais").select("lista, codigo, descricao, grupo, modelos")
      .in("lista", ["cst_ibscbs", "cclasstrib", "cativsn"]),
    id ? supabase.from("perfis_fiscais").select("ibs_cbs_cst, ibs_cbs_classificacao").eq("id", id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  if (erroLista) return { ok: false, mensagem: explicarErro(erroLista) };
  const da = (lista: string) => (oficiais ?? []).filter((o) => o.lista === lista && (lista === "cst_ibscbs" || o.modelos?.includes("65")));
  const erroClasse = conferirClassificacao({ cst, classe }, da("cclasstrib"), da("cst_ibscbs"),
    antes ? { cst: antes.ibs_cbs_cst ?? "", classe: antes.ibs_cbs_classificacao ?? "" } : undefined);
  if (erroClasse) return { ok: false, mensagem: erroClasse };
  if (!da("cativsn").some((a) => a.codigo === atividade)) return { ok: false, mensagem: "Escolha a atividade do Simples na lista." };
  const dados = {
    nome,
    ncm: ncm || null,
    cest: cest || null,
    cfop,
    csosn: soDigitos(fd.get("csosn")) || "102",
    origem: soDigitos(fd.get("origem")) || "0",
    unidade: ((fd.get("unidade") as string) || "UN").trim().toUpperCase().slice(0, 6),
    pis_cst: soDigitos(fd.get("pis_cst")) || "49",
    cofins_cst: soDigitos(fd.get("cofins_cst")) || "49",
    homologado: fd.get("homologado") === "on",
    obs: ((fd.get("obs") as string) || "").trim() || null,
    // Reforma tributária (só guardados por enquanto). Os percentuais
    // (is_aliquota, ibs_uf_aliquota, ibs_mun_aliquota, cbs_aliquota) saíram da
    // tela em 19/12/2026: ficam no banco como estão e não são gravados aqui.
    is_cst: soDigitos(fd.get("is_cst")) || null,
    is_classificacao: soDigitos(fd.get("is_classificacao")) || null,
    ibs_cbs_cst: cst || null,
    ibs_cbs_classificacao: classe || null,
    c_ativ_sn: atividade,
  };
  const { error } = id
    ? await supabase.from("perfis_fiscais").update(dados).eq("id", id)
    : await supabase.from("perfis_fiscais").insert(dados);
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath("/fiscal/perfis");
  return { ok: true };
}

export type ResultadoTeste =
  | { ok: false; mensagem: string }
  | { ok: true; cbs: number | null; ibs: number | null; versaoApp: string | null; versaoBase: string | null };

// Botão "Testar cálculo": um item do perfil na calculadora da Receita, com a
// alíquota de TESTE. Grava só em tributos_calculos (teste = true); não toca no
// perfil, nas alíquotas do mês nem em nota.
export async function testarCalculoPerfil(p: { perfilId: string; classe: string; valor: string }): Promise<ResultadoTeste> {
  await exigirAcesso("/fiscal");
  if (!calculadoraInstalada()) return { ok: false, mensagem: "A calculadora da Receita ainda não está instalada." };
  const baseCalculo = lerValor(p.valor);
  if (!baseCalculo) return { ok: false, mensagem: "Escreva o valor do produto. Ex.: 100,00" };
  const cClassTrib = soDigitos(p.classe);
  const supabase = await createClient();
  const [{ data: perfil, error }, { data: classe }, { data: cfg }, { user }, empresaId] = await Promise.all([
    supabase.from("perfis_fiscais").select("id, ncm, c_ativ_sn").eq("id", p.perfilId).maybeSingle(),
    supabase.from("fiscal_tabelas_oficiais").select("modelos").eq("lista", "cclasstrib").eq("codigo", cClassTrib).maybeSingle(),
    supabase.from("config_fiscal").select("chave, valor").in("chave", ["crt", "ncm_buffet"]),
    usuarioDaSessao(),
    empresaAtualId(),
  ]);
  if (error) return { ok: false, mensagem: explicarErro(error) };
  if (!perfil) return { ok: false, mensagem: "Esse perfil não existe mais. Atualize a tela." };
  if (!empresaId) return { ok: false, mensagem: "Não achei a empresa deste login. Entre de novo." };
  if (!classe?.modelos?.includes("65")) return { ok: false, mensagem: "Escolha a classificação na lista." };
  const c = Object.fromEntries((cfg ?? []).map((l) => [l.chave, l.valor ?? ""]));
  const crt = c.crt || "1";
  if (crt !== "1" && crt !== "2") return { ok: false, mensagem: "Esta calculadora é só para empresa do Simples Nacional." };
  const ncm = perfil.ncm || soDigitos(c.ncm_buffet) || "21069090";
  const r = await calcularSimples(
    montarPedido({
      id: `teste-${perfil.id}`, data: PRIMEIRA_DATA, documento: "65", crt, aliquotas: aliquotasDeTeste(),
      itens: [{ cAtivSN: perfil.c_ativ_sn || "01", cClassTrib, ncm, baseCalculo }],
    }),
    { empresaId, usuarioId: user?.id ?? null, perfilId: perfil.id, teste: true },
  );
  if (r.situacao !== "ok") return { ok: false, mensagem: r.erro ?? "A calculadora não fez a conta." };
  if (!r.id) return { ok: false, mensagem: "A conta saiu, mas não deu para gravar o teste. Tente de novo." };
  return { ok: true, cbs: r.cbs, ibs: r.ibs, versaoApp: r.versaoApp, versaoBase: r.versaoBase };
}

export async function excluirPerfilFiscal(id: string) {
  await exigirAcesso("/fiscal");
  const supabase = await createClient();
  const { error } = await supabase.from("perfis_fiscais").delete().eq("id", id);
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath("/fiscal/perfis");
  return { ok: true };
}

export async function definirPerfilCategoria(categoriaId: string, perfilId: string | null) {
  await exigirAcesso("/fiscal");
  const supabase = await createClient();
  const { error } = await supabase.from("pdv_categorias").update({ perfil_fiscal_id: perfilId }).eq("id", categoriaId);
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath("/fiscal/perfis");
  return { ok: true };
}

export async function definirPerfilItem(itemId: string, perfilId: string | null) {
  await exigirAcesso("/fiscal");
  const supabase = await createClient();
  const { error } = await supabase.from("pdv_itens").update({ perfil_fiscal_id: perfilId }).eq("id", itemId);
  if (error) return { ok: false, mensagem: explicarErro(error) };
  revalidatePath("/fiscal/perfis");
  return { ok: true };
}
