import { type NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { buscarTodas } from "@/lib/supabase/todas";
import { getCfg } from "@/lib/marmitas-cfg";
import {
  addDias, agoraBR, bloqueado, diaSemana, fmtDia, itensForaDoCardapio, janelaPedido, limpaLista, parseLista,
  resolveCardapioHoje, segundaDe, semanaPara, temCardapio, todosBloqueios, type Cfg,
} from "@/lib/marmitas-regras";
import { extrasPublico, rotaPesquisa } from "@/lib/kern-publico";
import { cardapiosExtra, podeLancarDoKern, rotaAdmin, salvarCardapios } from "@/lib/kern-admin";
import { acessoDoKern, acessoDoPainel, entrarNoKern, lerUsos, marcarUso, PERMISSOES, sairDoKern, type AcessoKern } from "@/lib/kern-acesso";
import { gerarSenha, hashSenha, senhaBate, senhaEmTexto, impressao } from "@/lib/marmitas-senha";
import { problemaDaSenha } from "@/lib/kern-senha";
import { registrarErro } from "@/lib/saude";

// Sistema de Marmitas portado do Worker Cloudflare para Next.js + Supabase.
// Mantém o mesmo contrato de API e a mesma autenticação (cabeçalho X-Senha).

type Db = ReturnType<typeof createAdminClient>;

const MAX_PRATOS = 4;

const json = (o: unknown, s = 200) => NextResponse.json(o, { status: s });
const erro = (m: string, s = 400) => NextResponse.json({ erro: m }, { status: s });

function normSalada(v: unknown) { if (v == null) return ""; if (typeof v === "string") return v && v !== "0" ? v : ""; if (v === 1 || v === true) return "Salada"; return ""; }
function novoId() { return crypto.randomUUID().replace(/-/g, "").slice(0, 10); }

async function setCfg(db: Db, chave: string, valor: unknown) {
  const { error } = await db.from("mkt_config").upsert({ chave, valor: String(valor) });
  if (error) throw new Error(error.message);
}
function configPublica(cfg: Cfg) {
  return { nomeConvenio: cfg.nomeConvenio, horaLimite: cfg.horaLimite, horaAbertura: cfg.horaAbertura, horaEntrega: cfg.horaEntrega, bloquearAposLimite: cfg.bloquearAposLimite, filiais: cfg.filiais, precisaLogin: cfg.usuarios.length > 0 };
}
// ----- Senha e tentativas (auditoria SEC-06) -----
// A contagem mora no banco (mkt_login_erro / mkt_login_travado, migration
// 0289): uma linha só, à prova de tentativas ao mesmo tempo. 5 erros do mesmo
// endereço ou 50 somados em 15 min travam por 15 min. Acertar não zera.
function ipDe(req: NextRequest) {
  return (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("x-real-ip") || "sem-ip";
}
async function travado(db: Db, ip: string): Promise<boolean> {
  const { data } = await db.rpc("mkt_login_travado", { p_ip: ip });
  return !!data;
}
async function contarErro(db: Db, ip: string) {
  await db.rpc("mkt_login_erro", { p_ip: ip });
}

// Senha já conferida nesta instância (não roda o scrypt a cada chamada). Vale
// só enquanto o hash guardado do usuário for o mesmo: senha trocada em outra
// instância invalida sozinha.
const conferidas = new Map<string, { id: string; hash: string; ate: number }>();

function daMemoria(cfg: Cfg, senha: string) {
  const c = conferidas.get(impressao(senha));
  if (!c || c.ate < Date.now()) return null;
  const u = cfg.usuarios.find((x) => x.id === c.id);
  return u && u.senha === c.hash ? u : null;
}

/** Confere a senha. Senha antiga em texto vira hash no primeiro acerto. */
async function usuarioDaSenha(db: Db, cfg: Cfg, senha: string) {
  if (!senha) return null;
  const lembrado = daMemoria(cfg, senha);
  if (lembrado) return lembrado;
  const u = cfg.usuarios.find((x) => senhaBate(x.senha, senha));
  if (!u) return null;
  let hash = u.senha;
  if (senhaEmTexto(u.senha)) {
    // Relê a lista na hora de gravar e troca só esta senha, e só se ela
    // continua a mesma: não atropela um usuário salvo ao mesmo tempo.
    hash = hashSenha(senha);
    const { data } = await db.from("mkt_config").select("valor").eq("chave", "usuarios").maybeSingle();
    const atual = parseLista((data as { valor?: string } | null)?.valor ?? "[]") as unknown as Cfg["usuarios"];
    const i = atual.findIndex((x) => x.id === u.id && x.senha === u.senha);
    if (i >= 0) {
      atual[i] = { ...atual[i], senha: hash };
      await setCfg(db, "usuarios", JSON.stringify(atual));
    }
  }
  conferidas.set(impressao(senha), { id: u.id, hash, ate: Date.now() + 10 * 60 * 1000 });
  return { ...u, senha: hash };
}

// Três jeitos de entrar: a tela do painel (login do sistema), a entrada do
// convênio (/kern, cookie) e a página antiga (senha no cabeçalho). As telas novas
// dizem qual é em x-entrada: assim o dono logado testa o /kern vendo só o que o
// convênio vê.
async function resolveUsuario(db: Db, cfg: Cfg, req: NextRequest): Promise<(AcessoKern & { doKern?: boolean }) | null> {
  const entrada = req.headers.get("x-entrada");
  if (entrada === "painel") return acessoDoPainel();
  if (entrada === "kern") {
    const u = await acessoDoKern(cfg);
    if (u?.id) await marcarUso(db, u.id, cfg.usuarios.map((x) => x.id));
    return u ? { ...u, doKern: true } : null;
  }
  const senha = req.headers.get("x-senha") || "";
  if (senha) {
    const lembrado = daMemoria(cfg, senha);
    if (lembrado) return { id: lembrado.id, nome: lembrado.nome, permissoes: lembrado.permissoes || [] };
  }
  // Quem está logado no sistema entra antes de qualquer trava: uma senha velha
  // guardada no navegador dele não pode travar o restaurante.
  const doPainel = await acessoDoPainel();
  if (doPainel) return doPainel;
  if (!senha) return null;
  const ip = ipDe(req);
  if (await travado(db, ip)) return null;
  const u = await usuarioDaSenha(db, cfg, senha);
  if (u) return { id: u.id, nome: u.nome, permissoes: u.permissoes || [] };
  await contarErro(db, ip);
  return null;
}
const pode = (u: { permissoes: string[] } | null, p: string) => !!(u && (u.permissoes || []).includes(p));

async function jaPediu(db: Db, data: string, colaboradorId: string) {
  if (!colaboradorId) return false;
  const { count } = await db.from("mkt_pedidos").select("id", { count: "exact", head: true }).eq("data", data).eq("colaborador_id", colaboradorId);
  return (count || 0) > 0;
}
function pedidoDoBody(body: Record<string, unknown>, origem: string) {
  return {
    filial: String(body.filial || "").trim(),
    colaboradorId: String(body.colaboradorId || "").trim(),
    cliente: String(body.cliente || "").trim(),
    matricula: String(body.matricula || "").trim(),
    pratos: limpaLista(body.pratos, 0),
    proteina: String(body.proteina || "").trim(),
    salada: typeof body.salada === "string" ? body.salada.trim() : body.salada ? "Salada" : "",
    origem,
  };
}
type Pedido = ReturnType<typeof pedidoDoBody>;
function validaPedido(p: Pedido) {
  if (!p.filial) return "Escolha a filial";
  if (!p.cliente) return "Informe o nome";
  // A lista repete o nome por porção ("Arroz","Arroz","Feijão"): 4× arroz vale.
  if (p.pratos.length < 1) return "Escolha pelo menos 1 prato";
  if (p.pratos.length > MAX_PRATOS) return "No máximo " + MAX_PRATOS + " porções de pratos";
  return null;
}
async function inserePedido(db: Db, data: string, p: Pedido) {
  const id = novoId();
  const criadoEm = new Date().toISOString().replace("T", " ").slice(0, 19);
  // O número do pedido no dia/filial é dado pelo banco (trigger, migration 0202).
  const { data: ins, error } = await db.from("mkt_pedidos").insert({ id, data, filial: p.filial, colaborador_id: p.colaboradorId || null, cliente: p.cliente, matricula: p.matricula, pratos: JSON.stringify(p.pratos), proteina: p.proteina, salada: p.salada, origem: p.origem, criado_em: criadoEm }).select("numero").single();
  if (error) throw Object.assign(new Error(error.message), { code: error.code });
  return { id, data, numero: (ins?.numero as number | null) ?? null, filial: p.filial, colaboradorId: p.colaboradorId, cliente: p.cliente, matricula: p.matricula, pratos: p.pratos, proteina: p.proteina, salada: p.salada, origem: p.origem, criadoEm };
}
type Row = { id: string; data: string; numero?: number | null; filial: string; colaborador_id: string | null; cliente: string; matricula: string | null; pratos: string | null; proteina: string | null; salada: string | null; origem: string | null; criado_em: string | null };
function saidaPedido(row: Row) {
  return { id: row.id, data: row.data, numero: row.numero ?? null, filial: row.filial, colaboradorId: row.colaborador_id || "", cliente: row.cliente, matricula: row.matricula, pratos: parseLista(row.pratos), proteina: row.proteina || "", salada: normSalada(row.salada), origem: row.origem || "", criadoEm: row.criado_em };
}

async function handle(req: NextRequest, rota: string[]) {
  const db = createAdminClient();
  const path = "/api/" + (rota || []).join("/");
  const method = req.method;
  const url = req.nextUrl;
  let body: Record<string, unknown> | null = null;
  if (method === "POST" || method === "PUT") { try { body = await req.json(); } catch { body = null; } }

  const cfg = await getCfg(db);

  // ===== ÁREA PÚBLICA (colaborador, sem senha) =====
  if (path === "/api/publico" && method === "GET") {
    const ag = agoraBR();
    const { alvo, aberto: dentroJanela } = janelaPedido(cfg, ag);
    const { data: ped } = await db.from("mkt_pedidos").select("colaborador_id").eq("data", alvo);
    const jaPediram = new Set((ped || []).map((x) => x.colaborador_id).filter(Boolean));
    // Só id e nome: a matrícula é dado pessoal do funcionário do Kern e esta
    // rota é aberta (SEC-06). Nome repetido ganha o final da matrícula pra
    // pessoa se achar.
    const livres = cfg.colaboradores.filter((c) => !jaPediram.has(c.id));
    const vezes = new Map<string, number>();
    for (const c of livres) vezes.set(String(c.nome).trim().toLowerCase(), (vezes.get(String(c.nome).trim().toLowerCase()) ?? 0) + 1);
    const disponiveis = livres.map((c) => {
      const rep = (vezes.get(String(c.nome).trim().toLowerCase()) ?? 0) > 1;
      const fim = String((c as { matricula?: string }).matricula || "").slice(-2);
      return { id: c.id, nome: c.nome, ...(rep && fim ? { matricula: `final ${fim}` } : {}) };
    });
    const aberto = !cfg.bloquearAposLimite || dentroJanela;
    const semCardapio = !temCardapio(cfg, alvo);
    // Feriados dos próximos 10 dias, pro aviso na tela do colaborador.
    const proximosBloqueios = todosBloqueios(cfg).filter((b) => b.data >= ag.data && b.data <= addDias(ag.data, 10)).sort((a, b) => (a.data < b.data ? -1 : 1));
    return json({ nomeConvenio: cfg.nomeConvenio, filiais: cfg.filiais, horaLimite: cfg.horaLimite, horaAbertura: cfg.horaAbertura, horaEntrega: cfg.horaEntrega, data: alvo, aberto, semCardapio, semana: semanaPara(cfg, alvo)?.nome ?? null, cardapioHoje: resolveCardapioHoje(cfg, alvo), colaboradores: disponiveis, ...(await extrasPublico(db, cfg)), proximosBloqueios });
  }
  if (path === "/api/publico/pedido" && method === "POST") {
    const ag = agoraBR();
    const { alvo: data, aberto: dentroJanela } = janelaPedido(cfg, ag);
    if (cfg.bloquearAposLimite && !dentroJanela) {
      const noIntervalo = ag.hora > cfg.horaLimite && ag.hora < cfg.horaAbertura;
      return erro(
        noIntervalo
          ? `Os pedidos para o próximo dia abrem às ${cfg.horaAbertura}.`
          : `Os pedidos já encerraram (até ${cfg.horaLimite} do dia da entrega).`,
        403,
      );
    }
    // A tela manda pra qual dia ela achava que era o pedido. Se a janela virou
    // enquanto a página ficou aberta (celular no bolso), recusa e manda
    // recarregar — antes gravava no dia seguinte com o cardápio do dia anterior.
    const dataTela = String(body?.data || "");
    if (dataTela && dataTela !== data) {
      return json({ erro: `O dia do pedido mudou: agora os pedidos são para ${fmtDia(data)}. A tela foi atualizada — monte seu pedido de novo.`, recarregar: true }, 409);
    }
    const card = resolveCardapioHoje(cfg, data);
    if (!card.pratos.length && !card.proteinas.length) {
      return json({ erro: `O cardápio de ${fmtDia(data)} ainda não foi publicado.`, recarregar: true }, 409);
    }
    const p = pedidoDoBody(body || {}, "colaborador");
    if (!p.colaboradorId) return erro("Selecione seu nome na lista");
    const colab = cfg.colaboradores.find((c) => c.id === p.colaboradorId);
    if (!colab) return erro("Colaborador nao encontrado");
    p.cliente = colab.nome; p.matricula = colab.matricula || "";
    const v = validaPedido(p); if (v) return erro(v);
    const fora = itensForaDoCardapio(card, p);
    if (fora.length) {
      return json({ erro: `O cardápio foi atualizado e "${fora[0]}" não está mais nele. A tela foi recarregada — monte seu pedido de novo.`, recarregar: true }, 409);
    }
    if (await jaPediu(db, data, p.colaboradorId)) return erro("Voce ja fez seu pedido hoje.", 409);
    try {
      return json(await inserePedido(db, data, p), 201);
    } catch (e) {
      // Dois toques ao mesmo tempo: o índice único segura o segundo.
      if ((e as { code?: string }).code === "23505") return erro("Voce ja fez seu pedido hoje.", 409);
      throw e;
    }
  }

  // Pesquisa, votação e avisos no celular (0371).
  const extra = await rotaPesquisa(db, cfg, path, method, url, body);
  if (extra) return extra;

  // ===== LOGIN =====
  if (path === "/api/login" && method === "POST") {
    const ip = ipDe(req);
    const senha = String(body?.senha || "");
    if (senha) {
      const lembrado = daMemoria(cfg, senha);
      if (lembrado) return json({ ok: true, nome: lembrado.nome, permissoes: lembrado.permissoes || [] });
    }
    // Quem está logado no sistema entra sem depender da senha; se a senha guardada
    // no navegador estiver velha, a página apaga (esquecerSenha).
    const doPainel = await acessoDoPainel();
    if (doPainel) return json({ ok: true, nome: doPainel.nome, permissoes: doPainel.permissoes, ...(senha ? { esquecerSenha: true } : {}) });
    if (senha) {
      if (await travado(db, ip)) return json({ ok: false, erro: "Muitas tentativas erradas. Espere 15 minutos e tente de novo." }, 429);
      const u = await usuarioDaSenha(db, cfg, senha);
      if (u) return json({ ok: true, nome: u.nome, permissoes: u.permissoes || [] });
      await contarErro(db, ip);
    }
    return json({ ok: false });
  }
  // Entrada do administrativo do convênio (/kern): a mesma senha e a mesma trava,
  // mas o que fica no aparelho é um cookie que a página não consegue ler.
  if (path === "/api/entrar" && method === "POST") {
    const ip = ipDe(req);
    const senha = String(body?.senha || "").trim();
    if (!senha) return erro("Escreva a senha.");
    if (await travado(db, ip)) return erro("Muitas tentativas erradas. Espere 15 minutos e tente de novo.", 429);
    const u = await usuarioDaSenha(db, cfg, senha);
    if (!u) {
      await contarErro(db, ip);
      return erro("Senha errada. Confira e tente de novo, ou peça outra para o Brasa.", 403);
    }
    await entrarNoKern(u);
    return json({ ok: true });
  }
  if (path === "/api/sair" && method === "POST") {
    await sairDoKern();
    return json({ ok: true });
  }
  if (path === "/api/config" && method === "GET") return json(configPublica(cfg));

  // A partir daqui exige usuário
  const user = await resolveUsuario(db, cfg, req);
  if (!user) return erro("Acesso negado.", 401);

  const admin = await rotaAdmin(db, cfg, user, path, method, url, body, saidaPedido);
  if (admin) return admin;

  // ===== IMPRESSÃO (pelo agente de impressão) =====
  // Qual impressora está marcada pras marmitas na Central de Impressões.
  if (path === "/api/impressora" && method === "GET") {
    // A impressora é do Brasa: o convênio não imprime etiqueta nela.
    if (!pode(user, "pedidos_edit")) return json({ ok: false, nome: null });
    const { data: imp } = await db.from("impressoras").select("id, nome").eq("recebe_marmitas", true).eq("ativo", true).limit(1).maybeSingle();
    return json({ ok: !!imp, nome: imp?.nome ?? null });
  }
  // Manda os pedidos pra fila; o agente imprime uma etiqueta por pedido.
  if (path === "/api/imprimir" && method === "POST") {
    if (!pode(user, "pedidos_edit")) return erro("Só o Brasa imprime as etiquetas.", 403);
    const ids = limpaLista(body?.ids, 500);
    if (!ids.length) return erro("Nada para imprimir");
    const { data: imp } = await db.from("impressoras").select("id, nome").eq("recebe_marmitas", true).eq("ativo", true).limit(1).maybeSingle();
    if (!imp) return erro("Nenhuma impressora marcada para as marmitas (Central de Impressões).");
    const { data: peds } = await db.from("mkt_pedidos").select("id").in("id", ids);
    const existem = new Set((peds || []).map((p) => p.id as string));
    const validos = ids.filter((id) => existem.has(id));
    if (!validos.length) return erro("Esses pedidos não existem mais. Recarregue a página.");
    const { error } = await db.from("impressao_fila").insert(validos.map((id) => ({ tipo: "marmita", ref_id: id, impressora_id: imp.id })));
    if (error) return erro("Falha ao enfileirar: " + error.message, 500);
    return json({ ok: true, quantidade: validos.length, impressora: imp.nome });
  }

  if (path === "/api/config" && method === "POST") {
    if (!pode(user, "ajustes")) return erro("Sem permissão para mudar os ajustes.", 403);
    // CRN-08: o pedido de delivery do Kern é montado às 08:35 (vercel.json). Um
    // limite depois disso deixaria marmita pedida fora do delivery do dia.
    if (body?.horaLimite != null && (!/^\d{2}:\d{2}$/.test(String(body.horaLimite)) || String(body.horaLimite) > "08:30")) {
      return erro("A hora limite vai até 08:30: às 08:35 o sistema monta o pedido de delivery do Kern com o que foi pedido.", 400);
    }
    for (const h of [body?.horaLimite, body?.horaAbertura, body?.horaEntrega]) if (h != null && !/^([01]\d|2[0-3]):[0-5]\d$/.test(String(h))) return erro("Preencha os três horários.");
    if (body?.nomeConvenio != null) await setCfg(db, "nomeConvenio", body.nomeConvenio);
    if (body?.horaLimite != null) await setCfg(db, "horaLimite", body.horaLimite);
    if (body?.horaAbertura != null) await setCfg(db, "horaAbertura", body.horaAbertura);
    if (body?.horaEntrega != null) await setCfg(db, "horaEntrega", body.horaEntrega);
    if (body?.bloquearAposLimite != null) await setCfg(db, "bloquearAposLimite", body.bloquearAposLimite ? "1" : "0");
    if (Array.isArray(body?.filiais)) { const fs = limpaLista(body.filiais, 0); if (fs.length) await setCfg(db, "filiais", JSON.stringify(fs)); }
    return json({ ok: true });
  }

  // O administrativo do convênio troca a própria senha. A troca derruba os outros
  // aparelhos que usavam a antiga; este continua dentro com o cookie novo.
  if (path === "/api/senha" && method === "POST") {
    if (!user.doKern) return erro("Troque a senha em Ajustes.", 403);
    const ip = ipDe(req), nova = String(body?.nova || "").trim();
    if (await travado(db, ip)) return erro("Muitas tentativas erradas. Espere 15 minutos e tente de novo.", 429);
    // Relê a lista na hora de gravar, para não passar por cima de uma mudança do dono.
    const { data, error } = await db.from("mkt_config").select("valor").eq("chave", "usuarios").maybeSingle();
    if (error) throw new Error(error.message);
    const lista = parseLista((data as { valor?: string } | null)?.valor ?? "[]") as unknown as Cfg["usuarios"];
    const eu = lista.find((u) => u.id === user.id);
    if (!eu) return erro("Acesso negado.", 401);
    if (!senhaBate(eu.senha, String(body?.atual || "").trim())) {
      await contarErro(db, ip);
      return erro("A senha de hoje está errada. Confira e tente de novo.", 403);
    }
    const fraca = problemaDaSenha(nova, eu.nome);
    if (fraca) return erro(fraca);
    if (senhaBate(eu.senha, nova)) return erro("Essa já é a sua senha. Escolha outra.");
    // Sem dizer o motivo: contar que existe entregaria a senha de outra pessoa.
    if (lista.some((u) => senhaBate(u.senha, nova))) return erro("Essa senha não pode ser usada. Escolha outra.");
    eu.senha = hashSenha(nova);
    await setCfg(db, "usuarios", JSON.stringify(lista));
    conferidas.clear();
    await entrarNoKern(eu);
    return json({ ok: true });
  }

  if (path === "/api/usuarios") {
    if (!pode(user, "usuarios")) return erro("Só o dono cria e troca senhas.", 403);
    if (method === "GET") {
      const usos = await lerUsos(db);
      return json(cfg.usuarios.map((u) => ({ id: u.id, nome: u.nome, permissoes: u.permissoes || [], entrou: usos[u.id] ?? null })));
    }
    if (method === "POST") {
      const lista = cfg.usuarios.slice();
      const nome = String(body?.nome || "").trim();
      // gerar: o sistema cria a senha e mostra uma vez só (telas novas).
      const senha = body?.gerar ? gerarSenha() : String(body?.senha || "").trim();
      const permissoes = (Array.isArray(body?.permissoes) ? body.permissoes : []).filter((p: string) => PERMISSOES.includes(p));
      if (!nome) return erro("Escreva o nome de quem vai usar");
      // Senha escolhida à mão segue as regras e é guardada como hash (SEC-06).
      const fraca = senha && !body?.gerar ? problemaDaSenha(senha, nome) : null;
      if (fraca) return erro(fraca);
      if (senha && lista.some((u) => u.id !== body?.id && senhaBate(u.senha, senha))) return erro("Essa senha já é de outro usuário. Escolha outra.");
      if (body?.id) {
        const i = lista.findIndex((u) => u.id === body.id);
        if (i < 0) return erro("Esse acesso não existe mais. Recarregue a página.");
        lista[i] = { ...lista[i], nome, permissoes, senha: senha ? hashSenha(senha) : lista[i].senha };
      } else {
        if (!senha) return erro("Informe a senha do novo usuario");
        lista.push({ id: novoId(), nome, senha: hashSenha(senha), permissoes });
      }
      conferidas.clear();
      await setCfg(db, "usuarios", JSON.stringify(lista));
      return json({ ok: true, ...(body?.gerar ? { senha } : {}) });
    }
    if (method === "DELETE") {
      const id = url.searchParams.get("id");
      await setCfg(db, "usuarios", JSON.stringify(cfg.usuarios.filter((u) => u.id !== id)));
      conferidas.clear();
      return json({ ok: true });
    }
  }

  if (path === "/api/colaboradores") {
    if (method === "GET") { if (!pode(user, "colaboradores") && !pode(user, "pedidos_add")) return erro("Sem permissao.", 403); return json(cfg.colaboradores); }
    if (!pode(user, "colaboradores")) return erro("Sem permissão para mexer nos funcionários.", 403);
    if (method === "POST") {
      const lista = cfg.colaboradores.slice();
      if (Array.isArray(body?.lote)) {
        // Quem já está na lista não entra de novo (colar a lista inteira outra vez).
        const nomes = (body.lote as unknown[]).map((x) => String(x).trim()).filter(Boolean);
        const tem = new Set(lista.map((c) => String(c.nome).trim().toLowerCase()));
        for (const nome of nomes) if (!tem.has(nome.toLowerCase())) { tem.add(nome.toLowerCase()); lista.push({ id: novoId(), nome, matricula: "" }); }
        await setCfg(db, "colaboradores", JSON.stringify(lista));
        const novos = lista.length - cfg.colaboradores.length;
        return json({ ok: true, novos, repetidos: nomes.length - novos });
      } else {
        const nome = String(body?.nome || "").trim();
        if (!nome) return erro("Informe o nome");
        const matricula = String(body?.matricula || "").trim();
        if (body?.id) { const i = lista.findIndex((c) => c.id === body.id); if (i < 0) return erro("Nao encontrado"); lista[i] = { ...lista[i], nome, matricula }; }
        else lista.push({ id: novoId(), nome, matricula });
      }
      await setCfg(db, "colaboradores", JSON.stringify(lista));
      return json({ ok: true });
    }
    if (method === "DELETE") {
      const id = url.searchParams.get("id");
      await setCfg(db, "colaboradores", JSON.stringify(cfg.colaboradores.filter((c) => c.id !== id)));
      return json({ ok: true });
    }
  }

  if (path === "/api/cardapios") {
    if (!pode(user, "cardapio")) return erro("Sem permissão para mudar o cardápio.", 403);
    const estaSeg = segundaDe(agoraBR().data);
    const proxSeg = addDias(estaSeg, 7);
    const infoSemana = (seg: string) => {
      const s = semanaPara(cfg, seg);
      return { inicio: seg, fim: addDias(seg, 5), id: s?.id ?? null, nome: s?.nome ?? null, programada: !!(cfg.cardapios.programacao || {})[seg] };
    };
    if (method === "GET") return json({ ...cfg.cardapios, programacao: cfg.cardapios.programacao || {}, estaSemana: infoSemana(estaSeg), proximaSemana: infoSemana(proxSeg), ...cardapiosExtra(cfg) });
    if (method === "POST") return salvarCardapios(db, cfg, body);
  }

  if (path === "/api/cardapio" && method === "GET") {
    const data = url.searchParams.get("data") || agoraBR().data;
    return json({ ...resolveCardapioHoje(cfg, data), semana: semanaPara(cfg, data)?.nome ?? null, bloqueio: bloqueado(cfg, data)?.motivo ?? null, domingo: diaSemana(data) === "dom" });
  }

  // ===== DIAS SEM MARMITA (feriados) =====
  if (path === "/api/bloqueios") {
    if (method === "GET") return json(cfg.bloqueios.sort((a, b) => (a.data < b.data ? -1 : 1)));
    if (!pode(user, "ajustes") && !pode(user, "cardapio")) return erro("Sem permissão para fechar um dia.", 403);
    if (method === "POST") {
      const data = String(body?.data || "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return erro("Informe a data");
      const motivo = String(body?.motivo || "").trim().slice(0, 60) || "Sem marmita";
      const lista = cfg.bloqueios.filter((b) => b.data !== data);
      lista.push({ data, motivo });
      await setCfg(db, "bloqueios", JSON.stringify(lista));
      const { count } = await db.from("mkt_pedidos").select("id", { count: "exact", head: true }).eq("data", data);
      return json({ ok: true, pedidos: count ?? 0 });
    }
    if (method === "DELETE") {
      const data = url.searchParams.get("data") || "";
      await setCfg(db, "bloqueios", JSON.stringify(cfg.bloqueios.filter((b) => b.data !== data)));
      return json({ ok: true });
    }
  }

  if (path === "/api/pedidos") {
    if (method === "GET") {
      const data = url.searchParams.get("data") || agoraBR().data;
      const { data: rows } = await db.from("mkt_pedidos").select("*").eq("data", data);
      // Ordem alfabética pelo nome (facilita achar repetidos). Acentos tratados.
      const lista = ((rows as Row[]) || [])
        .map(saidaPedido)
        .sort((a, b) => a.cliente.localeCompare(b.cliente, "pt-BR", { sensitivity: "base" }));
      return json(lista);
    }
    if (method === "POST") {
      if (!pode(user, "pedidos_add")) return erro("Sem permissão para lançar pedidos.", 403);
      const data = String(body?.data || agoraBR().data);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(data)) return erro("Escolha o dia.");
      const fechado = user.doKern ? podeLancarDoKern(cfg, data) : null;
      if (fechado) return erro(fechado, 409);
      const p = pedidoDoBody(body || {}, "buffet");
      if (user.doKern) {
        // O convênio lança só para gente da lista dele, com o que tem no cardápio.
        const c = cfg.colaboradores.find((x) => x.id === p.colaboradorId);
        if (!c) return erro("Escolha a pessoa na lista. Se não estiver nela, adicione em Funcionários.");
        if (!cfg.filiais.includes(p.filial)) return erro("Escolha a filial.");
        const fora = itensForaDoCardapio(resolveCardapioHoje(cfg, data), p);
        if (fora.length) return erro(`"${fora[0]}" não está no cardápio deste dia. Recarregue a página.`, 409);
        p.cliente = c.nome; p.matricula = c.matricula || "";
      }
      const v = validaPedido(p); if (v) return erro(v);
      if (p.colaboradorId && (await jaPediu(db, data, p.colaboradorId))) return erro("Essa pessoa já tem pedido neste dia.", 409);
      try {
        return json(await inserePedido(db, data, p), 201);
      } catch (e) {
        // MAR-08: dois cliques juntos — o índice único segura o segundo; antes dava "Erro interno".
        if ((e as { code?: string }).code === "23505") return erro("Essa pessoa já tem pedido neste dia.", 409);
        throw e;
      }
    }
    if (method === "PUT") {
      if (!pode(user, "pedidos_edit")) return erro("Sem permissão para editar pedidos.", 403);
      const id = url.searchParams.get("id") || (body?.id as string);
      if (!id) return erro("Informe o id");
      const p = pedidoDoBody(body || {}, (body?.origem as string) || "buffet");
      const v = validaPedido(p); if (v) return erro(v);
      const { data: mudou, error } = await db.from("mkt_pedidos").update({ filial: p.filial, cliente: p.cliente, matricula: p.matricula, pratos: JSON.stringify(p.pratos), proteina: p.proteina, salada: p.salada }).eq("id", id).select("id");
      if (error) throw new Error(error.message);
      if (!mudou?.length) return erro("Esse pedido não existe mais. Recarregue a página.", 409);
      return json({ ok: true });
    }
    if (method === "DELETE") {
      if (!pode(user, "pedidos_edit")) return erro("Sem permissão para excluir pedidos.", 403);
      const id = url.searchParams.get("id");
      const { error } = await db.from("mkt_pedidos").delete().eq("id", id ?? "");
      if (error) throw new Error(error.message);
      return json({ ok: true });
    }
  }

  if (path === "/api/relatorio" && method === "GET") {
    if (!pode(user, "relatorio")) return erro("Sem permissão para ver o relatório.", 403);
    let de = url.searchParams.get("de");
    let ate = url.searchParams.get("ate");
    const mes = url.searchParams.get("mes");
    if (mes && !de) { de = mes + "-01"; ate = mes + "-31"; }
    if (!de) de = agoraBR().data;
    if (!ate) ate = de;
    // Em páginas: um mês passa de 1000 marmitas (1,4 mil em set/2026) e o banco
    // corta cada consulta em 1000 — o relatório do mês vinha incompleto.
    const lst = await buscarTodas<Row>((ini, fim) =>
      db.from("mkt_pedidos").select("data,filial,cliente,matricula,pratos,proteina,salada").gte("data", de).lte("data", ate).order("id").range(ini, fim),
    );
    const fMap = new Map<string, Map<string, { cliente: string; matricula: string; quantidade: number }>>();
    const cPratos: Record<string, number> = {}, cProt: Record<string, number> = {}, cSalada: Record<string, number> = {};
    for (const p of lst) {
      if (!fMap.has(p.filial)) fMap.set(p.filial, new Map());
      const pm = fMap.get(p.filial)!;
      const k = p.cliente + "||" + (p.matricula || "");
      if (!pm.has(k)) pm.set(k, { cliente: p.cliente, matricula: p.matricula || "", quantidade: 0 });
      pm.get(k)!.quantidade++;
      for (const pr of parseLista(p.pratos)) cPratos[pr] = (cPratos[pr] || 0) + 1;
      if (p.proteina) cProt[p.proteina] = (cProt[p.proteina] || 0) + 1;
      const sn = normSalada(p.salada); if (sn) cSalada[sn] = (cSalada[sn] || 0) + 1;
    }
    const porFilial = [...fMap.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([filial, pm]) => {
      const porPessoa = [...pm.values()].sort((a, b) => a.cliente.localeCompare(b.cliente));
      return { filial, quantidade: porPessoa.reduce((s, x) => s + x.quantidade, 0), porPessoa };
    });
    const lista = (o: Record<string, number>) => Object.entries(o).map(([nome, quantidade]) => ({ nome, quantidade })).sort((a, b) => b.quantidade - a.quantidade);
    return json({ de, ate, quantidadeTotal: lst.length, dias: new Set(lst.map((p) => p.data)).size, porFilial, consumo: { pratos: lista(cPratos), proteinas: lista(cProt), saladas: lista(cSalada) } });
  }

  return erro("Rota nao encontrada", 404);
}

type Ctx = { params: Promise<{ rota?: string[] }> };
async function run(req: NextRequest, ctx: Ctx) {
  try {
    const { rota } = await ctx.params;
    return await handle(req, rota || []);
  } catch (e) {
    // CRN-07: o erro do banco vai pra Saúde do sistema, não pra tela de quem pede marmita.
    await registrarErro("marmitas:api", e).catch(() => {});
    return erro("Não deu pra concluir agora. Tente de novo em instantes.", 500);
  }
}

export const GET = run;
export const POST = run;
export const PUT = run;
export const DELETE = run;
