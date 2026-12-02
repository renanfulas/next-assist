/**
 * IP do cliente a partir dos cabeçalhos do reverse proxy (docs/deploy.md). Sem eles — dev local,
 * ou proxy mal configurado — cai num valor fixo: todo pedido sem IP identificável compartilha o
 * mesmo limitador, mais restritivo para todos em vez de sem limite para ninguém.
 */
export function ipDoCliente(request: Request): string {
  const encaminhado = request.headers.get("x-forwarded-for");
  if (encaminhado) {
    const primeiro = encaminhado.split(",")[0]?.trim();
    if (primeiro) return primeiro;
  }
  return request.headers.get("x-real-ip") ?? "ip-desconhecido";
}
