import { preflight, recursoProtegido } from "@/lib/conector/descoberta";

export function GET(req: Request) {
  return recursoProtegido(req);
}

export function OPTIONS() {
  return preflight();
}
