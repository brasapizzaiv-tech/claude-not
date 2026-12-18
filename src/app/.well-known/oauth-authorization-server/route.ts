import { preflight, servidorDeLogin } from "@/lib/conector/descoberta";

// Descoberta do login do conector do Claude (RFC 8414), migration 0367.

export function GET(req: Request) {
  return servidorDeLogin(req);
}

export function OPTIONS() {
  return preflight();
}
