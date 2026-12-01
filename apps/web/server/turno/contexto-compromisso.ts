import { FUSO_ATENDIMENTO } from "../domain/calendario";

/** Extrai apenas horário explicitamente ligado a hoje ou amanhã na mensagem atual. */
export function extrairCompromisso(texto: string, agora: Date): Date | null {
  if (!Number.isFinite(agora.getTime())) throw new Error("Instante inválido.");
  const trecho = texto.match(
    /\b(hoje|amanh[aã])\s+.{0,45}?(?:às|as)\s*(\d{1,2})(?::(\d{2}))?\s*h?\b/iu,
  );
  if (!trecho) return null;
  const inicio = trecho.index ?? 0;
  const contexto = texto.slice(Math.max(0, inicio - 70), inicio).toLocaleLowerCase("pt-BR");
  if (
    !/(?:reuni[aã]o|compromisso|apresenta[cç][aã]o|entrevista|entrega|preciso\s+(?:acessar|usar|participar))/iu.test(
      contexto,
    )
  )
    return null;
  const hora = Number(trecho[2]);
  const minuto = Number(trecho[3] ?? 0);
  if (hora > 23 || minuto > 59) return null;
  const partes = new Intl.DateTimeFormat("en-US", {
    timeZone: FUSO_ATENDIMENTO,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(agora);
  const ano = Number(partes.find((parte) => parte.type === "year")?.value);
  const mes = Number(partes.find((parte) => parte.type === "month")?.value);
  const dia = Number(partes.find((parte) => parte.type === "day")?.value);
  const diasDepois = trecho[1]?.toLocaleLowerCase("pt-BR").startsWith("amanh") ? 1 : 0;
  const diaLocal = new Date(Date.UTC(ano, mes - 1, dia + diasDepois));
  return new Date(
    `${diaLocal.toISOString().slice(0, 10)}T${String(hora).padStart(2, "0")}:${String(minuto).padStart(2, "0")}:00-03:00`,
  );
}
