import { NextResponse } from "next/server";

export const runtime = "nodejs";

/** Vivacidade: responde sem tocar banco nem legado. Para o orquestrador decidir se reinicia o container. */
export function GET() {
  return NextResponse.json({ estado: "online" });
}
