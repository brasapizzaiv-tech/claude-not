// NUMERAÇÃO DAS MESAS DO SALÃO (05/12/2026).
//
// "qtd_mesas" (pdv_config) = quantas mesas a casa TEM. "mesas_puladas" =
// números que ela não usa: o Brasa pula o 13, então as 46 mesas vão de 1 a 47
// (…, 12, 14, 15, …). Tudo que lista mesa passa por aqui, pra o app do garçom,
// o salão e o painel mostrarem os mesmos números das plaquinhas.

/** "13" ou "13, 17" → os números que não existem no salão. */
export function lerMesasPuladas(valor: string | null | undefined): Set<number> {
  return new Set(
    String(valor ?? "")
      .split(/[^0-9]+/)
      .map((s) => Number(s))
      .filter((n) => Number.isInteger(n) && n >= 1 && n <= 999),
  );
}

/** Os números das mesas, na ordem: `qtd` mesas, pulando os que a casa não usa. */
export function numerosDasMesas(qtd: number, puladas: Set<number> = new Set()): number[] {
  const total = Math.max(0, Math.min(500, Math.round(Number(qtd) || 0)));
  const out: number[] = [];
  for (let n = 1; out.length < total && n <= 999; n++) if (!puladas.has(n)) out.push(n);
  return out;
}
