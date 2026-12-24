import { FechamentoFeito } from "./fechamento-feito";

// Por cima de todas as telas do Caixa: guarda a confirmação do fechamento, que
// não pode sumir quando a tela troca para "Nenhum caixa aberto".
export default function CaixaLayout({ children }: { children: React.ReactNode }) {
  return <FechamentoFeito>{children}</FechamentoFeito>;
}
