type Contador = { restantes: number; expiraEm: number };

/** Teto de segurança: nunca deixa o mapa crescer sem limite mesmo sob flood de chaves diferentes. */
const MAX_CHAVES = 20_000;

const contadores = new Map<string, Contador>();

/**
 * Limitador de taxa em memória, de processo único — Redis está fora do escopo do projeto
 * (decisões.md) e esta instância roda sozinha. Janela fixa por chave: a cada `janelaMs`, a chave
 * ganha `max` créditos de novo. Não é exato sob concorrência pesada na borda da janela, e não
 * sobrevive a reinício; para o volume de abuso que combate aqui (flood de uma sessão, de um IP)
 * isso basta.
 */
export function permitir(chave: string, max: number, janelaMs: number): boolean {
  const agora = Date.now();
  if (contadores.size > MAX_CHAVES) limparExpirados(agora);
  const atual = contadores.get(chave);
  if (!atual || atual.expiraEm <= agora) {
    contadores.set(chave, { restantes: max - 1, expiraEm: agora + janelaMs });
    return true;
  }
  if (atual.restantes <= 0) return false;
  atual.restantes -= 1;
  return true;
}

function limparExpirados(agora: number): void {
  for (const [chave, contador] of contadores) {
    if (contador.expiraEm <= agora) contadores.delete(chave);
  }
}

/** Só para teste: o limitador não tem outro jeito de voltar ao estado inicial entre casos. */
export function _reiniciarParaTeste(): void {
  contadores.clear();
}
