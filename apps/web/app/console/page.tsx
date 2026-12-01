import { ConsoleApp } from "@/components/console-app";
import { POLITICA } from "@/server/domain/regras";

export default async function ConsolePage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const { preview } = await searchParams;
  return (
    <ConsoleApp modoPrevia={preview === "1"} limiteMensagens={POLITICA.limiteMensagensSessao} />
  );
}
