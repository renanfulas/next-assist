import { NextResponse } from "next/server";

function recusa(): NextResponse {
  return NextResponse.json(
    { erro: { codigo: "ORIGEM_INVALIDA", mensagem: "Origem não permitida." } },
    { status: 403 },
  );
}

/**
 * Barra o pedido de escrita quando o cabeçalho Origin aponta para outro host — a defesa contra
 * CSRF cross-site (inclusive formulário com `enctype="text/plain"` imitando JSON).
 *
 * Sem Origin, deixa passar: ferramentas de linha de comando (fetch do Node, scripts/smoke-m1.mjs)
 * e os testes de API do Playwright não enviam esse cabeçalho, e um navegador real sempre o inclui
 * num POST — inclusive partindo de outro site. É aí que a checagem age de verdade.
 *
 * Compara só o host, não o protocolo: atrás do reverse proxy da VPS (docs/deploy.md), a conexão
 * chega ao Next em HTTP mesmo quando o visitante usou HTTPS, e comparar o esquema derrubaria
 * pedidos legítimos.
 */
export function origemPermitida(request: Request): NextResponse | null {
  const origem = request.headers.get("origin");
  if (!origem) return null;
  let hostDaOrigem: string;
  try {
    hostDaOrigem = new URL(origem).host;
  } catch {
    return recusa();
  }
  return hostDaOrigem === request.headers.get("host") ? null : recusa();
}
