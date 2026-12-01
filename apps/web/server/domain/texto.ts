const segmentador = new Intl.Segmenter("pt-BR", { granularity: "grapheme" });

/**
 * Corta o texto em até `maximo` unidades UTF-16 sem partir um caractere visível ao meio.
 * `slice` pode separar as duas metades de um emoji, e o Postgres recusa o resultado no jsonb.
 */
export function cortarTexto(texto: string, maximo: number): string {
  if (texto.length <= maximo) return texto;
  let resultado = "";
  for (const { segment } of segmentador.segment(texto)) {
    if (resultado.length + segment.length > maximo) break;
    resultado += segment;
  }
  return resultado.trimEnd();
}
