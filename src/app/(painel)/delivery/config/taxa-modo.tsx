"use client";

import Link from "next/link";
import { useState } from "react";
import type { ModoTaxa } from "@/lib/delivery-areas";

// "Como cobrar a entrega": por área OU pela distância — nunca os dois (pedido
// do Rafael, 07/12/2026). Só aparecem os campos do jeito escolhido; os do outro
// ficam guardados como estavam (o servidor não mexe no que não veio).
export function TaxaModoConfig({ modo: inicial, taxaBase, precoKm, raioMaxKm, areasAtivas }: {
  modo: ModoTaxa; taxaBase: number; precoKm: number; raioMaxKm: number; areasAtivas: number;
}) {
  const [modo, setModo] = useState<ModoTaxa>(inicial);
  const opcao = (valor: ModoTaxa, titulo: string, texto: string) => (
    <label className={`flex min-h-11 cursor-pointer items-start gap-2.5 rounded-controle p-3 ${modo === valor ? "bg-destaque shadow-[inset_0_0_0_2px_var(--marca-primaria)]" : "bg-superficie-suave"}`}>
      <input type="radio" name="taxa_modo" value={valor} checked={modo === valor} onChange={() => setModo(valor)} className="mt-0.5 h-5 w-5 accent-orange-600" />
      <span className="text-sm">
        <span className="font-semibold text-texto">{titulo}</span>
        <span className="block text-xs text-texto-suave">{texto}</span>
      </span>
    </label>
  );
  return (
    <fieldset className="cartao space-y-3 p-4">
      <legend className="rotulo">Como cobrar a entrega</legend>
      <div className="grid gap-2 sm:grid-cols-2">
        {opcao("area", "Por área de entrega", "Cada área desenhada no mapa tem o seu valor. Endereço fora de todas = não entregamos.")}
        {opcao("distancia", "Pela distância", "Taxa base + valor por km até o restaurante.")}
      </div>
      {modo === "area" ? (
        <p className="text-sm text-texto-suave">
          {areasAtivas > 0
            ? <>Valendo {areasAtivas} {areasAtivas === 1 ? "área" : "áreas"}. Os valores e os desenhos ficam em <Link href="/delivery/areas" className="link">Áreas de entrega</Link>.</>
            : <span className="text-urgente-texto">Nenhuma área desenhada ainda: a taxa não vai calcular. Desenhe em <Link href="/delivery/areas" className="link">Áreas de entrega</Link>.</span>}
        </p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="taxa_base" className="text-sm font-semibold">Taxa base (R$)</label>
              <input id="taxa_base" name="taxa_base" defaultValue={taxaBase} inputMode="decimal" className="campo mt-1 w-full" />
              <p className="mt-1 text-xs text-texto-suave">Valor fixo somado a toda entrega.</p>
            </div>
            <div>
              <label htmlFor="preco_km" className="text-sm font-semibold">Valor por km (R$)</label>
              <input id="preco_km" name="preco_km" defaultValue={precoKm} inputMode="decimal" className="campo mt-1 w-full" />
              <p className="mt-1 text-xs text-texto-suave">Multiplicado pela distância.</p>
            </div>
            <div>
              <label htmlFor="raio_max_km" className="text-sm font-semibold">Raio máximo (km)</label>
              <input id="raio_max_km" name="raio_max_km" defaultValue={raioMaxKm} inputMode="decimal" className="campo mt-1 w-full" />
              <p className="mt-1 text-xs text-texto-suave">0 = sem limite. Avisa se o endereço passar disso.</p>
            </div>
          </div>
          <p className="rounded-controle bg-superficie-suave p-3 text-sm"><b>Exemplo:</b> taxa base R$ 4,00 + R$ 1,50/km. Um endereço a 2 km fica <b>R$ 7,00</b>.</p>
          {areasAtivas > 0 && <p className="text-xs text-texto-suave">As {areasAtivas} áreas desenhadas no mapa ficam guardadas, mas não valem enquanto a cobrança for pela distância.</p>}
        </>
      )}
    </fieldset>
  );
}
