import Link from "next/link";
import { COLUNAS_META, DIAS_SEMANA, lerMetaTv } from "@/lib/meta-tv";
import { Enviar } from "@/components/enviar";
import { Icone } from "@/components/icone";
import { createClient } from "@/lib/supabase/server";
import { temChaveMapa } from "@/lib/geo";
import { salvarConfigDelivery } from "../actions";
import { pixDiagnostico } from "@/lib/pix";
import { whatsappConfigurado } from "@/lib/whatsapp";
import { PixTeste } from "./pix-teste";
import { WhatsappTeste } from "./whatsapp-teste";
import { ConectarWhatsapp, type ContaWpp } from "./conectar-whatsapp";
import { createAdminClient } from "@/lib/supabase/admin";
import { HorariosConfig } from "./horarios-form";
import { TurnosNumeracao } from "./turnos-numeracao";
import { empresaAtualId } from "@/lib/empresa";
import { lerConfigHorarios } from "@/lib/delivery-horarios";

export const metadata = { title: "Config · Delivery" };

export default async function DeliveryConfigPage() {
  const supabase = await createClient();
  const { data } = await supabase
    .from("delivery_config")
    .select("origem_endereco, origem_lat, origem_lng, taxa_base, preco_km, raio_max_km, tempo_preparo_min, aberto, aviso, config")
    
    .maybeSingle();
  const c = (data ?? {}) as {
    origem_endereco?: string; origem_lat?: number; origem_lng?: number;
    taxa_base?: number; preco_km?: number; raio_max_km?: number; tempo_preparo_min?: number; aberto?: boolean; aviso?: string | null;
    config?: unknown;
  };
  const horarios = lerConfigHorarios(c.config);
  const temChave = temChaveMapa();
  const geocodificado = c.origem_lat != null && c.origem_lng != null;
  const pix = pixDiagnostico();
  // Turnos da numeração do delivery (migration 0237) e qual é o de agora.
  const { data: turnosRows } = await supabase.from("delivery_turnos").select("nome, inicio, fim").order("ordem").order("inicio");
  const turnos = ((turnosRows as { nome: string; inicio: string; fim: string }[]) ?? []).map((t) => ({ nome: t.nome, inicio: t.inicio.slice(0, 5), fim: t.fim.slice(0, 5) }));
  const empresaId = await empresaAtualId();
  const { data: agoraT } = empresaId ? await supabase.rpc("delivery_turno_de", { p_empresa: empresaId, p_quando: new Date().toISOString() }) : { data: null };
  const t0 = ((agoraT as { turno: string; turno_data: string }[] | null) ?? [])[0];
  // Número conectado pelo botão (whatsapp_conta só é lida pelo servidor; o token não sai daqui).
  const { data: contaRow } = empresaId
    ? await createAdminClient().from("whatsapp_conta").select("telefone, nome, conectado_em").eq("empresa_id", empresaId).maybeSingle()
    : { data: null };
  const cw = contaRow as { telefone: string | null; nome: string | null; conectado_em: string } | null;
  const contaWpp: ContaWpp = cw ? { telefone: cw.telefone, nome: cw.nome, conectadoEm: cw.conectado_em } : null;
  const turnoAgora = t0 ? `${t0.turno} de ${t0.turno_data.slice(8, 10)}/${t0.turno_data.slice(5, 7)}` : null;

  return (
    <div className="pagina">
      <Link href="/delivery" className="text-sm font-semibold text-texto-marca hover:underline">← Voltar pro painel</Link>
      <h1 className="mb-1 mt-2 flex items-center gap-2 titulo-pagina"><Icone nome="ajustes" tamanho={19} /> Config do delivery</h1>
      <p className="mb-4 text-sm text-texto-suave">Taxa de entrega: por <Link href="/delivery/areas" className="font-semibold text-ok-texto">áreas desenhadas no mapa</Link> quando houver áreas cadastradas; senão, pela distância até o restaurante (abaixo).</p>

      <div className={`mb-4 rounded-cartao px-4 py-3 text-sm ${temChave ? "bg-emerald-500/10 text-ok-texto dark:text-emerald-400" : "bg-amber-500/10 text-aviso-texto dark:text-amber-400"}`}>
        {temChave
          ? "✓ Chave do Google Maps configurada — distância precisa (por rota)."
          : "ⓘ Sem chave do Google Maps: usando um cálculo grátis aproximado (linha reta). Pra ficar preciso, adicione GOOGLE_MAPS_API_KEY no .env do servidor."}
      </div>

      <PixTeste banco={pix.banco} ambiente={pix.ambiente} configurado={pix.configurado} faltando={pix.faltando} />

      <ConectarWhatsapp conta={contaWpp} />
      <WhatsappTeste configurado={whatsappConfigurado() || !!contaWpp} />

      <form action={salvarConfigDelivery} className="space-y-4">
        <div>
          <label className="text-sm font-semibold">Endereço do restaurante</label>
          <input aria-label="Rua, número, bairro, Ivoti - RS" name="origem_endereco" defaultValue={c.origem_endereco ?? ""} placeholder="Rua, número, bairro, Ivoti - RS" className="campo mt-1 w-full" />
          <p className="mt-1 text-xs text-texto-suave">
            {geocodificado ? "Localizado no mapa — confira abaixo se o pino está no lugar certo." : "Ao salvar, o sistema localiza o endereço no mapa (ponto de partida das entregas)."}
          </p>
          {geocodificado && (
            <div className="mt-2 overflow-hidden cartao">
              <iframe
                title="Localização do restaurante"
                className="h-64 w-full"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                src={`https://maps.google.com/maps?q=${Number(c.origem_lat)},${Number(c.origem_lng)}&z=16&hl=pt-BR&output=embed`}
              />
              <div className="flex items-center justify-between bg-superficie-suave px-3 py-2 text-xs">
                <span className="text-texto-suave">O pino é o ponto de partida das entregas.</span>
                <a
                  href={`https://www.google.com/maps/search/?api=1&query=${Number(c.origem_lat)},${Number(c.origem_lng)}`}
                  target="_blank" rel="noreferrer" className="font-semibold text-ok-texto hover:underline"
                >
                  Abrir no Google Maps →
                </a>
              </div>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-sm font-semibold">Taxa base (R$)</label>
            <input name="taxa_base" defaultValue={c.taxa_base ?? 0} inputMode="decimal" className="campo mt-1 w-full" />
            <p className="mt-1 text-xs text-texto-suave">Valor fixo somado a toda entrega.</p>
          </div>
          <div>
            <label className="text-sm font-semibold">Valor por km (R$)</label>
            <input name="preco_km" defaultValue={c.preco_km ?? 0} inputMode="decimal" className="campo mt-1 w-full" />
            <p className="mt-1 text-xs text-texto-suave">Multiplicado pela distância.</p>
          </div>
          <div>
            <label className="text-sm font-semibold">Raio máximo (km)</label>
            <input name="raio_max_km" defaultValue={c.raio_max_km ?? 0} inputMode="decimal" className="campo mt-1 w-full" />
            <p className="mt-1 text-xs text-texto-suave">0 = sem limite. Avisa se o endereço passar disso.</p>
          </div>
          <div>
            <label className="text-sm font-semibold">Tempo de entrega (min)</label>
            <input name="tempo_preparo_min" defaultValue={c.tempo_preparo_min ?? 40} inputMode="numeric" className="campo mt-1 w-full" />
            <p className="mt-1 text-xs text-texto-suave">Previsão que o cliente vê. O de retirada e este mudam rápido no topo da tela do Delivery.</p>
          </div>
        </div>

        {/* Metas do dia: TV da cozinha (delivery) e mural do escritório (todas).
            Linha "Padrão" + uma por dia da semana; dia vazio usa o padrão. */}
        <div className="overflow-x-auto">
          <div className="text-sm font-semibold">Metas do dia (TV da cozinha e mural do escritório)</div>
          <table className="mt-1 text-sm">
            <thead>
              <tr className="rotulo"><th className="py-1 pr-2 text-left">Dia</th>{COLUNAS_META.map(([k, rot]) => <th key={k} className="py-1 pr-2 text-left">{rot}</th>)}</tr>
            </thead>
            <tbody>
              {(() => {
                const padrao = lerMetaTv(c.config);
                return (
                  <>
                    <tr className="bg-superficie-suave">
                      <td className="py-1 pr-2 font-bold text-texto">Padrão</td>
                      {COLUNAS_META.map(([k, rot]) => (
                        <td key={k} className="py-1 pr-2"><input aria-label={`Meta padrão: ${rot}`} name={`meta_${k}`} defaultValue={padrao[k] ?? ""} inputMode="numeric" placeholder="—" className="campo w-24" /></td>
                      ))}
                    </tr>
                    {DIAS_SEMANA.map(([d, nome]) => {
                      const m = padrao.dias?.[String(d)] ?? {};
                      return (
                        <tr key={d}>
                          <td className="py-1 pr-2 font-semibold text-texto">{nome}</td>
                          {COLUNAS_META.map(([k, rot]) => (
                            <td key={k} className="py-1 pr-2"><input aria-label={`Meta de ${nome}: ${rot}`} name={`meta_${k}_${d}`} defaultValue={m[k] ?? ""} inputMode="numeric" placeholder={padrao[k] ? String(padrao[k]) : "—"} className="campo w-24" /></td>
                          ))}
                        </tr>
                      );
                    })}
                  </>
                );
              })()}
            </tbody>
          </table>
          <p className="mt-1 text-xs text-texto-suave">Buffet = pessoas no buffet do almoço; Rodízio = pessoas no rodízio da noite (kids contam). Em cinza: o padrão, que vale se o dia ficar vazio. Vazio no padrão = sem meta.</p>
        </div>

        <div>
          <label className="text-sm font-semibold">Aviso no app do cliente (opcional)</label>
          <input name="aviso" defaultValue={c.aviso ?? ""} placeholder="Ex.: Sexta e sábado têm rodízio por aqui! 🔥" className="campo mt-1 w-full" />
          <p className="mt-1 text-xs text-texto-suave">Aparece como faixa no topo do /pedir. Deixe vazio pra não mostrar.</p>
        </div>

        <HorariosConfig cfg={horarios} />

        <label className="flex items-center gap-2">
          <input type="checkbox" name="aberto" defaultChecked={c.aberto ?? true} className="h-4 w-4" />
          <span className="text-sm font-semibold">Delivery ligado</span>
          <span className="text-xs text-texto-suave">— desligue pra fechar na hora (feriado, imprevisto). Ligado, valem os horários acima.</span>
        </label>

        <label className="flex items-start gap-2">
          <input type="checkbox" name="aceitar_auto" defaultChecked={(c.config as { aceitarAuto?: boolean } | null)?.aceitarAuto === true} className="mt-0.5 h-4 w-4" />
          <span className="text-sm">
            <span className="font-semibold">Aceitar os pedidos do app sozinho</span>
            <span className="block text-xs text-texto-suave">O pedido já entra aceito: imprime na cozinha e o cliente recebe o “pedido confirmado”. Pix online só entra quando o Pix cair. Agendado imprime 40 min antes do horário.</span>
          </span>
        </label>

        <div className="rounded-cartao bg-superficie-suave p-3 text-sm">
          <b>Exemplo:</b> taxa base R$ 4,00 + R$ 1,50/km. Um endereço a 2 km fica <b>R$ 7,00</b>.
        </div>

        <Enviar className="btn-principal">Salvar</Enviar>
      </form>

      <TurnosNumeracao inicial={turnos} agora={turnoAgora} />
    </div>
  );
}
