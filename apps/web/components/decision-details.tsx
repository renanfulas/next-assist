"use client";

import { RegistroDeDecisaoSchema, type RegistroDeDecisao } from "@nexo/shared";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { z } from "zod";
import type { DecisionView } from "./chat-types";

const RespostaDetalheSchema = z.object({ registro: RegistroDeDecisaoSchema });
const ResultadoReplaySchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("indisponivel"), motivo: z.string() }),
  z.object({ status: z.literal("igual"), diferencas: z.array(z.string()) }),
  z.object({ status: z.literal("divergente"), diferencas: z.array(z.string()) }),
]);
type ResultadoReplay = z.infer<typeof ResultadoReplaySchema>;

async function carregarJson(url: string): Promise<unknown> {
  const resposta = await fetch(url, { cache: "no-store", credentials: "same-origin" });
  if (!resposta.ok) throw new Error(`HTTP ${resposta.status}`);
  return (await resposta.json()) as unknown;
}

function linha(rotulo: string, valor: string) {
  return (
    <p className="decision-line">
      <strong>{rotulo}</strong>
      <span>{valor}</span>
    </p>
  );
}

function EstadoReplay({
  resultado,
  carregando,
  erro,
}: {
  resultado: ResultadoReplay | null;
  carregando: boolean;
  erro: boolean;
}) {
  if (carregando) return <span role="status">Verificando…</span>;
  if (erro) return <span role="alert">Não foi possível verificar o replay.</span>;
  if (!resultado) return <span>Replay não iniciado.</span>;
  if (resultado.status === "igual") return <span role="status">Decisão reproduzida</span>;
  if (resultado.status === "divergente")
    return <span role="alert">Divergência: {resultado.diferencas.join(", ")}</span>;
  return <span role="status">Indisponível: {resultado.motivo}</span>;
}

