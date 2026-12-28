"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { empresaAtualId } from "@/lib/empresa";
import { marcarPresencasDoPonto } from "@/lib/ponto-server";
import { numBR, parseAniversario } from "@/lib/equipe";
import { exigirAcesso } from "@/lib/permissoes-server";
import { definirHorarioPessoa } from "./ponto/horarios/actions";
import { createAdminClient } from "@/lib/supabase/admin";
import { explicarErro } from "@/lib/erro-amigavel";

function novoToken() {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
}

// Salva o colaborador e, junto, o perfil de folga dele (se marcado). Mantém o
// token (link pessoal) sincronizado entre colaborador e folga.
export async function salvarColaborador(formData: FormData) {
  await exigirAcesso("/colaboradores");
  const supabase = await createClient();
  const id = (formData.get("id") as string) || null;
  const nome = (formData.get("nome") as string)?.trim();
  if (!nome) return { erro: "Informe o nome." };
  const whatsapp = (formData.get("whatsapp") as string)?.trim() || null;
  const fazContagem = formData.get("faz_contagem") === "on";
  // Só existe no formulário quando faz contagem; sem a caixinha, continua cobrando.
  const cobraEntregas = formData.get("cobra_entregas_campo") ? formData.get("cobra_entregas") === "on" : true;
  const fazEtiquetas = formData.get("faz_etiquetas") === "on";
  const fazContas = formData.get("faz_contas") === "on";
  const fazGarcom = formData.get("faz_garcom") === "on";
  const fazCardapio = formData.get("faz_cardapio") === "on";
  const recebeAlertaCardapio = formData.get("recebe_alerta_cardapio") === "on";
  const fazCofre = formData.get("faz_cofre") === "on";
  const fazRecepcao = formData.get("faz_recepcao") === "on";
  const veAgenda = formData.get("ve_agenda") === "on";
  const checklistSetores = formData.getAll("checklist_setor").map(String).filter(Boolean);
  const temFolga = formData.get("tem_folga") === "on";

  // Quadro de funcionários (migration 0126)
  const turno = (formData.get("turno") as string) || "dia";
  const simNao = (k: string) => { const v = formData.get(k); return v === "sim" ? true : v === "nao" ? false : null; };
  const diasDe = (k: string) => formData.getAll(k).map(Number).filter((n) => n >= 0 && n <= 6);
  const quadro = {
    nascimento: parseAniversario((formData.get("nascimento") as string) ?? ""),
    // Admissão (migration 0253): antes dela o ponto não conta falta.
    admissao: /^\d{4}-\d{2}-\d{2}$/.test(String(formData.get("admissao") ?? "")) ? String(formData.get("admissao")) : null,
    turno,
    vinculo: (formData.get("vinc") as string) === "clt" ? "clt" : "freelance",
    vinculo_noite:
      turno === "ambos" ? ((formData.get("vinc_noite") as string) === "clt" ? "clt" : "freelance") : null,
    funcao: (formData.get("funcao_c") as string)?.trim() || null,
    salario_base: numBR(formData.get("salario_base")),
    valor_dia: numBR(formData.get("valor_dia")),
    valor_noite: numBR(formData.get("valor_noite")),
    valor_free: numBR(formData.get("valor_free")),
    recebe_10: formData.get("recebe_10") === "on",
    peso_10: numBR(formData.get("peso_10")) ?? 1,
    esporadico: formData.get("esporadico") === "on",
    filhos: simNao("filhos"),
    conjuge: simNao("conjuge"),
    uniforme_estilo: (formData.get("uniforme_estilo") as string)?.trim() || null,
    uniforme_qtd: numBR(formData.get("uniforme_qtd")),
    uniforme_tamanho: (formData.get("uniforme_tamanho") as string)?.trim() || null,
    dias_dia: diasDe("dias_dia"),
    dias_noite: diasDe("dias_noite"),
    // Ponto (migration 0221): quem bate no relógio tem a presença marcada pelas batidas.
    bate_ponto: formData.get("bate_ponto") === "on",
    cpf: (() => { const d = String(formData.get("cpf") ?? "").replace(/\D/g, ""); return d.length === 11 ? d : null; })(),
    // Chave Pix (0323): só mexe se o formulário mandou o campo.
    ...(formData.has("pix_chave")
      ? {
          pix_chave: String(formData.get("pix_chave") ?? "").trim().slice(0, 140) || null,
          pix_tipo: String(formData.get("pix_tipo") ?? "").trim().slice(0, 30) || null,
        }
      : {}),
  };

  let colaboradorId = id;
  let token: string | null = null;

  if (id) {
    const { error } = await supabase
      .from("colaboradores")
      .update({ nome, whatsapp, faz_contagem: fazContagem, cobra_entregas: cobraEntregas, faz_etiquetas: fazEtiquetas, faz_contas: fazContas, faz_garcom: fazGarcom, faz_cardapio: fazCardapio, recebe_alerta_cardapio: recebeAlertaCardapio, faz_cofre: fazCofre, faz_recepcao: fazRecepcao, ve_agenda: veAgenda, checklist_setores: checklistSetores, ...quadro })
      .eq("id", id);
    if (error) return { erro: `Não salvou: ${error.message}` };
    // O token não é lido pela sessão (SEC-04): pelo servidor, já com a permissão conferida.
    token = (await createAdminClient().from("colaboradores").select("token").eq("id", id).eq("empresa_id", (await empresaAtualId()) ?? "").maybeSingle()).data?.token ?? null;
    if (!token) {
      token = novoToken();
      await supabase.from("colaboradores").update({ token }).eq("id", id);
    }
  } else {
    token = novoToken();
    const { data, error } = await supabase
      .from("colaboradores")
      .insert({ nome, whatsapp, token, faz_contagem: fazContagem, cobra_entregas: cobraEntregas, faz_etiquetas: fazEtiquetas, faz_contas: fazContas, faz_garcom: fazGarcom, faz_cardapio: fazCardapio, recebe_alerta_cardapio: recebeAlertaCardapio, faz_cofre: fazCofre, faz_recepcao: fazRecepcao, ve_agenda: veAgenda, checklist_setores: checklistSetores, ...quadro })
      .select("id")
      .single();
    if (error) return { erro: `Não salvou: ${error.message}` };
    colaboradorId = data?.id ?? null;
  }
  if (!colaboradorId) return { erro: "Não salvou." };

  // Ponto: CPF novo no cadastro liga as batidas que chegaram antes sem pessoa
  // e, se ela bate ponto, marca a presença desses turnos.
  if (quadro.cpf) {
    const { data: soltas } = await supabase
      .from("ponto_batidas")
      .update({ colaborador_id: colaboradorId })
      .eq("cpf", quadro.cpf)
      .is("colaborador_id", null)
      .select("id, data, turno");
    // Presença pela regra única (só quem bate ponto, só a partir do início, turno pela entrada).
    const empresaId = await empresaAtualId();
    if (empresaId && soltas?.length) {
      await marcarPresencasDoPonto(empresaId, (soltas as { data: string }[]).map((x) => ({ colaboradorId: colaboradorId as string, data: String(x.data).slice(0, 10) })));
    }
  }

  // Horário de trabalho (migration 0255): trocou no cadastro = vale a partir da data escolhida.
  const horarioId = String(formData.get("horario_id") ?? "");
  const horarioDe = String(formData.get("horario_de") ?? "");
  if (quadro.bate_ponto && horarioId && /^\d{4}-\d{2}-\d{2}$/.test(horarioDe)) {
    const r = await definirHorarioPessoa(colaboradorId, horarioId, horarioDe);
    if (!r.ok) return { erro: `Salvou, mas o horário não: ${r.erro}` };
  }

  // perfil de folga
  const existente = (
    await supabase.from("folgas_funcionarios").select("id").eq("colaborador_id", colaboradorId).maybeSingle()
  ).data;

  if (temFolga) {
    const grupo = (formData.get("grupo") as string) || "almoco";
    const vinculo = (formData.get("vinculo") as string) || "Freelance";
    const funcao = (formData.get("funcao") as string)?.trim() || null;
    const dias = formData.getAll("dias").map((d) => Number(d)).filter((n) => n >= 0);
    const grupo2 = (formData.get("grupo2") as string) || null;
    const dias2 = grupo2 ? formData.getAll("dias2").map((d) => Number(d)).filter((n) => n >= 0) : null;
    const gerente = formData.get("gerente") === "on";

    const row = {
      nome, grupo, vinculo, funcao, dias, grupo2: grupo2 || null, dias2,
      gerente, ativo: true, colaborador_id: colaboradorId, token,
    };
    if (existente) {
      await supabase.from("folgas_funcionarios").update(row).eq("id", existente.id);
    } else {
      await supabase.from("folgas_funcionarios").insert(row);
    }
  } else if (existente) {
    // desmarcou folga: apenas desativa o perfil (mantém o histórico de pedidos).
    await supabase.from("folgas_funcionarios").update({ ativo: false }).eq("id", existente.id);
  }

  revalidatePath("/colaboradores");
  revalidatePath("/folgas");
  revalidatePath("/colaboradores/semana");
  return { ok: true, id: colaboradorId };
}

