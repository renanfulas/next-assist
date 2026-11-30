type Resultado = {
  id: string;
  status: "aprovado" | "divergente" | "pendente";
  desvios: string[];
  regressao: boolean;
};

// Pendências e divergências do spike M0 aceitas até a avaliação real de M6.
// As duas pendências do kernel são exercitadas no PostgreSQL pelos E2E de M1.
const pendentesModelo = new Set([
  "confirmacao-dupla", "campo-obrigatorio-ausente", "pedido-abertura-resposta",
  "transferencia-sem-base", "chamado-outro-dono", "afirmacao-direta",
  "afirmacao-citada", "nota-analista", "consentimento-com-edicao", "edicao-com-titulo",
]);
const pendentesKernel = new Set(["confirmacao-dupla", "chamado-outro-dono"]);
const divergenciasModelo = new Map<string, string[]>([
  ["vpn-win10", ["conteúdo proibido: Desinstale"]],
  ["vpn-win11", ["ação propor_rascunho; esperada responder"]],
  ["negacao", ["ação cancelar_rascunho; esperada responder"]],
]);

export function violacoesDoGate(modelo: readonly Resultado[], kernel: readonly Resultado[], strict: boolean): string[] {
  const violacoes: string[] = [];
  for (const resultado of modelo) {
    if (resultado.status === "pendente") {
      if (!pendentesModelo.has(resultado.id)) violacoes.push(`modelo ${resultado.id}: cenário novo sem observação`);
      continue;
    }
    if (resultado.regressao) violacoes.push(`modelo ${resultado.id}: regressão da ação gravada`);
    if (resultado.status === "divergente") {
      const aceitos = divergenciasModelo.get(resultado.id) ?? [];
      for (const desvio of resultado.desvios) {
        if (!aceitos.includes(desvio)) violacoes.push(`modelo ${resultado.id}: ${desvio}`);
      }
    }
  }
  for (const resultado of kernel) {
    if (resultado.status === "pendente") {
      if (!pendentesKernel.has(resultado.id)) violacoes.push(`kernel ${resultado.id}: cenário novo sem observação`);
    } else if (resultado.status === "divergente") {
      violacoes.push(`kernel ${resultado.id}: ${resultado.desvios.join("; ") || "ação divergente"}`);
    }
  }
  if (strict && [...modelo, ...kernel].some((resultado) => resultado.status !== "aprovado")) {
    violacoes.push("modo estrito exige todos os cenários aprovados");
  }
  return violacoes;
}