function RaioX({
  decisao,
  detalhe,
  detalheErro,
  replay,
  replayErro,
  carregando,
  onClose,
  onRetry,
}: {
  decisao: DecisionView;
  detalhe: RegistroDeDecisao | null;
  detalheErro: boolean;
  replay: ResultadoReplay | null;
  replayErro: boolean;
  carregando: boolean;
  onClose: () => void;
  onRetry: () => void;
}) {
  const fecharRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    fecharRef.current?.focus();
    function aoTeclado(evento: KeyboardEvent) {
      if (evento.key === "Escape") onClose();
    }
    document.addEventListener("keydown", aoTeclado);
    return () => document.removeEventListener("keydown", aoTeclado);
  }, [onClose]);

  return (
    <div className="decision-overlay">
      <button
        type="button"
        className="decision-backdrop"
        onClick={onClose}
        aria-label="Fechar painel Raio-X"
      />
      <aside
        className="decision-panel"
        role="dialog"
        aria-modal="true"
        aria-label="Raio-X do turno"
      >
        <header className="decision-panel-head">
          <div>
            <span className="decision-overline">Transparência do atendimento</span>
            <h2>Raio-X do turno</h2>
          </div>
          <button
            type="button"
            ref={fecharRef}
            className="decision-close"
            onClick={onClose}
            aria-label="Fechar Raio-X"
          >
            ×
          </button>
        </header>
        <div className="decision-panel-content">
          <p className="decision-turn-id">Turno {decisao.turnoId}</p>
          <section aria-label="Interpretação do modelo" className="decision-section">
            <h3>
              1. O modelo interpretou <span className="decision-origin decision-origin-ia">IA</span>
            </h3>
            {linha("Entendeu", decisao.resumo ?? "Sem resumo registrado.")}
            {linha("Proposta do modelo", decisao.proposta ?? "Sem proposta do modelo.")}
            {detalhe?.entendeu?.dados.length ? (
              <div className="decision-evidence">
                <strong>Dados e evidências</strong>
                <ul>
                  {detalhe.entendeu.dados.map((dado, indice) => {
                    const evid = decisao.evidencias?.find(
                      (item) => item.campo === dado.campo && item.trecho === dado.evidencia?.trecho,
                    );
                    return (
                      <li key={`${dado.campo}-${indice}`}>
                        <b>{dado.campo}</b>: {dado.valor || "Não informado"}
                        <span
                          className={
                            evid?.verificada
                              ? "evidence-state-verified"
                              : "evidence-state-unverified"
                          }
                        >
                          {evid?.verificada
                            ? `Trecho conferido: “${evid.trecho}”`
                            : "Sem evidência verificada"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : null}
            {decisao.descartes.length > 0 && (
              <div>
                <strong>Considerou e descartou</strong>
                <ul>
                  {decisao.descartes.map((item, indice) => (
                    <li key={`${item.oQue}-${indice}`}>
                      <b>{item.oQue}:</b> {item.motivo}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
          <section aria-label="Autorização do kernel" className="decision-section">
            <h3>
              2. O kernel decidiu{" "}
              <span className="decision-origin decision-origin-rule">Regra</span>
            </h3>
            {linha("Ação autorizada", decisao.autorizacao ?? "Nenhuma ação autorizada.")}
            {decisao.regras.length > 0 && (
              <div>
                <strong>Regras aplicadas</strong>
                <ul>
                  {decisao.regras.map((regra) => (
                    <li key={regra.id}>
                      <b>{regra.nome}:</b> {regra.texto}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {decisao.correcoes.length > 0 && (
              <div>
                <strong>Corrigido pelas regras</strong>
                <ul>
                  {decisao.correcoes.map((item, indice) => (
                    <li key={indice}>
                      {item.proposto} → {item.aplicado} ({item.regra})
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {linha(
              "Operação planejada",
              decisao.operacoes.length
                ? decisao.operacoes.map((op) => `${op.tipo} (${op.id})`).join("; ")
                : "Nenhuma escrita autorizada.",
            )}
          </section>
          <section aria-label="Resultado do serviço" className="decision-section">
            <h3>
              3. Resultado real{" "}
              <span className="decision-origin decision-origin-service">Serviço</span>
            </h3>
            <p>
              {decisao.recibos.length
                ? decisao.recibos
                    .map((recibo) => `${recibo.resultado}: ${recibo.numeroChamado ?? "sem número"}`)
                    .join("; ")
                : decisao.operacoes.length
                  ? "Aguardando recibo do serviço de chamados."
                  : "Este turno não pediu escrita ao serviço de chamados."}
            </p>
          </section>
          <section aria-label="Segurança e alternativas" className="decision-section">
            <h3>Segurança e alternativas</h3>
            {linha(
              decisao.seguranca ? "Indicador heurístico" : "Confiança informada pelo modelo",
              decisao.seguranca
                ? `${Math.round(decisao.seguranca.valor * 100)}%`
                : decisao.confianca === null
                  ? "Não medida"
                  : `${Math.round(decisao.confianca * 100)}%`,
            )}
            {decisao.seguranca?.componentes.length ? (
              <ul>
                {decisao.seguranca.componentes.map((item, indice) => (
                  <li key={`${item.rotulo}-${indice}`}>
                    {item.rotulo}: {item.delta > 0 ? "+" : ""}
                    {item.delta}
                  </li>
                ))}
              </ul>
            ) : null}
            {decisao.contrafactuais?.length ? (
              <div>
                <strong>O que mudaria a decisão</strong>
                <ul>
                  {decisao.contrafactuais.map((item, indice) => (
                    <li key={indice}>
                      {item.se}, então {item.entao}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p>Não há alternativa calculada para este turno.</p>
            )}
          </section>
          <section aria-label="Dados técnicos" className="decision-section">
            <h3>Dados técnicos</h3>
            {detalhe ? (
              <>
                <div>
                  <strong>Consultas</strong>
                  <ul>
                    {detalhe.consultou.map((item, indice) => (
                      <li key={`${item.etapa}-${indice}`}>
                        {item.etapa}: {item.resumo} · {item.ms} ms
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <strong>Latência</strong>
                  <ul>
                    {Object.entries(detalhe.latencia).map(([etapa, ms]) => (
                      <li key={etapa}>
                        {etapa}: {ms} ms
                      </li>
                    ))}
                  </ul>
                </div>
                {linha(
                  "Uso do modelo",
                  `${detalhe.custo.tokensEntrada} tokens de entrada · ${detalhe.custo.tokensSaida} de saída · ${detalhe.custo.cacheados} cacheados`,
                )}
                {linha(
                  "Custo faturado",
                  detalhe.custo.usd === null
                    ? "Não informado pelo provedor"
                    : `US$ ${detalhe.custo.usd}`,
                )}
                {linha(
                  "Versões",
                  `Contrato ${detalhe.versaoContrato}; regras ${detalhe.versaoRegras}; prompt ${detalhe.versaoPrompt ?? "não usado"}; modelo ${detalhe.modelo ?? "não usado"}`,
                )}
                <details className="decision-json">
                  <summary>Registro JSON</summary>
                  <pre>{JSON.stringify(detalhe, null, 2)}</pre>
                </details>
              </>
            ) : detalheErro ? (
              <p role="alert">Não foi possível carregar o Registro de Decisão.</p>
            ) : (
              <p role="status">Carregando Registro de Decisão…</p>
            )}
          </section>
          <section aria-label="Replay da decisão" className="decision-section">
            <h3>Replay</h3>
            <p>
              <EstadoReplay resultado={replay} carregando={carregando} erro={replayErro} />
            </p>
            {(detalheErro || replayErro) && (
              <button type="button" className="secondary-button" onClick={onRetry}>
                Tentar novamente
              </button>
            )}
          </section>
        </div>
      </aside>
    </div>
  );
}

export function DecisionDetails({
  decisao,
  analista = false,
}: {
  decisao: DecisionView;
  analista?: boolean;
}) {
  const [aberto, setAberto] = useState(false);
  const [raioX, setRaioX] = useState(false);
  const [detalhe, setDetalhe] = useState<RegistroDeDecisao | null>(null);
  const [detalheErro, setDetalheErro] = useState(false);
  const [replay, setReplay] = useState<ResultadoReplay | null>(null);
  const [replayErro, setReplayErro] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const botaoRaioX = useRef<HTMLButtonElement>(null);

  async function carregar() {
    setCarregando(true);
    setDetalheErro(false);
    setReplayErro(false);
    const url = `/api/decisoes/${encodeURIComponent(decisao.turnoId)}`;
    const papel = analista ? "?papel=analista" : "";
    const [registroResult, replayResult] = await Promise.allSettled([
      carregarJson(`${url}${papel}`).then((body) => RespostaDetalheSchema.parse(body).registro),
      carregarJson(`${url}/replay${papel}`).then((body) => ResultadoReplaySchema.parse(body)),
    ]);
    if (registroResult.status === "fulfilled") setDetalhe(registroResult.value);
    else setDetalheErro(true);
    if (replayResult.status === "fulfilled") setReplay(replayResult.value);
    else setReplayErro(true);
    setCarregando(false);
  }

  function abrirRaioX() {
    setRaioX(true);
    if ((!detalhe || !replay) && !carregando) void carregar();
  }

  const fecharRaioX = useCallback(() => {
    setRaioX(false);
    requestAnimationFrame(() => botaoRaioX.current?.focus());
  }, []);

  return (
    <div className="decision-wrap">
      <button
        type="button"
        className="decision-toggle"
        onClick={() => setAberto((atual) => !atual)}
        aria-expanded={aberto}
      >
        Por quê?
      </button>
      {aberto && (
        <section className="decision-card" aria-label="Por que o Nexo decidiu assim">
          <h3>Como chegamos a esta resposta</h3>
          {linha("Entendeu", decisao.resumo ?? "Sem resumo registrado neste turno.")}
          <div className="decision-brief-grid">
            {linha("Proposta do modelo", decisao.proposta ?? "Sem proposta do modelo.")}
            {linha("Decisão do kernel", decisao.autorizacao ?? "Nenhuma ação autorizada.")}
          </div>
          {decisao.regras[0] && (
            <p className="decision-brief-item">
              <strong>Regra aplicada</strong>
              <span>
                <b>{decisao.regras[0].nome}:</b> {decisao.regras[0].texto}
              </span>
            </p>
          )}
          {decisao.descartes[0] && (
            <p className="decision-brief-item">
              <strong>O que foi descartado</strong>
              <span>
                <b>{decisao.descartes[0].oQue}:</b> {decisao.descartes[0].motivo}
              </span>
            </p>
          )}
          {decisao.correcoes[0] && (
            <p className="decision-brief-item">
              <strong>Corrigido pelas regras</strong>
              <span>
                {decisao.correcoes[0].proposto} → {decisao.correcoes[0].aplicado}
              </span>
            </p>
          )}
          <div className="decision-brief-footer">
            <span>
              <b>{decisao.seguranca ? "Indicador heurístico" : "Confiança do modelo"}</b>{" "}
              {decisao.seguranca
                ? `${Math.round(decisao.seguranca.valor * 100)}%`
                : decisao.confianca === null
                  ? "não medida"
                  : `${Math.round(decisao.confianca * 100)}%`}
            </span>
            {decisao.contrafactuais?.[0] && (
              <span>
                <b>O que mudaria:</b> {decisao.contrafactuais[0].se}, então{" "}
                {decisao.contrafactuais[0].entao}
              </span>
            )}
            <button ref={botaoRaioX} type="button" className="decision-toggle" onClick={abrirRaioX}>
              Raio-X
            </button>
          </div>
        </section>
      )}
      {raioX && (
        <RaioX
          decisao={decisao}
          detalhe={detalhe}
          detalheErro={detalheErro}
          replay={replay}
          replayErro={replayErro}
          carregando={carregando}
          onClose={fecharRaioX}
          onRetry={() => void carregar()}
        />
      )}
    </div>
  );
}
