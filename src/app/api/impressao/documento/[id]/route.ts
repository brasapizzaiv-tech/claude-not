import { createAdminClient } from "@/lib/supabase/admin";
import { gerarViaEntregaPdf } from "@/lib/entrega-via-pdf";
import { FORMA_IFOOD } from "@/lib/ifood/pedido";
import { lerPartes } from "@/lib/pagamento-dividido";
import { empresaDoAgente } from "@/lib/impressao-agente";
import { gerarEtiquetaPdf, type EtiquetaConfig } from "@/lib/etiqueta-pdf";
import { gerarComandaPdf, type ComandaConfig, type ComandaPdfDados } from "@/lib/comanda-pdf";
import { gerarComandaEscPos } from "@/lib/comanda-escpos";
import { gerarTestePdf } from "@/lib/teste-pdf";
import { gerarMarmitaPdf } from "@/lib/marmita-pdf";
import { gerarFechamentoPdf } from "@/lib/fechamento-pdf";
import { gerarComprovanteTefPdf } from "@/lib/tef-comprovante-pdf";
import { gerarComprovanteTefEscPos } from "@/lib/tef-comprovante-escpos";
import { baixarXmlNfce, type FocusAmbiente } from "@/lib/fiscal/focus";
import { gerarNfceCupomPdf } from "@/lib/nfce-cupom-pdf";
import { gerarNfceCupomEscPos } from "@/lib/nfce-cupom-escpos";
import { servicoForaDaNota, type ItemCoberto } from "@/lib/fiscal/recebimento-nota";
import { gerarValeEscPos, gerarValePdf } from "@/lib/vale-cupom";
import { qrDaEntrega } from "@/lib/qr-pdf";
import { rotuloMolho } from "@/lib/rodizio";
import { juntarNoPapel } from "@/lib/comanda-tela";

export const runtime = "nodejs";

// Papel de 80 mm imprime ~72 mm; o de 58 mm imprime ~48 mm. Gerar o documento
// já nessa medida deixa a impressão 1:1 (sem o "encolhe pra caber", que borrava
// as letras, partia a impressão e deixava um vão em branco no topo).
function larguraUtil(paperMm: number) {
  return paperMm <= 60 ? 48 : 72;
}

