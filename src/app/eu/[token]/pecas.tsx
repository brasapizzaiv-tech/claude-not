// Peças da tela inicial do app da equipe: o cartão de tarefa, o bloco de
// trabalho e o botão de "Meu espaço".
import Link from "next/link";

const Titulo = ({ children }: { children: React.ReactNode }) =>
  <h2 className="mb-2.5 font-numero text-[19px] font-bold leading-tight text-texto">{children}</h2>;

export function Grupo({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return <section><Titulo>{titulo}</Titulo>{children}</section>;
}

export function CartaoTarefa({ titulo, texto, extra, botao, href }: {
  titulo: string; texto: React.ReactNode; extra?: React.ReactNode; botao: string; href: string;
}) {
  return (
    <div className="cartao p-4">
      <div className="flex items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-base font-bold leading-snug text-texto">{titulo}</p>
          <p className="mt-0.5 text-sm text-texto-suave">{texto}</p>
        </div>
        <Link href={href} aria-label={`${botao}: ${titulo}`} className="btn-principal shrink-0">{botao}</Link>
      </div>
      {extra}
    </div>
  );
}

// Dois por linha; o que sobra sozinho na última ocupa a linha toda.
export const GRADE = "grid grid-cols-2 gap-2.5 [&>*:last-child:nth-child(odd)]:col-span-2";
export const BLOCO = "cartao flex min-h-[84px] min-w-0 flex-col items-start justify-center px-4 py-3 text-left transition hover:bg-superficie-suave";
export const BOTAO_MEU = "flex min-h-[52px] min-w-0 flex-col items-center justify-center rounded-controle bg-destaque px-3 py-2 text-center transition hover:brightness-95";

export function TextoBloco({ titulo, texto, alerta }: { titulo: string; texto: string; alerta?: boolean }) {
  return (
    <>
      <span className="text-base font-bold leading-tight text-texto">{titulo}</span>
      <span className={`mt-1 text-[13.5px] leading-tight ${alerta ? "font-semibold text-urgente-texto" : "text-texto-suave"}`}>{texto}</span>
    </>
  );
}

export function TextoMeu({ titulo, texto }: { titulo: string; texto?: string | null }) {
  return (
    <>
      <span className="text-[15px] font-semibold leading-tight text-texto">{titulo}</span>
      {texto && <span className="mt-0.5 text-[13px] leading-tight text-texto-suave">{texto}</span>}
    </>
  );
}
