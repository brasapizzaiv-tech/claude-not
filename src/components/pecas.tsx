import Link from "next/link";
import { Icone, type NomeIcone } from "@/components/icone";

// As peças do painel (Etapa 2 da atualização, dez/2026).
//
// As classes já existiam no globals.css, mas cada tela montava a sua à mão, e
// cada uma saía um pouco diferente (quatro formatos de filtro, botão final em
// cinco cores). Aqui a peça vem pronta; a cara continua morando no globals.css.
//
//   <Botao tipo="principal" icone="novo">Nova forma</Botao>
//   <Campo rotulo="Nome" dica="Como aparece no caixa"><input className="campo w-full" /></Campo>
//   <Etiqueta tom="ok">Pago</Etiqueta>
//   <Filtro ativo={aba === "a"} contador={3} aoClicar={...}>Em aberto</Filtro>
//   <Tabela rotulo="Contas a pagar"><thead>…</thead><tbody>…</tbody></Tabela>
//
// Os outros três moram em arquivo próprio:
//   <Enviar> e <BotaoAcao> (enviar.tsx)  botão que chama o servidor
//   <Chave> (chave.tsx)                  liga/desliga
//   <Janela> e <QuadroJanela> (janela.tsx)

// ---------- Botão ----------
/** principal: a ação final da tela, laranja (um por tela ou janela).
 *  secundario: as outras ações. grafite: a ação que se repete em cada linha
 *  (Pagar, Aprovar). mini: ação na linha da lista, Cancelar, Voltar.
 *  icone: só o desenho (pede aria-label). foco: dentro do cartão invertido. */
export type TipoBotao = "principal" | "secundario" | "grafite" | "mini" | "icone" | "foco";

export function classeBotao(tipo: TipoBotao, perigo = false): string {
  return `btn-${tipo}${perigo ? " btn-perigo" : ""}`;
}

type BotaoProps = {
  tipo?: TipoBotao;
  /** Some de vez (Excluir): letra vermelha; no principal, vermelho cheio. */
  perigo?: boolean;
  icone?: NomeIcone;
  /** Com endereço vira link (mesma cara). */
  href?: string;
  children?: React.ReactNode;
  className?: string;
  title?: string;
  disabled?: boolean;
  onClick?: () => void;
  "aria-label"?: string;
};

/** Botão que só mexe na tela ou leva a outra. Se chama o servidor, use <Enviar> ou <BotaoAcao>. */
export function Botao({ tipo = "secundario", perigo, icone, href, children, className = "", disabled, onClick, ...resto }: BotaoProps) {
  const cls = `${classeBotao(tipo, perigo)} ${className}`;
  const dentro = <>{icone && <Icone nome={icone} tamanho={tipo === "icone" ? 18 : 16} />}{children}</>;
  if (href && !disabled) return <Link href={href} className={cls} onClick={onClick} {...resto}>{dentro}</Link>;
  return <button type="button" className={cls} disabled={disabled} onClick={onClick} {...resto}>{dentro}</button>;
}

// ---------- Campo ----------
/** Nome em cima, campo dentro, dica e erro embaixo. O campo é o filho (input,
 *  select ou textarea com className="campo"); o nome já fica ligado a ele. */
export function Campo({ rotulo, dica, erro, className = "", children }: { rotulo: string; dica?: React.ReactNode; erro?: string | null; className?: string; children: React.ReactNode }) {
  return (
    <div className={className}>
      <label className="block">
        <span className="mb-1 block text-xs font-medium text-texto-suave">{rotulo}</span>
        {children}
      </label>
      {dica && <p className="mt-1 text-xs text-texto-fraco">{dica}</p>}
      {erro && <p role="alert" className="mt-1 text-xs font-semibold text-urgente-texto">{erro}</p>}
    </div>
  );
}

// ---------- Etiqueta ----------
export type TomEtiqueta = "marca" | "ok" | "urgente" | "urgente-solido" | "aviso" | "info" | "neutra" | "grafite";

export function Etiqueta({ tom = "marca", icone, title, className = "", children }: { tom?: TomEtiqueta; icone?: NomeIcone; title?: string; className?: string; children: React.ReactNode }) {
  return (
    <span title={title} className={`pilula ${tom === "marca" ? "" : `pilula-${tom}`} ${className}`}>
      {icone && <Icone nome={icone} tamanho={13} />}
      {children}
    </span>
  );
}

// ---------- Filtro ----------
/** Fileira de filtros: quebra pra linha de baixo, ou rola pro lado no celular com `rola`. */
export function Filtros({ rotulo, rola = false, className = "", children }: { rotulo: string; rola?: boolean; className?: string; children: React.ReactNode }) {
  return <div role="group" aria-label={rotulo} className={`flex gap-2 ${rola ? "overflow-x-auto pb-1" : "flex-wrap"} ${className}`}>{children}</div>;
}

/** Um filtro em pílula. Com `href` é link (o filtro fica no endereço); sem, é botão. */
export function Filtro({ ativo, contador, urgente, href, aoClicar, icone, title, children }: {
  ativo: boolean;
  /** Quantos tem. Zero também aparece; não passe se não houver conta. */
  contador?: number;
  /** Contador vermelho: tem coisa esperando. */
  urgente?: boolean;
  href?: string;
  aoClicar?: () => void;
  icone?: NomeIcone;
  title?: string;
  children: React.ReactNode;
}) {
  const dentro = (
    <>
      {icone && <Icone nome={icone} tamanho={16} />}
      {children}
      {contador !== undefined && <span className={`filtro-contador ${urgente ? "filtro-contador-urgente" : ""}`}>{contador.toLocaleString("pt-BR")}</span>}
    </>
  );
  return href
    ? <Link href={href} title={title} aria-current={ativo ? "page" : undefined} className="filtro shrink-0">{dentro}</Link>
    : <button type="button" title={title} aria-pressed={ativo} onClick={aoClicar} className="filtro shrink-0">{dentro}</button>;
}

// ---------- Tabela ----------
/** Tabela dentro do cartão. Se não couber, rola DENTRO do cartão (a página nunca
 *  vaza) e o teclado também rola. Célula de número: className="num". */
export function Tabela({ rotulo, larguraMinima, className = "", children }: { rotulo: string; larguraMinima?: number; className?: string; children: React.ReactNode }) {
  return (
    <div className={`cartao overflow-x-auto ${className}`} tabIndex={0} role="region" aria-label={`${rotulo} (role para os lados se precisar)`}>
      <table className="tabela" style={larguraMinima ? { minWidth: larguraMinima } : undefined}>{children}</table>
    </div>
  );
}
