import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config";
import { moduloDaRota, podeAcessar } from "@/lib/permissoes";

// Atualiza a sessão do usuário a cada requisição e protege as rotas privadas.
export async function updateSession(request: NextRequest) {
  let supabaseResponse = NextResponse.next({ request });

  const supabase = createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value),
          );
          supabaseResponse = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            supabaseResponse.cookies.set(name, value, options),
          );
        },
      },
    },
  );

  const {
    data: { user },
    error: erroAuth,
  } = await supabase.auth.getUser();

  // Rotas que exigem login. A raiz "/" e "/login" ficam liberadas.
  const path = request.nextUrl.pathname;

  // Falha TRANSITÓRIA do Supabase Auth (rede, limite de requisições, 5xx): não é
  // "sem sessão" — deixa a página seguir em vez de mandar pro login à toa.
  // Só "AuthSessionMissing" / sem cookie é tratado como deslogado.
  const falhaTransitoria =
    !user && !!erroAuth && !/session|jwt|token|refresh/i.test(`${erroAuth.name} ${erroAuth.message}`) &&
    request.cookies.getAll().some((c) => c.name.includes("-auth-token"));
  if (falhaTransitoria) {
    console.warn("[auth] getUser falhou de forma transitória:", erroAuth?.status, erroAuth?.message);
    return supabaseResponse;
  }
  const isPublic =
    path === "/" ||
    // O manifest do sistema é metadado público ("Adicionar à tela de início").
    // Antes era arquivo parado em public/ e não passava por aqui; agora é rota.
    path === "/manifest.webmanifest" ||
    path === "/cozinha.webmanifest" ||
    path.startsWith("/login") ||
    path.startsWith("/auth") ||
    path.startsWith("/contar") ||
    path.startsWith("/cotar") ||
    path.startsWith("/e/") ||
    path.startsWith("/eu/") ||
    path === "/entrega" ||
    path.startsWith("/entrega/") ||
    // O app do entregador pergunta aqui se este endereço é um sistema nosso,
    // antes de existir qualquer login.
    path.startsWith("/api/entrega/") ||
    // Idem pro app Motelli Equipe (código de entrada e "é sistema nosso?").
    path.startsWith("/api/equipe/") ||
    // Código da empresa no aplicativo Motelli Marmitas (só devolve o link público)
    path.startsWith("/api/convenio/") ||
    path.startsWith("/garcom") ||
    path.startsWith("/folga/") ||
    path.startsWith("/marmitas") ||
    // Entrada do administrativo do Kern: a página confere a senha dela.
    path === "/kern" ||
    path.startsWith("/pedir") ||
    path.startsWith("/site") ||
    path.startsWith("/api/marmitas") ||
    path.startsWith("/api/reservas") ||
    path.startsWith("/api/cardapio") ||
    path === "/cardapio" ||
    path.startsWith("/api/sefaz/") ||
    path.startsWith("/api/impressao/") ||
    path.startsWith("/api/balanca/") ||
    // O mural do escritório numa TV: quem valida é a chave da própria página.
    path === "/tv/mural" ||
    // TV da saída do rodízio (mapa do salão + pizzas): mesma chave da TV da cozinha.
    path === "/tv/saida" ||
    path === "/tv" ||
    path.startsWith("/api/tv/") ||
    path.startsWith("/api/whatsapp/") ||
    path.startsWith("/api/contagem/cron") ||
    // Conferência das notas na Focus (de 30 em 30 min): a rota confere o CRON_SECRET.
    path === "/api/fiscal/conferir" ||
    // Pix do app de pedidos (de 5 em 5 min, DEL-02): a rota confere o CRON_SECRET.
    path === "/api/delivery/pix" ||
    // iFood: o webhook confere a assinatura do iFood; a rotina, o CRON_SECRET.
    path.startsWith("/api/ifood/") ||
    // Agendados vão pra cozinha na hora certa (5/5 min): a rota confere o CRON_SECRET.
    path === "/api/delivery/agendados" ||
    // Sinal de vida do agente TEF: quem valida é o token do agente. Fora daqui o
    // POST caía no login e o sinal nunca chegava (PAG-05: tef_status sempre vazio).
    path.startsWith("/api/tef/") ||
    // Pedido automático do Kern (08:35): a própria rota confere o CRON_SECRET.
    path.startsWith("/api/kern/") ||
    // Batidas do relógio de ponto: quem valida é o token do agente.
    path.startsWith("/api/ponto/") ||
    // Site da marca Motelli (apresentação e política de privacidade).
    path.startsWith("/motelli") ||
    // Qual versão está no ar: toda tela pergunta, logada ou não.
    path === "/api/versao" ||
    // Arquivos do app nativo do entregador (ponte do Capacitor), sem login.
    path.startsWith("/app/") ||
    // Conector do Claude (0367): o Claude chega com o próprio acesso (Bearer),
    // nunca com o cookie do login; cada rota confere o dela.
    path === "/mcp" ||
    path.startsWith("/oauth/") ||
    path.startsWith("/.well-known/oauth-");

  if (!user && !isPublic) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    // Volta pra página que a pessoa queria depois de entrar.
    if (path !== "/dashboard") url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }

  // Bloqueio por módulo: se a rota pertence a um módulo, confere se o
  // funcionário tem acesso. O dono passa direto.
  if (user && !isPublic && moduloDaRota(path) !== null) {
    const { data: prof } = await supabase
      .from("profiles")
      .select("papel, permissoes, empresa_id")
      .eq("id", user.id)
      .single();
    const admin = prof?.papel === "dono";
    const permissoes = (prof?.permissoes as string[] | null) ?? [];
    // Módulos que a empresa contratou (0322). Falhou a leitura = todos: quem
    // separa os dados é o banco, isto aqui só esconde o que não foi contratado.
    let modulos: string[] | null = null;
    if (prof?.empresa_id) {
      const { data: emp, error } = await supabase.from("empresas").select("modulos").eq("id", prof.empresa_id).maybeSingle();
      if (!error && Array.isArray(emp?.modulos)) modulos = emp.modulos as string[];
    }
    if (!podeAcessar(path, admin, permissoes, modulos)) {
      const url = request.nextUrl.clone();
      url.pathname = "/dashboard";
      return NextResponse.redirect(url);
    }
  }

  return supabaseResponse;
}