// (Re)gera o link pessoal e sincroniza com o perfil de folga.
export async function gerarTokenColaborador(formData: FormData) {
  await exigirAcesso("/colaboradores");
  const supabase = await createClient();
  const id = formData.get("id") as string;
  const token = novoToken();
  await supabase.from("colaboradores").update({ token }).eq("id", id);
  await supabase.from("folgas_funcionarios").update({ token }).eq("colaborador_id", id);
  revalidatePath("/colaboradores");
  revalidatePath("/folgas");
}

// Código de 6 números pro app Motelli Equipe: vale uma vez e por 7 dias
// (migration 0280, auditoria SEC-05). Gera um novo quando a pessoa vai instalar.
export async function gerarCodigoColaborador(formData: FormData) {
  await exigirAcesso("/colaboradores");
  const supabase = await createClient();
  const id = formData.get("id") as string;
  const { data: codigo } = await supabase.rpc("gerar_codigo_colaborador");
  if (typeof codigo === "string") {
    await supabase.from("colaboradores").update({ codigo, codigo_ate: new Date(Date.now() + 7 * 86400000).toISOString() }).eq("id", id);
  }
  revalidatePath("/colaboradores");
}

// Código pra ir junto na mensagem do WhatsApp: usa o que ainda vale mais de um
// dia; senão gera um novo na hora (o código vence em 7 dias e quase todos já
// tinham vencido quando o Rafael foi mandar pra equipe, 16/11).
export async function codigoParaMensagem(id: string): Promise<string | null> {
  await exigirAcesso("/colaboradores");
  const supabase = await createClient();
  // `codigo` não é legível pela sessão (grant por coluna): lê pelo admin, preso à empresa.
  const empresaId = await empresaAtualId();
  if (!empresaId) return null;
  const { data: c } = await createAdminClient()
    .from("colaboradores")
    .select("codigo, codigo_ate")
    .eq("id", id)
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (!c) return null;
  if (c.codigo && c.codigo_ate && new Date(c.codigo_ate).getTime() > Date.now() + 86400000) return c.codigo as string;
  const { data: codigo } = await supabase.rpc("gerar_codigo_colaborador");
  if (typeof codigo !== "string") return null;
  const { data: gravou, error } = await supabase
    .from("colaboradores")
    .update({ codigo, codigo_ate: new Date(Date.now() + 7 * 86400000).toISOString() })
    .eq("id", id)
    .select("id");
  if (error || !gravou?.length) return null;
  revalidatePath("/colaboradores");
  return codigo;
}

