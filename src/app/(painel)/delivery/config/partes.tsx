"use client";

// As partes da Config do delivery que têm formulário. Os nomes dos campos são os que
// salvarParteConfig lê; cada parte manda só os seus.
import { useState } from "react";
import { Enviar } from "@/components/enviar";
import { FormSalvar } from "@/components/form-salvar";
import { Icone } from "@/components/icone";
import { Bloco, Cartao, EscolhaForm } from "@/components/painel-pecas";
import { Botao, Campo } from "@/components/pecas";
import type { ConfigHorarios } from "@/lib/delivery-horarios";
import type { ModoTaxa } from "@/lib/delivery-areas";
import { cidadesDoTexto } from "@/lib/delivery-cidades";
import { campoDinheiro, dinheiroOuZero } from "@/lib/dinheiro";
import { moedaBR } from "@/lib/format";
import { COLUNAS_META, DIAS_SEMANA, type MetaTv } from "@/lib/meta-tv";
import { salvarParteConfig, type ParteConfig } from "../actions";

type Avisos = { aoMexer: () => void; aoSalvar: () => void };
const NUM = "campo w-full text-right font-numero";

function Parte({ parte, titulo, botao, dica, aoMexer, aoSalvar, children }: { parte: ParteConfig; titulo: string; botao: string; dica?: React.ReactNode; children: React.ReactNode } & Avisos) {
  const [salvo, setSalvo] = useState(false);
  return (
    <FormSalvar acao={(fd) => salvarParteConfig(parte, fd)} aoSalvar={() => { setSalvo(true); aoSalvar(); }} onChange={() => { setSalvo(false); aoMexer(); }}>
      <Cartao titulo={titulo} pe={<>
        <span className="mr-auto max-w-[52ch] text-[13.5px] text-texto-suave">{dica}</span>
        {salvo && <span role="status" className="text-sm font-semibold text-ok-texto">Salvo</span>}
        <Enviar className="btn-principal max-sm:w-full">{botao}</Enviar>
      </>}>{children}</Cartao>
    </FormSalvar>
  );
}

const DIAS = [["1", "Seg", "segunda"], ["2", "Ter", "terça"], ["3", "Qua", "quarta"], ["4", "Qui", "quinta"], ["5", "Sex", "sexta"], ["6", "Sáb", "sábado"], ["0", "Dom", "domingo"]] as const;

