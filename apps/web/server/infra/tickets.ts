import {
  ChamadoRespostaSchema,
  EscritaChamadoRespostaSchema,
  ListaChamadosSchema,
  type Chamado,
  type Operacao,
  type Recibo,
} from "@nexo/shared";
import {
  CriarChamadoRequestSchema,
  AtualizarChamadoRequestSchema,
  ReabrirChamadoRequestSchema,
  SincronizarStatusRequestSchema,
} from "@nexo/shared";

const base = process.env.TICKETS_BASE_URL ?? "http://localhost:4000";

function headers(operacaoId?: string): HeadersInit {
  const token = process.env.TICKETS_SERVICE_TOKEN;
  if (!token) throw new Error("TICKETS_SERVICE_TOKEN não configurado.");
  return {
    "Content-Type": "application/json",
    "X-Service-Token": token,
    ...(operacaoId ? { "Idempotency-Key": operacaoId } : {}),
  };
}

async function request(path: string, init: RequestInit): Promise<Response> {
  return fetch(new URL(path, base), {
    ...init,
    signal: AbortSignal.timeout(3000),
    cache: "no-store",
  });
}

export async function listarChamadosDoDono(donoId: string): Promise<Chamado[]> {
  const response = await request(`/chamados?dono=${encodeURIComponent(donoId)}`, {
    headers: headers(),
  });
  if (!response.ok) throw new Error(`Consulta de chamados indisponível (${response.status}).`);
  return ListaChamadosSchema.parse(await response.json()).chamados;
}

export async function obterChamadoDoDono(numero: string, donoId: string): Promise<Chamado | null> {
  const response = await request(
    `/chamados/${encodeURIComponent(numero)}?dono=${encodeURIComponent(donoId)}`,
    { headers: headers() },
  );
  if (response.status === 404) return null;
  if (!response.ok) throw new Error(`Consulta de chamado indisponível (${response.status}).`);
  return ChamadoRespostaSchema.parse(await response.json()).chamado;
}

export async function executarOperacao(operacao: Operacao): Promise<Recibo> {
  const path =
    operacao.tipo === "criar_chamado"
      ? "/chamados"
      : operacao.tipo === "atualizar_chamado"
        ? `/chamados/${encodeURIComponent(String(operacao.payload.numeroChamado))}?dono=${encodeURIComponent(operacao.donoId)}`
        : operacao.tipo === "reabrir_chamado"
          ? `/chamados/${encodeURIComponent(String(operacao.payload.numeroChamado))}/reabrir?dono=${encodeURIComponent(operacao.donoId)}`
          : operacao.tipo === "sincronizar_status"
            ? `/chamados/${encodeURIComponent(String(operacao.payload.numeroChamado))}/transferir?dono=${encodeURIComponent(operacao.donoId)}`
            : null;
  if (!path) throw new Error(`Operação ${operacao.tipo} ainda não disponível no legado.`);
  const body =
    operacao.tipo === "criar_chamado"
      ? CriarChamadoRequestSchema.parse(operacao.payload)
      : operacao.tipo === "atualizar_chamado"
        ? AtualizarChamadoRequestSchema.parse({ texto: operacao.payload.texto })
        : operacao.tipo === "reabrir_chamado"
          ? ReabrirChamadoRequestSchema.parse({ motivo: operacao.payload.motivo })
          : SincronizarStatusRequestSchema.parse(operacao.payload);
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const response = await request(path, {
        method: operacao.tipo === "atualizar_chamado" ? "PATCH" : "POST",
        headers: headers(operacao.operacaoId),
        body: JSON.stringify(body),
      });
      if (response.ok) return EscritaChamadoRespostaSchema.parse(await response.json()).recibo;
      if (response.status === 404 || response.status === 409 || response.status === 400)
        throw new ErroDefinitivo(`Legado recusou operação (${response.status}).`);
      lastError = new Error(`Legado em verificação (${response.status}).`);
    } catch (error) {
      if (error instanceof ErroDefinitivo) throw error;
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 200 * (attempt + 1)));
  }
  throw new Error("Recibo pendente de verificação.", { cause: lastError });
}

export class ErroDefinitivo extends Error {}