// Zera o PIN do colaborador (ele cria um novo no próximo acesso ao app).
export async function zerarPinColaborador(formData: FormData) {
  await exigirAcesso("/colaboradores");
  const supabase = await createClient();
  const id = formData.get("id") as string;
  await supabase.from("colaboradores").update({ pin: null }).eq("id", id);
  revalidatePath("/colaboradores");
}

// Desligar (demitido, pediu a conta, parou de trabalhar): fica no cadastro com
// data e motivo, sai das listas e PERDE O ACESSO AO APP na hora — o link
// pessoal (token) e o PIN são apagados, então nenhum atalho salvo no celular
// abre mais (o app e todas as telas conferem token + ativo no servidor).
export async function desligarColaborador(id: string, motivo: string, data: string, motivoId?: string) {
  await exigirAcesso("/colaboradores");
  const mot = (motivo || "").trim();
  if (mot.length < 3) return { ok: false as const, mensagem: "Escreva o motivo do desligamento." };
  const dt = /^\d{4}-\d{2}-\d{2}$/.test(data) ? data : new Date(Date.now() - 3 * 3600 * 1000).toISOString().slice(0, 10);
  const supabase = await createClient();
  const { error } = await supabase
    .from("colaboradores")
    .update({ ativo: false, desligado_em: dt, desligado_motivo: mot, token: null, pin: null, ...(motivoId && /^[0-9a-f-]{36}$/i.test(motivoId) ? { motivo_demissao_id: motivoId } : {}) })
    .eq("id", id);
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  await supabase.from("folgas_funcionarios").update({ ativo: false }).eq("colaborador_id", id);
  revalidatePath("/colaboradores");
  revalidatePath("/folgas");
  return { ok: true as const };
}

