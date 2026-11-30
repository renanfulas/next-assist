import { DemoChat } from "@/components/demo-chat";
import type { PreviewState } from "@/components/chat-fixtures";

const estados = new Set<PreviewState>(["rascunho", "verificando", "recibo", "vazio", "carregando", "erro"]);

export default async function Home({ searchParams }: { searchParams: Promise<{ estado?: string }> }) {
  const estado = (await searchParams).estado;
  return <DemoChat estadoInicial={estado && estados.has(estado as PreviewState) ? estado as PreviewState : "rascunho"} />;
}
