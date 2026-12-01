import { DemoChat } from "@/components/demo-chat";
import { LiveApp } from "@/components/live-app";
import type { PreviewState } from "@/components/chat-fixtures";
import { POLITICA } from "@/server/domain/regras";

const estados = new Set<PreviewState>([
  "rascunho",
  "verificando",
  "recibo",
  "vazio",
  "carregando",
  "erro",
  "atualizacao",
  "atualizacao_verificando",
  "atualizacao_recibo",
  "reabertura",
  "reabertura_recibo",
]);

export default async function Home({
  searchParams,
}: {
  searchParams: Promise<{ estado?: string; preview?: string }>;
}) {
  const { estado, preview } = await searchParams;
  if (preview === "1" || estado)
    return (
      <DemoChat
        estadoInicial={
          estado && estados.has(estado as PreviewState) ? (estado as PreviewState) : "rascunho"
        }
      />
    );
  return <LiveApp limiteMensagens={POLITICA.limiteMensagensSessao} />;
}