// Voltou a trabalhar: reativa o cadastro. O link do app é gerado de novo
// ("Gerar link") e a pessoa cria um PIN novo.
export async function reativarColaborador(formData: FormData) {
  await exigirAcesso("/colaboradores");
  const supabase = await createClient();
  const id = formData.get("id") as string;
  await supabase.from("colaboradores").update({ ativo: true, desligado_em: null, desligado_motivo: null }).eq("id", id);
  revalidatePath("/colaboradores");
}

// ---------- Garçom avulso (migration 0249) ----------
// Link da noite: quem abre digita o nome e entra no app do garçom até o fim
// do link, sem cadastro. Um link ativo por vez.
export async function linkGarcomAvulso() {
  await exigirAcesso("/colaboradores");
  const supabase = await createClient();
  const { data } = await supabase
    .from("garcom_convites")
    .select("token, valido_ate")
    .eq("ativo", true)
    .gt("valido_ate", new Date().toISOString())
    .order("criado_em", { ascending: false })
    .limit(1)
    .maybeSingle();
  return (data as { token: string; valido_ate: string } | null) ?? null;
}

export async function gerarLinkGarcomAvulso() {
  await exigirAcesso("/colaboradores");
  const supabase = await createClient();
  const { fimDaNoite, tokenConvite } = await import("@/lib/garcom-avulso");
  await supabase.from("garcom_convites").update({ ativo: false }).eq("ativo", true);
  const { data: { user } } = await supabase.auth.getUser();
  const linha = { token: tokenConvite(), valido_ate: fimDaNoite(), criado_por: user?.id ?? null };
  const { error } = await supabase.from("garcom_convites").insert(linha);
  if (error) return { ok: false as const, mensagem: explicarErro(error) };
  return { ok: true as const, token: linha.token, valido_ate: linha.valido_ate };
}

// Encerra o link e tira na hora quem entrou por ele.
export async function encerrarLinkGarcomAvulso() {
  await exigirAcesso("/colaboradores");
  const supabase = await createClient();
  const agora = new Date().toISOString();
  await supabase.from("garcom_convites").update({ ativo: false }).eq("ativo", true);
  await supabase.from("colaboradores").update({ garcom_ate: agora }).gt("garcom_ate", agora);
  revalidatePath("/colaboradores");
  return { ok: true as const };
}