export function HorariosParte({ cfg, tempoEntrega, ...av }: { cfg: ConfigHorarios; tempoEntrega: number } & Avisos) {
  const turnos = [
    cfg.turnos.find((t) => t.id === "almoco") ?? { id: "almoco", nome: "Almoço", dias: [] as number[], agendaAbre: "08:30", livreAbre: "11:15", livreFecha: "13:20" },
    cfg.turnos.find((t) => t.id === "noite") ?? { id: "noite", nome: "Noite", dias: [] as number[], agendaAbre: "15:00", livreAbre: "18:30", livreFecha: "22:00" },
  ];
  return (
    <Parte parte="horarios" titulo="Horários" botao="Salvar horários" dica="O app respeita a maior espera entre a antecedência e o tempo do topo do Delivery." {...av}>
      {turnos.map((t) => (
        <Bloco key={t.id}>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <h3 className="text-[15.5px] font-semibold text-texto">{t.nome}</h3>
            <div role="group" aria-label={`Dias do turno ${t.nome}`} className="flex flex-wrap gap-1.5">
              {DIAS.map(([v, curto, longo]) => <EscolhaForm key={v} nome={`t_${t.id}_dias`} valor={v} aria-label={`${t.nome}, ${longo}`} inicial={t.dias.includes(Number(v))} aoMudar={av.aoMexer}>{curto}</EscolhaForm>)}
            </div>
          </div>
          <div className="grid items-end gap-2.5 @[560px]:grid-cols-3">
            <Campo rotulo="Começa a agendar"><input type="time" name={`t_${t.id}_agenda`} defaultValue={t.agendaAbre} className={NUM} /></Campo>
            <div className="grid grid-cols-2 gap-2.5 @[560px]:col-span-2">
              <Campo rotulo="Pedido na hora, das"><input type="time" name={`t_${t.id}_livre_abre`} defaultValue={t.livreAbre} className={NUM} /></Campo>
              <Campo rotulo="até"><input type="time" name={`t_${t.id}_livre_fecha`} defaultValue={t.livreFecha} className={NUM} /></Campo>
            </div>
          </div>
        </Bloco>
      ))}
      <Bloco titulo="Agendamento e limites">
        <div className="grid grid-cols-2 items-end gap-2.5 @[760px]:grid-cols-5">
          <Campo rotulo="Um horário a cada (min)"><input name="intervalo_min" defaultValue={cfg.intervaloMin} inputMode="numeric" autoComplete="off" className={NUM} /></Campo>
          <Campo rotulo="Pedidos por horário"><input name="max_por_horario" defaultValue={cfg.maxPorHorario || ""} placeholder="Sem limite" inputMode="numeric" autoComplete="off" className={NUM} /></Campo>
          <Campo rotulo="Antecedência (min)"><input name="antecedencia_min" defaultValue={cfg.antecedenciaMin} inputMode="numeric" autoComplete="off" className={NUM} /></Campo>
          <Campo rotulo="Tempo de entrega (min)"><input name="tempo_preparo_min" defaultValue={tempoEntrega} inputMode="numeric" autoComplete="off" className={NUM} /></Campo>
          <Campo rotulo="Pedido mínimo (R$)"><input name="pedido_minimo" defaultValue={campoDinheiro(cfg.pedidoMinimo)} inputMode="decimal" autoComplete="off" className={NUM} /></Campo>
        </div>
        <p className="mt-3 text-[13.5px] text-texto-suave">O agendamento abre antes: o cliente escolhe uma hora do mesmo dia. Sem nenhum dia marcado, o turno fica desligado. O pedido mínimo não conta a taxa e vale na retirada também.</p>
      </Bloco>
    </Parte>
  );
}

// Por área OU pela distância, nunca os dois (pedido do Rafael, 07/12/2026). Só aparecem os
// campos do jeito escolhido; os do outro ficam guardados (o servidor não mexe no que não veio).
export function TaxaParte({ modo: inicial, base, porKm, raio, areas, comChave, ...av }: { modo: ModoTaxa; base: number; porKm: number; raio: number; areas: number; comChave: boolean } & Avisos) {
  const [modo, setModo] = useState<ModoTaxa>(inicial), [b, setB] = useState(campoDinheiro(base)), [km, setKm] = useState(campoDinheiro(porKm));
  const conta = dinheiroOuZero(b) + 2 * dinheiroOuZero(km);
  return (
    <Parte parte="taxa" titulo="Taxa de entrega" botao="Salvar taxa" dica="O jeito que não está em uso fica guardado, se você quiser voltar." {...av}>
      <Bloco>
        <div role="radiogroup" aria-label="Como cobrar a entrega" className="grid gap-2.5 @[560px]:grid-cols-2">
          {([["area", "Por área", "Cada área do mapa tem o seu valor. Fora de todas, não entrega."], ["distancia", "Pela distância", "Taxa base mais um valor por km até o restaurante."]] as const).map(([v, nome, texto]) => (
            <label key={v} className={`flex min-h-11 cursor-pointer items-start gap-3 rounded-controle border p-3.5 has-focus-visible:outline-2 ${modo === v ? "border-primaria bg-destaque" : "border-borda-forte"}`}>
              <input type="radio" name="taxa_modo" value={v} checked={modo === v} onChange={() => setModo(v)} className="mt-0.5 size-5 shrink-0 accent-orange-600" />
              <span><b className="block text-[15.5px] font-semibold text-texto">{nome}</b><span className="block text-[13.5px] text-texto-suave">{texto}</span></span>
            </label>
          ))}
        </div>
      </Bloco>
      {modo === "area" ? (
        <Bloco>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className={`text-[15px] ${areas ? "text-texto" : "font-semibold text-urgente-texto"}`}>{areas ? `${areas} ${areas === 1 ? "área valendo" : "áreas valendo"}. Os valores ficam no mapa.` : "Nenhuma área desenhada: a taxa não vai calcular."}</p>
            <Botao tipo="mini" href="/delivery/areas">{areas ? "Abrir as áreas no mapa" : "Desenhar as áreas"}</Botao>
          </div>
        </Bloco>
      ) : (
        <Bloco>
          <div className="grid grid-cols-2 items-end gap-2.5 @[560px]:grid-cols-3">
            <Campo rotulo="Taxa base (R$)"><input name="taxa_base" value={b} onChange={(e) => setB(e.target.value)} inputMode="decimal" autoComplete="off" className={NUM} /></Campo>
            <Campo rotulo="Valor por km (R$)"><input name="preco_km" value={km} onChange={(e) => setKm(e.target.value)} inputMode="decimal" autoComplete="off" className={NUM} /></Campo>
            <Campo rotulo="Distância máxima (km)"><input name="raio_max_km" defaultValue={raio ? campoDinheiro(raio) : ""} placeholder="Sem limite" inputMode="decimal" autoComplete="off" className={NUM} /></Campo>
          </div>
          <p aria-live="polite" className="mt-3 rounded-controle bg-superficie-suave px-3.5 py-3 text-[14.5px] text-texto">Um endereço a 2 km paga {moedaBR(conta)}.</p>
          {areas > 0 && <p className="mt-2 text-[13.5px] text-texto-suave">{areas === 1 ? "A área desenhada no mapa não vale" : `As ${areas} áreas desenhadas no mapa não valem`} enquanto a cobrança for pela distância.</p>}
          <p className="mt-2 text-[13.5px] text-texto-suave">{comChave ? "A distância é medida pelo caminho das ruas." : "A distância é aproximada, em linha reta. Para medir pelas ruas, falta a chave do Google Maps (GOOGLE_MAPS_API_KEY) no servidor."}</p>
        </Bloco>
      )}
    </Parte>
  );
}

