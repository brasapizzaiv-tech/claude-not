import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "./config";

// Cliente administrativo (service_role) — SOMENTE no servidor.
// Ignora as regras de segurança (RLS). Usar com cuidado, para tarefas como
// importação em massa, criação de usuários e o preenchimento público da
// contagem (validado por token). A chave secreta vem de variável de ambiente.
//
// `aoFalhar` é chamado quando uma leitura não volta (internet, banco fora). Serve
// pra tela que junta muitas leituras poder dizer "não consegui ler tudo" em vez
// de mostrar vazio como se não houvesse nada. 406 e 416 são respostas normais do
// banco: "nenhuma linha" e "essa página não existe".
export function createAdminClient(aoFalhar?: () => void) {
  return createClient(SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { autoRefreshToken: false, persistSession: false },
    ...(aoFalhar && {
      global: {
        fetch: async (...args: Parameters<typeof fetch>) => {
          try {
            const r = await fetch(...args);
            if (!r.ok && r.status !== 406 && r.status !== 416) aoFalhar();
            return r;
          } catch (e) {
            aoFalhar();
            throw e;
          }
        },
      },
    }),
  });
}
