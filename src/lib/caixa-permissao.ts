// Quem vê o movimento do caixa ainda ABERTO (totais por forma, dinheiro na
// gaveta): só o dono e o Financeiro (Rafael, 25/12/2026). Quem conta a gaveta
// não pode saber quanto deveria ter.
export const veTotaisDoCaixa = (perfil: { papel: string | null; permissoes: string[] | null } | null | undefined) =>
  !!perfil && (perfil.papel === "dono" || (perfil.permissoes ?? []).includes("financeiro"));
