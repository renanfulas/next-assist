import { ConsoleApp } from "@/components/console-app";

export default async function ConsolePage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  const { preview } = await searchParams;
  return <ConsoleApp modoPrevia={preview === "1"} />;
}
