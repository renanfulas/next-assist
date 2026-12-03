import React from "react";
import type { EvidenceView } from "./chat-types";

export type TrechoVisual = { texto: string; campo: string | null };

/** Segmenta só trechos conferidos pelo servidor; React escapa o texto ao renderizar. */
export function segmentarEvidencias(
  texto: string,
  evidencias: readonly EvidenceView[],
): TrechoVisual[] {
  const marcacoes: Array<{ inicio: number; fim: number; campo: string }> = [];
  for (const evidencia of evidencias) {
    if (!evidencia.verificada || !evidencia.trecho) continue;
    let inicio = texto.indexOf(evidencia.trecho);
    while (inicio !== -1) {
      marcacoes.push({ inicio, fim: inicio + evidencia.trecho.length, campo: evidencia.campo });
      inicio = texto.indexOf(evidencia.trecho, inicio + evidencia.trecho.length);
    }
  }
  marcacoes.sort((a, b) => a.inicio - b.inicio || b.fim - a.fim);
  const partes: TrechoVisual[] = [];
  let cursor = 0;
  for (const marcacao of marcacoes) {
    if (marcacao.inicio < cursor) continue;
    if (marcacao.inicio > cursor)
      partes.push({ texto: texto.slice(cursor, marcacao.inicio), campo: null });
    partes.push({ texto: texto.slice(marcacao.inicio, marcacao.fim), campo: marcacao.campo });
    cursor = marcacao.fim;
  }
  if (cursor < texto.length || partes.length === 0)
    partes.push({ texto: texto.slice(cursor), campo: null });
  return partes;
}

export function TextoComEvidencias({
  texto,
  evidencias,
}: {
  texto: string;
  evidencias: readonly EvidenceView[];
}) {
  return (
    <>
      {segmentarEvidencias(texto, evidencias).map((parte, indice) =>
        parte.campo ? (
          <mark
            className="evidence-mark"
            title={`Evidência: ${parte.campo}`}
            key={`${indice}-${parte.campo}`}
          >
            {parte.texto}
          </mark>
        ) : (
          <span key={indice}>{parte.texto}</span>
        ),
      )}
    </>
  );
}
