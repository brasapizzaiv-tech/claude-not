"use client";

import { pinoUrl } from "@/lib/mapa-icones";

// Mapa dos pedidos ativos no GOOGLE MAPS (visual que o Rafael conhece: rua,
// satélite, Street View). Usa a chave de NAVEGADOR (GOOGLE_MAPS_BROWSER_KEY),
// que é pública por natureza e deve estar restrita ao domínio do sistema e à
// "Maps JavaScript API". Sem a chave, o board cai no OpenStreetMap (mapa.tsx).
import { useEffect, useRef, useState } from "react";
import type { PinoPedido, BoyPino } from "./mapa";
import { acompanharMotoboys, haQuanto } from "./acompanhar-motoboys";

const COR: Record<string, string> = {
  pendente: "#e11d48",
  aceito: "#2563eb",
  em_preparo: "#d97706",
  pronto: "#059669",
  saiu: "#4f46e5",
};

// Carrega o script do Google uma vez só (mesmo com o board remontando).
let carregando: Promise<void> | null = null;
function carregarGoogle(chave: string): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.maps?.Map) return Promise.resolve();
  if (carregando) return carregando;
  carregando = new Promise<void>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(chave)}&v=weekly&language=pt-BR&region=BR`;
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => { carregando = null; reject(new Error("Não carregou o Google Maps.")); };
    document.head.appendChild(s);
  });
  return carregando;
}

const NENHUM: BoyPino[] = [];

export function MapaPedidosGoogle({ pinos, origem, chave, boys = NENHUM }: {
  pinos: PinoPedido[];
  origem: { lat: number; lng: number } | null;
  chave: string;
  boys?: BoyPino[]; // entregadores (GPS do app), últimos 20 min
}) {
  const divRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<google.maps.Map | null>(null);
  const infoRef = useRef<google.maps.InfoWindow | null>(null);
  const [pronto, setPronto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  // A tela se atualiza de 30 em 30 s e manda listas novas com o mesmo conteúdo:
  // comparando o texto, os pinos só são refeitos quando algo mudou de verdade.
  const dados = JSON.stringify({ pinos, origem });
  // Mexeu no mapa (arrastou, deu zoom): o enquadramento passa a ser da pessoa.
  const mexeu = useRef(false);
  const boysRef = useRef(new Map<string, google.maps.Marker>());
  const segueRef = useRef<ReturnType<typeof acompanharMotoboys> | null>(null);

  useEffect(() => {
    let vivo = true;
    carregarGoogle(chave)
      .then(() => {
        if (!vivo || !divRef.current || mapRef.current) return;
        const centro = origem ?? (pinos[0] ? { lat: pinos[0].lat, lng: pinos[0].lng } : { lat: -29.591, lng: -51.16 });
        mapRef.current = new google.maps.Map(divRef.current, {
          center: centro,
          zoom: 14,
          mapTypeControl: true,
          streetViewControl: true,
          fullscreenControl: true,
          clickableIcons: false,
        });
        infoRef.current = new google.maps.InfoWindow();
        setPronto(true);
      })
      .catch((e: Error) => { if (vivo) setErro(e.message); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);

  function enquadrar() {
    const map = mapRef.current;
    if (!map) return;
    const lugares = [...pinos, ...boys];
    if (!lugares.length) return;
    const b = new google.maps.LatLngBounds();
    for (const p of lugares) b.extend({ lat: p.lat, lng: p.lng });
    if (origem) b.extend(origem);
    map.fitBounds(b, 60);
  }

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pronto) return;
    const { pinos, origem } = JSON.parse(dados) as { pinos: PinoPedido[]; origem: { lat: number; lng: number } | null };
    const marcadores: google.maps.Marker[] = [];
    const info = infoRef.current!;

    if (origem) {
      const m = new google.maps.Marker({
        map,
        position: origem,
        title: "Brasa · ponto de partida",
        icon: {
          url: pinoUrl("restaurante", 22),
          scaledSize: new google.maps.Size(22, 22),
          anchor: new google.maps.Point(11, 11),
        },
        zIndex: 1,
      });
      m.addListener("click", () => { info.setContent("<b>Brasa</b><br/>Ponto de partida"); info.open({ map, anchor: m }); });
      marcadores.push(m);
    }
    for (const p of pinos) {
      const cor = COR[p.status] ?? "#71717a";
      const m = new google.maps.Marker({
        map,
        position: { lat: p.lat, lng: p.lng },
        title: `#${p.numero ?? "—"} ${p.nome}`,
        icon: { path: google.maps.SymbolPath.CIRCLE, scale: 11, fillColor: cor, fillOpacity: 0.95, strokeColor: "#fff", strokeWeight: 2 },
        zIndex: 2,
      });
      m.addListener("click", () => {
        info.setContent(
          `<div style="font:13px system-ui;color:#222"><b>#${p.numero ?? "—"} ${esc(p.nome)}</b><br/>` +
          `${esc(p.bairro ?? "")}<br/>` +
          `Status: ${p.status.replace("_", " ")}${p.entregadorNome ? `<br/>Motoboy: ${esc(p.entregadorNome)}` : ""}<br/>` +
          `<a href="/delivery/${p.id}" style="color:#C78340;font-weight:600">abrir pedido →</a></div>`,
        );
        info.open({ map, anchor: m });
      });
      marcadores.push(m);
    }
    if (!mexeu.current) enquadrar();
    return () => { marcadores.forEach((m) => m.setMap(null)); info.close(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados, pronto]);

  // Entregadores: pino de bicicleta que anda sem parar (GPS do app).
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !pronto) return;
    const marcas = boysRef.current;
    const ultimo = new Map<string, { nome: string; ms: number }>();
    const segue = acompanharMotoboys({
      mover(id, nome, pos, ms) {
        ultimo.set(id, { nome, ms });
        const ja = marcas.get(id);
        if (ja) { ja.setPosition(pos); return; }
        const m = new google.maps.Marker({
          map,
          position: pos,
          title: nome,
          icon: { url: pinoUrl("entregador", 30), scaledSize: new google.maps.Size(30, 30), anchor: new google.maps.Point(15, 15) },
          zIndex: 3,
        });
        m.addListener("click", () => {
          const u = ultimo.get(id)!;
          infoRef.current!.setContent(`<div style="font:13px system-ui;color:#222"><b>${esc(u.nome)}</b><br/>${haQuanto(u.ms)}</div>`);
          infoRef.current!.open({ map, anchor: m });
        });
        marcas.set(id, m);
      },
      tirar(id) { marcas.get(id)?.setMap(null); marcas.delete(id); },
    });
    segueRef.current = segue;
    return () => { segueRef.current = null; segue.parar(); };
  }, [pronto]);
  useEffect(() => { segueRef.current?.conhecidos(boys); }, [boys, pronto]);

  return (
    <div>
      <div ref={divRef} onPointerDownCapture={() => { mexeu.current = true; }} onWheelCapture={() => { mexeu.current = true; }} className="h-[70vh] w-full overflow-hidden cartao bg-superficie-suave" />
      {erro && <p role="alert" className="mt-2 text-sm text-urgente-texto">{erro} Confira a chave do navegador (GOOGLE_MAPS_BROWSER_KEY) e a restrição de domínio.</p>}
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-texto-suave">
        {Object.entries({ pendente: "Pendente", aceito: "Aceito", em_preparo: "Em preparo", pronto: "Pronto", saiu: "Saiu" }).map(([k, lbl]) => (
          <span key={k} className="flex items-center gap-1">
            <span className="inline-block h-3 w-3 rounded-full" style={{ background: COR[k] }} /> {lbl}
          </span>
        ))}
        <button type="button" className="btn-mini" onClick={() => { mexeu.current = false; enquadrar(); }}>Mostrar tudo no mapa</button>
        <span className="ml-auto">Só pedidos de entrega com endereço localizado aparecem no mapa.</span>
      </div>
    </div>
  );
}

function esc(s: string) {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c] as string));
}
