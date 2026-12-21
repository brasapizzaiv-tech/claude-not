import { Bloco } from "@/components/esqueleto";

export default function Loading() {
  return (
    <div className="flex flex-col gap-4">
      <span role="status" className="sr-only">Carregando</span>
      <Bloco className="h-11 w-72 max-w-full" />
      <Bloco className="h-36 !rounded-cartao" />
      <Bloco className="h-72 !rounded-cartao" />
    </div>
  );
}
