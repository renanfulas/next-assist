import type { NextRequest } from "next/server";

export type PapelSessao = "funcionario" | "analista";

export function nomeCookie(papel: PapelSessao): string {
  return papel === "funcionario" ? "nexo_funcionario" : "nexo_analista";
}

export function idSessao(request: NextRequest, papel: PapelSessao): string | undefined {
  return request.cookies.get(nomeCookie(papel))?.value;
}