// Logo da Brasa pro cabeçalho do cupom da nota. Buscada no próprio site (o
// arquivo mora em public/) e guardada em memória entre as chamadas.
let logoBuf: Buffer | null = null;
async function logoDaBrasa(baseUrl: string): Promise<Buffer | null> {
  if (logoBuf) return logoBuf;
  try {
    const r = await fetch(`${baseUrl}/logo-brasa.png`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    logoBuf = Buffer.from(await r.arrayBuffer());
    return logoBuf;
  } catch {
    return null;
  }
}

// Gera o PDF de um item da fila (etiqueta ou comanda) para o agente imprimir.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const empresaId = await empresaDoAgente(req);
  if (!empresaId) return new Response("nao autorizado", { status: 401 });
  const { id } = await params;
  const admin = createAdminClient();
  const baseUrl = new URL(req.url).origin;
  const formato = new URL(req.url).searchParams.get("formato") ?? "pdf";

  const { data: job } = await admin
    .from("impressao_fila")
    .select("tipo, ref_id, impressora_id")
    .eq("id", id)
    .eq("empresa_id", empresaId)
    .maybeSingle();
  if (!job) return new Response("nao encontrado", { status: 404 });

  let pdf: Buffer;

  if (job.tipo === "etiqueta") {
    const [{ data }, { data: imp }] = await Promise.all([
      admin
        .from("etiquetas")
        .select("id, numero, produto_nome, colaborador_nome, manipulado_em, validade, conservacao, quantidade, unidade, tipo, categoria_nome, marca, lote, validade_original, sif, texto")
        .eq("id", job.ref_id)
        .maybeSingle(),
      job.impressora_id
        ? admin.from("impressoras").select("etiqueta_config").eq("id", job.impressora_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    if (!data) return new Response("etiqueta nao encontrada", { status: 404 });
    pdf = await gerarEtiquetaPdf(
      {
        id: data.id as string,
        numero: data.numero as number,
        produto: data.produto_nome as string,
        colaborador: (data.colaborador_nome as string) ?? null,
        manipuladoEm: data.manipulado_em as string,
        validade: (data.validade as string) ?? null,
        conservacao: (data.conservacao as string) ?? null,
        quantidade: (data.quantidade as number) ?? null,
        unidade: (data.unidade as string) ?? null,
        tipo: (data.tipo as string) ?? null,
        categoria: (data.categoria_nome as string) ?? null,
        marca: (data.marca as string) ?? null,
        lote: (data.lote as string) ?? null,
        validadeOriginal: (data.validade_original as string) ?? null,
        sif: (data.sif as string) ?? null,
        texto: (data.texto as string) ?? null,
      },
      baseUrl,
      ((imp as { etiqueta_config?: EtiquetaConfig | null } | null)?.etiqueta_config) ?? null,
    );
  } else if (job.tipo === "marmita") {
    // Etiqueta da marmita do convênio (Kern), no formato da impressora de etiquetas.
    const [{ data: ped }, { data: imp }, { data: cfgRows }] = await Promise.all([
      admin.from("mkt_pedidos").select("data, filial, numero, cliente, matricula, pratos, proteina, salada").eq("id", job.ref_id).maybeSingle(),
      job.impressora_id
        ? admin.from("impressoras").select("etiqueta_config").eq("id", job.impressora_id).maybeSingle()
        : Promise.resolve({ data: null }),
      admin.from("mkt_config").select("chave, valor").eq("empresa_id", empresaId).in("chave", ["nomeConvenio", "horaEntrega"]),
    ]);
    if (!ped) return new Response("pedido nao encontrado", { status: 404 });
    const cfg = Object.fromEntries((((cfgRows as { chave: string; valor: string }[]) ?? [])).map((r) => [r.chave, r.valor]));
    let pratos: string[] = [];
    try { const a = JSON.parse((ped.pratos as string) || "[]"); pratos = Array.isArray(a) ? a.map(String) : []; } catch {}
    const sal = ped.salada as string | null;
    pdf = await gerarMarmitaPdf(
      {
        convenio: cfg.nomeConvenio || "Kern",
        data: ped.data as string,
        horaEntrega: cfg.horaEntrega || null,
        filial: ped.filial as string,
        numero: (ped.numero as number | null) ?? null,
        cliente: ped.cliente as string,
        matricula: (ped.matricula as string) || null,
        pratos,
        proteina: (ped.proteina as string) || null,
        salada: sal && sal !== "0" ? sal : null,
      },
      ((imp as { etiqueta_config?: EtiquetaConfig | null } | null)?.etiqueta_config) ?? null,
    );
  } else if (job.tipo === "teste_etiqueta") {
    // Etiqueta de exemplo com moldura na borda, no formato desta impressora.
    const { data: imp } = await admin.from("impressoras").select("etiqueta_config").eq("id", job.ref_id).maybeSingle();
    pdf = await gerarEtiquetaPdf(
      {
        id: "00000000-0000-0000-0000-000000000000",
        numero: 0,
        produto: "Etiqueta de teste",
        colaborador: "Calibração",
        manipuladoEm: new Date().toISOString(),
        validade: new Date(Date.now() + 3 * 86400000).toISOString().slice(0, 10),
        conservacao: "resfriado",
        quantidade: 1,
        unidade: "un",
        tipo: "manipulacao",
        categoria: "Teste",
      },
      baseUrl,
      ((imp as { etiqueta_config?: EtiquetaConfig | null } | null)?.etiqueta_config) ?? null,
      { moldura: true },
    );
  } else if (job.tipo === "nfce") {
    // Cupom da NFC-e montado por nós a partir do XML autorizado (ref_id =
    // nfce_emitidas.id). O "DANFE" do Focus para NFC-e é uma PÁGINA HTML — o
    // agente salvava como .pdf e a impressora não abria, e o cupom ficava preso
    // na fila tentando pra sempre.
    const [{ data: nota }, { data: impN }] = await Promise.all([
      admin.from("nfce_emitidas").select("url_danfe, url_xml, ambiente, valor, recebimento_id").eq("id", job.ref_id).maybeSingle(),
      job.impressora_id
        ? admin.from("impressoras").select("comanda_config").eq("id", job.impressora_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    const origem = (nota?.url_xml as string) || (nota?.url_danfe as string) || "";
    if (!origem) return new Response("nota sem XML", { status: 404 });
    const { data: cfgRows } = await admin.from("config_fiscal").select("chave, valor").eq("empresa_id", empresaId).in("chave", ["emissor_token"]);
    const token = (cfgRows ?? []).find((r) => r.chave === "emissor_token")?.valor ?? "";
    const xml = await baixarXmlNfce({ token, ambiente: (nota?.ambiente as FocusAmbiente) || "producao" }, origem);
    if (!xml) return new Response("nao consegui baixar o XML da nota", { status: 502 });
    const largN = ((impN as { comanda_config?: { largura?: number } | null } | null)?.comanda_config?.largura) ?? 80;
    // Os 10% não entram na nota: o cupom mostra à parte o serviço e o total pago.
    const [{ data: receb }, { data: cfgServico }] = nota?.recebimento_id
      ? await Promise.all([
          admin.from("pdv_recebimentos").select("valor, itens").eq("empresa_id", empresaId).eq("id", nota.recebimento_id as string).maybeSingle(),
          admin.from("pdv_config").select("valor").eq("empresa_id", empresaId).eq("chave", "servico_percent").maybeSingle(),
        ])
      : [{ data: null }, { data: null }];
    const servico = receb
      ? servicoForaDaNota(Number(receb.valor), Number(nota?.valor), (receb.itens as ItemCoberto[] | null) ?? [], Number(cfgServico?.valor ?? 0))
      : null;
    if (formato === "escpos") {
      // Bytes crus pra térmica (agente 1.1.4+): 48 colunas no papel de 80 mm, 32 no de 58 mm.
      const bytes = gerarNfceCupomEscPos(xml, larguraUtil(largN) <= 48 ? 32 : 48, await logoDaBrasa(baseUrl), servico);
      return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
    }
    pdf = await gerarNfceCupomPdf(xml, larguraUtil(largN), await logoDaBrasa(baseUrl), servico);
  } else if (job.tipo === "tef") {
    // Comprovante do cartão: as linhas vieram do gerenciador de TEF (via cliente).
    const [{ data: tr }, { data: impT }] = await Promise.all([
      admin.from("tef_transacoes").select("via_cliente, via_loja, rede, bandeira, nsu, valor, criado_em, comanda_ids").eq("id", job.ref_id).maybeSingle(),
      job.impressora_id
        ? admin.from("impressoras").select("comanda_config").eq("id", job.impressora_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    if (!tr) return new Response("transacao nao encontrada", { status: 404 });
    const linhas = ((tr.via_cliente as string[] | null)?.length ? tr.via_cliente : tr.via_loja) as string[] | null;
    if (!linhas || linhas.length === 0) return new Response("sem comprovante", { status: 404 });
    const quando = new Date(tr.criado_em as string).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
    const largT = larguraUtil(((impT as { comanda_config?: { largura?: number } | null } | null)?.comanda_config?.largura) ?? 80);
    const comprovante = { titulo: "VIA DO CLIENTE", linhas, rodape: `NSU ${tr.nsu ?? "—"} · ${quando}` };
    if (formato === "escpos") {
      // Bytes crus pra térmica (agente 1.1.4+): o PDF saía cinza pelo driver (08/10/2026).
      const bytes = gerarComprovanteTefEscPos(comprovante, largT <= 48 ? 32 : 48);
      return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
    }
    pdf = await gerarComprovanteTefPdf(comprovante, largT);
  } else if (job.tipo === "vale") {
    // Vale-presente (ref_id = vales_presente.id), pra entregar em mãos.
    const [{ data: v }, { data: impV }] = await Promise.all([
      admin.from("vales_presente").select("codigo, valor, saldo, para_nome, de_nome, mensagem, validade, item, usado_em, nome_em_branco").eq("id", job.ref_id).eq("empresa_id", empresaId).maybeSingle(),
      job.impressora_id
        ? admin.from("impressoras").select("comanda_config").eq("id", job.impressora_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    if (!v) return new Response("vale nao encontrado", { status: 404 });
    const vale = {
      codigo: v.codigo as string,
      valor: Number(v.valor),
      saldo: Number(v.saldo),
      para: (v.para_nome as string) || null,
      de: (v.de_nome as string) || null,
      mensagem: (v.mensagem as string) || null,
      validade: v.validade as string,
      item: (v.item as string) || null,
      usado: !!v.usado_em,
      nomeEmBranco: v.nome_em_branco === true,
    };
    const largV = larguraUtil(((impV as { comanda_config?: { largura?: number } | null } | null)?.comanda_config?.largura) ?? 80);
    if (formato === "escpos") {
      const bytes = gerarValeEscPos(vale, largV <= 48 ? 32 : 48, await logoDaBrasa(baseUrl));
      return new Response(new Uint8Array(bytes), { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
    }
    pdf = await gerarValePdf(vale, largV, await logoDaBrasa(baseUrl));
  } else if (job.tipo === "fechamento") {
    // Cupom do fechamento de caixa (ref_id = pdv_caixas.id).
    const [{ data: cx }, { data: imp }, { data: cfgRows }] = await Promise.all([
      admin
        .from("pdv_caixas")
        .select("nome, saldo_inicial, aberto_em, fechado_em, dinheiro_contado, dinheiro_esperado, quebra, resumo, obs")
        .eq("id", job.ref_id)
        .maybeSingle(),
      job.impressora_id
        ? admin.from("impressoras").select("comanda_config").eq("id", job.impressora_id).maybeSingle()
        : Promise.resolve({ data: null }),
      admin.from("pdv_config").select("valor").eq("empresa_id", empresaId).eq("chave", "nome_restaurante").maybeSingle(),
    ]);
    if (!cx) return new Response("caixa nao encontrado", { status: 404 });
    const r = (cx.resumo ?? {}) as {
      saldoInicial?: number;
      vendasPorForma?: Record<string, number>;
      totalVendas?: number;
      suprimentos?: number;
      sangrias?: number;
      operador?: string | null;
    };
    const largura = larguraUtil(((imp as { comanda_config?: { largura?: number } | null } | null)?.comanda_config?.largura) ?? 80);
    pdf = await gerarFechamentoPdf(
      {
        nome: ((cfgRows as { valor?: string } | null)?.valor) || "Brasa",
        caixaNome: (cx.nome as string) ?? null,
        abertoEm: (cx.aberto_em as string) ?? null,
        fechadoEm: (cx.fechado_em as string) ?? null,
        operador: r.operador ?? null,
        saldoInicial: Number(r.saldoInicial ?? cx.saldo_inicial ?? 0),
        vendasPorForma: Object.entries(r.vendasPorForma ?? {}).map(([f, v]) => [f, Number(v)] as [string, number]),
        totalVendas: Number(r.totalVendas ?? 0),
        suprimentos: Number(r.suprimentos ?? 0),
        sangrias: Number(r.sangrias ?? 0),
        esperado: Number(cx.dinheiro_esperado ?? 0),
        contado: Number(cx.dinheiro_contado ?? 0),
        quebra: Number(cx.quebra ?? 0),
        obs: (cx.obs as string) ?? null,
      },
      largura,
    );
  } else if (job.tipo === "rodizio") {
    // Massa do rodízio (ref_id = pedidos_rodizio.id): o mesmo papel da comanda
    // da cozinha, com a mesa no lugar do número.
    const [{ data: pr }, { data: impR }] = await Promise.all([
      admin.from("pedidos_rodizio").select("mesa, sabor, molho, quantidade, observacao, garcom, status, criado_em").eq("id", job.ref_id).eq("empresa_id", empresaId).maybeSingle(),
      job.impressora_id
        ? admin.from("impressoras").select("nome, comanda_config").eq("id", job.impressora_id).maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
    if (!pr) return new Response("pedido do rodizio nao encontrado", { status: 404 });
    const m = pr as { mesa: number; sabor: string; molho: string | null; quantidade: number | null; observacao: string | null; garcom: string | null; status: string; criado_em: string };
    const cfgR = ((impR as { comanda_config?: ComandaConfig | null } | null)?.comanda_config) ?? null;
    const dadosR: ComandaPdfDados = {
      via: ((impR as { nome?: string } | null)?.nome) ?? null,
      mesa: "MASSA DO RODÍZIO",
      numero: m.mesa,
      rotuloNumero: "MESA",
      hora: new Date(m.criado_em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" }),
      garcom: m.garcom,
      observacao: null,
      itens: [{
        qtd: Math.max(1, Number(m.quantidade ?? 1)),
        descricao: [m.sabor.trim(), m.molho ? `» ${rotuloMolho(m.molho)}` : "", m.observacao ? `Obs: ${m.observacao.trim()}` : ""].filter(Boolean).join("\n"),
      }],
      // Cancelada pelo garçom depois de o papel sair: este avisa a cozinha.
      destaque: m.status === "cancelado" ? "CANCELADA\nNÃO FAZER" : null,
    };
    if (formato === "escpos") {
      return new Response(new Uint8Array(gerarComandaEscPos(dadosR, cfgR)), { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
    }
    pdf = await gerarComandaPdf(dadosR, cfgR);
  } else if (job.tipo === "teste") {
    const { data: imp } = await admin.from("impressoras").select("nome, comanda_config").eq("id", job.ref_id).maybeSingle();
    const largura = ((imp?.comanda_config as { largura?: number } | null)?.largura) ?? 80;
    pdf = await gerarTestePdf((imp?.nome as string) ?? "Impressora", largura);
  } else {
    // comanda: itens de um lançamento (ref_id = lancamento_id), filtrados pela
    // via (categorias) da impressora.
    const { data: itensRaw } = await admin
      .from("pdv_comanda_itens")
      .select("descricao, qtd, preco_unit, comanda_id, criado_por, criado_colab_id, criado_em, item_id, pdv_itens(categoria)")
      .eq("lancamento_id", job.ref_id)
      .order("criado_em");
    const itens = (itensRaw as unknown as {
      descricao: string; qtd: number; preco_unit: number | null; comanda_id: string; criado_por: string | null; criado_colab_id: string | null; criado_em: string; item_id: string | null;
      pdv_itens: { categoria: string | null } | { categoria: string | null }[] | null;
    }[]) ?? [];
    const catDe = (it: (typeof itens)[number]) => {
      const p = Array.isArray(it.pdv_itens) ? it.pdv_itens[0] : it.pdv_itens;
      return p?.categoria ?? undefined;
    };
    if (itens.length === 0) return new Response("comanda vazia", { status: 404 });

    const { data: imp } = job.impressora_id
      ? await admin.from("impressoras").select("nome, comanda_produtos, comanda_config, recebe_pizzas, recebe_nfce, recebe_comandas").eq("id", job.impressora_id).maybeSingle()
      : { data: null as { nome: string; comanda_produtos: string[] | null; comanda_config: Record<string, unknown> | null; recebe_pizzas: boolean | null; recebe_nfce: boolean | null } | null };
    // Impressora do CAIXA (a da NFC-e) + pedido de delivery = via de entrega
    // (cliente, endereço, valores, pagamento e o QR do motoboy).
    // Só a do caixa que NÃO recebe comandas (a mesma regra de quem entra na
    // fila, delivery-core). Marcada pras duas, a comanda da cozinha saía
    // trocada pela via (ou nem saía, no salão) — revisão 29/11/2026.
    const impX = imp as { recebe_nfce?: boolean | null; recebe_comandas?: boolean | null } | null;
    if (impX?.recebe_nfce && !impX?.recebe_comandas) {
      // A via de entrega só existe em PDF: recusa o ESC/POS e o agente cai pro PDF.
      if (formato === "escpos") return new Response("via de entrega só em PDF", { status: 404 });
      const { data: ped } = await admin
        .from("delivery_pedidos")
        .select("id, tipo, numero_turno, agendado_para, criado_em, origem, nome, telefone, logradouro, numero, complemento, bairro, cidade, referencia, taxa_entrega, desconto, desconto_motivo, forma_pagamento, troco_para, pago, observacao, alterado_em, pagamentos, pagamento_codigo, empresa_id, ifood_numero, ifood")
        .eq("comanda_id", itens[0].comanda_id)
        .maybeSingle();
      if (!ped) return new Response("sem pedido de delivery", { status: 404 });
      const pd = ped as Record<string, unknown> & { id: string; tipo: string };
      // Cupom com código (ex.: Juntos Sicredi) que o cliente passou no app:
      // acha qual parte do pagamento é o cupom (a forma que "pede código").
      let cupomVia: { forma: string; codigo: string } | null = null;
      const codigoCupom = String(pd.pagamento_codigo ?? "").trim();
      if (codigoCupom) {
        const { data: fcs } = await admin.from("formas_pagamento").select("nome, pede_codigo").eq("empresa_id", pd.empresa_id as string);
        const comCodigo = ((fcs as { nome: string; pede_codigo: string | null }[] | null) ?? []).filter((x) => (x.pede_codigo ?? "").trim()).map((x) => x.nome);
        const nomes = [...(lerPartes(pd.pagamentos) ?? []).map((x) => x.forma), String(pd.forma_pagamento ?? "")];
        const formaCupom = nomes.find((n) => comCodigo.includes(n));
        if (formaCupom) cupomVia = { forma: formaCupom, codigo: codigoCupom };
      }
      const hhmm = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
      const dd = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      const end = [[pd.logradouro, pd.numero].filter(Boolean).join(", "), pd.complemento, pd.bairro, pd.cidade].filter(Boolean).join(" - ");
      const ORIG: Record<string, string> = { app: "App", whatsapp: "WhatsApp", instagram: "Instagram", telefone: "Telefone", balcao: "Balcão", convenio: "Convênio" };
      const largE = (((imp?.comanda_config as { largura?: number } | null)?.largura) ?? 80);
      const coletaIfood = (pd.ifood as { codigoColeta?: string | null } | null)?.codigoColeta ?? null;
      pdf = await gerarViaEntregaPdf({
        numero: (pd.numero_turno as number | null) ?? null,
        tipo: pd.tipo === "retirada" ? "retirada" : "entrega",
        agendadoPara: pd.agendado_para ? hhmm(pd.agendado_para as string) : null,
        alterado: pd.alterado_em ? hhmm(pd.alterado_em as string) : null,
        partes: lerPartes(pd.pagamentos),
        cupom: cupomVia,
        // iFood: o que foi pago pelo app dele não se cobra na porta.
        // Pedido do iFood em dinheiro/cartão na entrega NÃO leva a marca (senão
        // a via sairia sem o valor a cobrar e sem o troco).
        pagoNoApp: pd.origem === "ifood" && [String(pd.forma_pagamento ?? ""), ...(lerPartes(pd.pagamentos) ?? []).map((x) => x.forma)].includes(FORMA_IFOOD) ? { forma: FORMA_IFOOD } : null,
        pedidoEm: dd(pd.criado_em as string),
        origem: pd.origem === "ifood"
          ? [`iFood nº ${pd.ifood_numero ?? "?"}`, coletaIfood ? `código de coleta ${coletaIfood}` : ""].filter(Boolean).join(" · ")
          : ORIG[pd.origem as string] ?? String(pd.origem ?? ""),
        nome: String(pd.nome ?? ""),
        telefone: (pd.telefone as string) || null,
        endereco: pd.tipo === "entrega" ? end || null : null,
        referencia: (pd.referencia as string) || null,
        itens: itens.map((i) => ({ qtd: Number(i.qtd), descricao: i.descricao, preco: Number(i.preco_unit ?? 0) })),
        taxa: Number(pd.taxa_entrega ?? 0),
        desconto: Number(pd.desconto ?? 0),
        descontoMotivo: (pd.desconto_motivo as string) || null,
        forma: (pd.forma_pagamento as string) || null,
        trocoPara: pd.troco_para != null ? Number(pd.troco_para) : null,
        pago: !!pd.pago,
        observacao: (pd.observacao as string) || null,
        qr: pd.tipo === "entrega" ? qrDaEntrega(pd.id as string) : null,
      }, larguraUtil(largE));
      return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store" } });
    }
    const prods = (imp?.comanda_produtos as string[] | null) ?? null;
    const pizzas = !!(imp as { recebe_pizzas?: boolean | null } | null)?.recebe_pizzas;
    const config = (imp?.comanda_config as ComandaConfig | null) ?? null;
    // Via por produto: item da lista OU pizza montada (item_id nulo) se a impressora recebe pizzas.
    const filtrados = prods === null
      ? itens
      : itens.filter((it) => (it.item_id !== null && prods.includes(it.item_id)) || (it.item_id === null && pizzas));
    if (filtrados.length === 0) return new Response("sem itens para esta via", { status: 404 });

    const primeiro = itens[0];
    // Pedido de delivery (entrega): QR com o id do pedido pro app do motoboy.
    const { data: dp } = await admin.from("delivery_pedidos").select("id, tipo, numero_turno, agendado_para, previsao_em, alterado_em, pdv_comandas(numero)").eq("comanda_id", primeiro.comanda_id).maybeSingle();
    const entrega = dp && (dp as { tipo: string }).tipo === "entrega" ? (dp as { id: string }) : null;
    const [{ data: com }, { data: prof }] = await Promise.all([
      admin.from("pdv_comandas").select("numero, mesa").eq("id", primeiro.comanda_id).maybeSingle(),
      primeiro.criado_por
        ? admin.from("profiles").select("nome").eq("id", primeiro.criado_por).maybeSingle()
        : primeiro.criado_colab_id
          ? admin.from("colaboradores").select("nome").eq("id", primeiro.criado_colab_id).maybeSingle()
          : Promise.resolve({ data: null as { nome: string } | null }),
    ]);
    const hora = new Date(primeiro.criado_em).toLocaleTimeString("pt-BR", {
      timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit",
    });
    const dados: ComandaPdfDados = {
        via: (imp?.nome as string) ?? null,
        mesa: (com?.mesa as string) || "Balcão",
        // Delivery sai com o nº do turno (o mesmo do painel e do cliente).
        numero: ((dp as { numero_turno?: number | null } | null)?.numero_turno ?? (com?.numero as number)) ?? null,
        rotuloNumero: dp ? "PEDIDO" : "COMANDA",
        hora,
        garcom: (prof?.nome as string) ?? null,
        observacao: null,
        // Comanda do salão: cada toque na tela é uma linha, e no papel os iguais
        // saem somados ("3 Batata frita"). O delivery continua linha por linha.
        itens: (dp ? filtrados : juntarNoPapel(filtrados)).map((i) => ({ qtd: Number(i.qtd), descricao: i.descricao, preco: i.preco_unit != null ? Number(i.preco_unit) : undefined, categoria: catDe(i) })),
        // O QR do motoboy saiu da cozinha (27/11/2026): vai na via de entrega do caixa.
        qr: entrega && (config as { qrEntrega?: boolean } | null)?.qrEntrega ? qrDaEntrega(entrega.id as string) : null,
        // Horário em destaque: agendado (ou a previsão) — a cozinha sabe a ordem.
        destaque: (() => {
          const p = dp as { tipo?: string; agendado_para?: string | null; previsao_em?: string | null; alterado_em?: string | null } | null;
          const alvo = p?.agendado_para ?? p?.previsao_em ?? null;
          const hh = (iso: string) => new Date(iso).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" });
          // Pedido editado depois de lançado: a cozinha sabe que este papel substitui o outro.
          const alterado = p?.alterado_em ? `PEDIDO ALTERADO ÀS ${hh(p.alterado_em)}\nVALE ESTE PAPEL\n` : "";
          if (!p || !alvo) return alterado ? alterado.trim() : null;
          const h = hh(alvo);
          // AGENDADO × PRA AGORA escrito por extenso: só o horário confundia a
          // cozinha (pedido do Rafael, 27/11/2026).
          if (p.agendado_para) return `${alterado}AGENDADO\n${p.tipo === "retirada" ? "RETIRA ÀS" : "ENTREGA ÀS"} ${h}`;
          return `${alterado}PRA AGORA\nPREVISÃO ${h}`;
        })(),
        qrRotulo: entrega ? `ENTREGA #${(dp as { numero_turno?: number | null } | null)?.numero_turno ?? (com?.numero as number) ?? ""} — motoboy: leia no app pra pegar` : null,
    };
    // Cozinha em ESC/POS: tira única do tamanho que for (o PDF era cortado no
    // limite de folha do driver em pedido grande — 05/12/2026).
    if (formato === "escpos") {
      return new Response(new Uint8Array(gerarComandaEscPos(dados, config)), { headers: { "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
    }
    pdf = await gerarComandaPdf(dados, config);
  }

  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Cache-Control": "no-store" },
  });
}
