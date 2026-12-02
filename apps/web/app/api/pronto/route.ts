import { NextResponse } from "next/server";
import { getWebPool } from "../../../server/infra/db";

export const runtime = "nodejs";

/** Prontidão: confirma que o banco da web responde antes de receber tráfego. */
export async function GET() {
  try {
    await getWebPool().query("SELECT 1");
    return NextResponse.json({ estado: "pronto" });
  } catch {
    return NextResponse.json(
      { erro: { codigo: "BANCO_INDISPONIVEL", mensagem: "Banco da web indisponível." } },
      { status: 503 },
    );
  }
}
