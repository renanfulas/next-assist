function normalizar(texto: string): string {
  return texto.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ").trim();
}

export function fragmentosSemCitacoes(texto: string): string[] {
  const semCitacoes = texto
    .replace(/^\s*>.*$/gm, " ")
    .replace(/"[^"]*"|“[^”]*”|'[^']*'|‘[^’]*’|`[^`]*`/g, " ");
  return semCitacoes.split(/[.!?;,\n]+/).map(normalizar).filter(Boolean);
}

export function negadoAntes(fragmento: string, inicio: number): boolean {
  const antes = fragmento.slice(0, inicio);
  return /\b(?:nao|nunca|jamais)(?:\s+\w+){0,3}\s*$/.test(antes);
}
