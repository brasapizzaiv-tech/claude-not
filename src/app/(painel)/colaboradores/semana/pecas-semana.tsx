"use client";

/** Caixinha de marcar com 44px de toque; o texto ao lado também marca. */
export function Caixinha({ marcada, meio = false, rotulo, title, className = "", children, aoMudar }: {
  marcada: boolean;
  /** Só parte marcada (marcar todos). */
  meio?: boolean;
  /** Nome, quando não há texto ao lado. */
  rotulo?: string;
  title?: string;
  className?: string;
  children?: React.ReactNode;
  aoMudar: (v: boolean) => void;
}) {
  return (
    <label title={title} className={`flex min-h-11 cursor-pointer items-center gap-2.5 ${className}`}>
      <input type="checkbox" aria-label={rotulo} checked={marcada} ref={(el) => { if (el) el.indeterminate = meio; }}
        onChange={(e) => aoMudar(e.target.checked)} className="size-[22px] shrink-0 cursor-pointer accent-primaria" />
      {children}
    </label>
  );
}

/** Linha de conta: nome à esquerda, valor à direita. */
export function LinhaValor({ nome, forte = false, tom = "", children }: { nome: React.ReactNode; forte?: boolean; tom?: string; children: React.ReactNode }) {
  return (
    <div className={`flex items-baseline justify-between gap-3 py-1.5 text-[15px] ${forte ? "font-semibold text-texto" : "text-texto"}`}>
      <span className="min-w-0">{nome}</span>
      <span className={`shrink-0 font-numero font-semibold ${tom}`}>{children}</span>
    </div>
  );
}
