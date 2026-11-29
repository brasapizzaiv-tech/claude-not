import { AbasArea } from "@/components/abas-area";
import { ABAS_DELIVERY } from "@/lib/abas-areas";

// Delivery e App do delivery: todas as telas nas abas do topo (Etapa 3 do
// plano dos menus, 29/11/2026) — antes ficavam atrás da engrenagem do quadro
// e de botões dentro de outras telas (WhatsApp: Campanhas → Gatilhos → …).
export default function DeliveryLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <AbasArea conjuntos={ABAS_DELIVERY} />
      {children}
    </>
  );
}
