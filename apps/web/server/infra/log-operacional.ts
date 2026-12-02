type ContextoFalha = {
  etapa: string;
  conversaId?: string;
  turnoId?: string;
  operacaoId?: string;
};

/** Registra contexto técnico sem incluir entrada do funcionário, prompt, payload ou mensagem do erro. */
export function registrarFalhaOperacional(contexto: ContextoFalha, erro: unknown): void {
  const codigo =
    typeof erro === "object" && erro !== null && "code" in erro && typeof erro.code === "string"
      ? erro.code
      : undefined;
  console.error(
    JSON.stringify({
      evento: "falha_operacional",
      ...contexto,
      erro: erro instanceof Error ? erro.name : "ErroDesconhecido",
      ...(codigo ? { codigo } : {}),
    }),
  );
}