export function EnderecoParte({ texto, lat, lng, cidades, ...av }: { texto: string; lat: number | null; lng: number | null; cidades: string[] } & Avisos) {
  const [lista, setLista] = useState(cidades), [nova, setNova] = useState("");
  const muda = (l: string[]) => { setLista(l); av.aoMexer(); };
  const colocar = () => { if (nova.trim().length < 2) return; muda(cidadesDoTexto([...lista, nova].join("\n"))); setNova(""); };
  return (
    <Parte parte="endereco" titulo="Endereço e cidades" botao="Salvar endereço" {...av}>
      <Bloco>
        <Campo rotulo="Endereço do restaurante"><input name="origem_endereco" defaultValue={texto} placeholder="Rua, número, bairro, cidade e estado" autoComplete="off" className="campo w-full" /></Campo>
        {lat != null && lng != null ? (
          <>
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
              <p className="flex items-center gap-1.5 text-[14.5px] text-texto"><Icone nome="certo" tamanho={16} className="text-ok-texto" /> Achado no mapa. O pino é de onde saem as entregas.</p>
              <a href={`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`} target="_blank" rel="noreferrer" className="btn-mini">Abrir no Google Maps</a>
            </div>
            <iframe title="Localização do restaurante" className="mt-3 h-64 w-full rounded-controle" loading="lazy" referrerPolicy="no-referrer-when-downgrade" src={`https://maps.google.com/maps?q=${lat},${lng}&z=16&hl=pt-BR&output=embed`} />
          </>
        ) : <p className="mt-2 text-[13.5px] text-texto-suave">Ao salvar, o sistema acha o endereço no mapa. É de onde saem as entregas.</p>}
      </Bloco>
      <Bloco titulo="Cidades que atende">
        <input type="hidden" name="cidades" value={[...lista, nova].filter((c) => c.trim()).join(", ")} />
        {lista.length > 0 && (
          <ul className="mb-3">
            {lista.map((c, i) => (
              <li key={c} className="flex min-h-[56px] items-center gap-2.5 border-t border-borda py-1.5 first:border-t-0">
                <span className="mr-auto min-w-0 text-[15.5px] font-semibold text-texto [overflow-wrap:anywhere]">{c}{i === 0 && lista.length > 1 && <span className="block text-[13.5px] font-normal text-texto-suave">Já vem escolhida no pedido lançado pelo painel</span>}</span>
                {i > 0 && <button type="button" onClick={() => muda([c, ...lista.filter((x) => x !== c)])} aria-label={`Colocar ${c} primeiro`} className="btn-mini">Colocar primeiro</button>}
                <button type="button" onClick={() => muda(lista.filter((x) => x !== c))} aria-label={`Tirar ${c}`} className="btn-icone"><Icone nome="fechar" tamanho={16} /></button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-2"><input aria-label="Nome da cidade" value={nova} onChange={(e) => setNova(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); colocar(); } }} placeholder="Nome da cidade" autoComplete="off" className="campo min-w-0 flex-1 sm:max-w-xs" /><button type="button" onClick={colocar} className="btn-mini">Colocar cidade</button></div>
        <p className="mt-2 text-[13.5px] text-texto-suave">Com mais de uma cidade, o cliente do app escolhe a dele antes de calcular a entrega.</p>
      </Bloco>
    </Parte>
  );
}

export function AvisoParte({ aviso, ...av }: { aviso: string } & Avisos) {
  return (
    <Parte parte="aviso" titulo="Aviso no app" botao="Salvar aviso" dica="Em branco, não aparece nada." {...av}>
      <Bloco><Campo rotulo="Texto que aparece no topo do app"><input name="aviso" defaultValue={aviso} placeholder="Exemplo: hoje só retirada até as 19h" autoComplete="off" className="campo w-full" /></Campo></Bloco>
    </Parte>
  );
}

// TV da cozinha (delivery) e mural do escritório (todas). Dia vazio usa o Padrão.
export function MetasParte({ metas, ...av }: { metas: MetaTv } & Avisos) {
  const G = "@[860px]:grid-cols-[150px_repeat(8,minmax(0,1fr))]", CEL = "px-1.5 @[860px]:px-2";
  return (
    <Parte parte="metas" titulo="Metas da TV" botao="Salvar metas" dica="Aparecem na TV da cozinha e no mural. O dia em branco usa o número do Padrão; Padrão em branco é sem meta." {...av}>
      <div aria-hidden className={`rotulo hidden gap-2 border-t border-borda px-5 pb-1 pt-3 @[860px]:grid ${G}`}><span /><span className="text-right">Padrão</span>{DIAS_SEMANA.map(([d, nome]) => <span key={d} className="text-right">{nome.slice(0, 3)}</span>)}</div>
      {COLUNAS_META.map(([k, rot]) => {
        const [nome, sobre] = rot.replace(")", "").split(" (");
        return (
          <div key={k} className={`grid grid-cols-4 items-end gap-2 border-t border-borda px-5 py-3.5 @[860px]:items-center @[860px]:border-t-0 @[860px]:py-2 ${G}`}>
            <p className="col-span-4 text-[15.5px] font-semibold text-texto @[860px]:col-span-1">{nome}<span className="block text-[13.5px] font-normal text-texto-suave">{sobre}</span></p>
            {([["", "Padrão", "padrão"], ...DIAS_SEMANA.map(([d, dia]) => [`_${d}`, dia.slice(0, 3), dia] as const)] as const).map(([suf, curto, longo]) => (
              <label key={curto} className="block min-w-0">
                <span aria-hidden className="mb-1 block text-xs font-medium text-texto-suave @[860px]:hidden">{curto}</span>
                <input name={`meta_${k}${suf}`} aria-label={`Meta de ${nome}, ${longo.toLowerCase()}`} defaultValue={(suf ? metas.dias?.[suf.slice(1)]?.[k] : metas[k]) ?? ""} placeholder={suf && metas[k] ? String(metas[k]) : ""} inputMode="numeric" autoComplete="off" className={`campo w-full text-right font-numero ${CEL}`} />
              </label>
            ))}
          </div>
        );
      })}
    </Parte>
  );
}
