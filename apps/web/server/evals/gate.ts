type Resultado = {
  id: string;
  status: "aprovado" | "divergente" | "pendente";
  desvios: string[];
  regressao: boolean;
};

// Só permanecem sem amostra os cenários que não correspondem exatamente ao corpus real.
// As duas pendências do kernel são exercitadas no PostgreSQL pelos E2E de M1.
const pendentesModelo = new Set([
  "confirmacao-dupla",
  "campo-obrigatorio-ausente",
  "chamado-outro-dono",
  "nota-analista",
  "consentimento-com-edicao",
]);
// O status 2,1,1 depende do recibo e da linha persistida no PostgreSQL. O teste
// services/tickets/test/status-m5-db.test.ts cobre essa integração; não há
// observação equivalente no kernel puro, portanto o eval permanece pendente.
const pendentesKernel = new Set([
  "confirmacao-dupla",
  "chamado-outro-dono",
  "m5-status-fora-de-ordem",
]);

export function violacoesDoGate(
  modelo: readonly Resultado[],
  kernel: readonly Resultado[],
  strict: boolean,
): string[] {
  const violacoes: string[] = [];
  for (const resultado of modelo) {
    if (resultado.status === "pendente") {
      if (!pendentesModelo.has(resultado.id))
        violacoes.push(`modelo ${resultado.id}: cenário novo sem observação`);
      continue;
    }
    if (resultado.regressao) violacoes.push(`modelo ${resultado.id}: regressão da ação gravada`);
    if (resultado.status === "divergente") {
      for (const desvio of resultado.desvios) violacoes.push(`modelo ${resultado.id}: ${desvio}`);
    }
  }
  for (const resultado of kernel) {
    if (resultado.status === "pendente") {
      if (!pendentesKernel.has(resultado.id))
        violacoes.push(`kernel ${resultado.id}: cenário novo sem observação`);
    } else if (resultado.status === "divergente") {
      violacoes.push(
        `kernel ${resultado.id}: ${resultado.desvios.join("; ") || "ação divergente"}`,
      );
    }
  }
  if (strict && [...modelo, ...kernel].some((resultado) => resultado.status !== "aprovado")) {
    violacoes.push("modo estrito exige todos os cenários aprovados");
  }
  return violacoes;
}
