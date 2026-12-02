"use client";

import React, { useRef, useState, type FormEvent, type ReactNode } from "react";
import { LIMITES } from "@nexo/shared";
import type { ChatEntry, ChatSnapshot, EvidenceView } from "@/components/chat-types";
import {
  DraftCard,
  Icon,
  TicketDetail,
  TicketSelector,
  dataVisivel,
} from "@/components/attendance-chat-panels";
import { entradaDeConfirmacao } from "@/components/chat-types";
import { DecisionDetails } from "@/components/decision-details";
import { TextoComEvidencias } from "@/components/evidence-highlight";

type Props = {
  snapshot: ChatSnapshot;
  onEntry: (entrada: ChatEntry) => Promise<void> | void;
  onRetryLoad?: () => void;
  onLogout?: () => void;
  modoPrevia?: boolean;
};

function Metadata({ children }: { children: ReactNode }) {
  return <span className="message-metadata">{children}</span>;
}

export function AttendanceChat({
  snapshot,
  onEntry,
  onRetryLoad,
  onLogout,
  modoPrevia = false,
}: Props) {
  const [texto, setTexto] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [respostaPendente, setRespostaPendente] = useState<string | null>(null);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [tituloEditado, setTituloEditado] = useState(snapshot.rascunho?.titulo ?? "");
  const [descricaoEditada, setDescricaoEditada] = useState(snapshot.rascunho?.descricao ?? "");
  const mensagemRef = useRef<HTMLInputElement>(null);
  const draft = snapshot.rascunho;
  const consulta = snapshot.consulta;
  const chamadoSelecionado = snapshot.chamadoSelecionado;
  const estadoDraft =
    draft?.estado === "aguardando_confirmacao" && confirmando === `${draft.id}:${draft.revisao}`
      ? "verificando"
      : draft?.estado;
  const limiteAtingido = snapshot.contagem.usadas >= snapshot.contagem.limite;
  const ultimaPerguntaId = snapshot.mensagens.reduce(
    (id, mensagem) => (mensagem.respostasRapidas?.length ? mensagem.id : id),
    "",
  );
  const perguntaAtual = snapshot.mensagens.find((mensagem) => mensagem.id === ultimaPerguntaId);
  const aguardandoAfetados = Boolean(
    draft &&
      !draft.confirmavel &&
      perguntaAtual?.respostasRapidas?.some((opcao) =>
        opcao.id.startsWith(`afetados:${draft.id}:${draft.revisao}:`),
      ) &&
      !perguntaAtual.respostaSelecionada,
  );
  const evidencias = new Map<string, EvidenceView[]>();
  for (const mensagem of snapshot.mensagens) {
    for (const evidencia of mensagem.decisao?.evidencias ?? []) {
      if (!evidencia.verificada) continue;
      const grupo = evidencias.get(evidencia.mensagemId) ?? [];
      grupo.push(evidencia);
      evidencias.set(evidencia.mensagemId, grupo);
    }
  }

  async function enviar(entrada: ChatEntry): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setErroLocal(null);
    try {
      await onEntry(entrada);
      return true;
    } catch (causa) {
      setConfirmando(null);
      setErroLocal(
        causa instanceof Error ? causa.message : "Não foi possível enviar agora. Tente novamente.",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  function confirmar() {
    if (!draft || !draft.confirmavel || estadoDraft === "verificando" || estadoDraft === "enviado")
      return;
    setConfirmando(`${draft.id}:${draft.revisao}`);
    void enviar(entradaDeConfirmacao(snapshot.conversaId, draft, crypto.randomUUID()));
  }

  function cancelar() {
    if (!draft) return;
    void enviar({
      tipo: "cancelar_rascunho",
      conversaId: snapshot.conversaId,
      clienteId: crypto.randomUUID(),
      rascunhoId: draft.id,
      revisao: draft.revisao,
    });
  }

  function abrirEdicao() {
    if (!draft) return;
    setTituloEditado(draft.titulo);
    setDescricaoEditada(draft.descricao);
    setEditando(true);
  }

  function editar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!draft) return;
    void enviar({
      tipo: "editar_rascunho",
      conversaId: snapshot.conversaId,
      clienteId: crypto.randomUUID(),
      rascunhoId: draft.id,
      revisaoEsperada: draft.revisao,
      campos: { titulo: tituloEditado.trim(), descricao: descricaoEditada.trim() },
    }).then((aceita) => {
      if (aceita) setEditando(false);
    });
  }

  function escolherResposta(mensagemId: string, opcaoId: string) {
    setRespostaPendente(mensagemId);
    void enviar({
      tipo: "resposta_rapida",
      conversaId: snapshot.conversaId,
      clienteId: crypto.randomUUID(),
      opcaoId,
    }).then((aceita) => {
      if (!aceita) setRespostaPendente(null);
    });
  }

  function escolherChamado(numero: string) {
    void enviar({
      tipo: "selecionar_chamado",
      conversaId: snapshot.conversaId,
      clienteId: crypto.randomUUID(),
      numeroChamado: numero,
    });
  }

  function prepararPedido(textoInicial: string) {
    setTexto(textoInicial);
    mensagemRef.current?.focus();
  }

  function enviarMensagem(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const mensagem = texto.trim();
    if (!mensagem || busy || limiteAtingido) return;
    const entrada: ChatEntry = {
      tipo: "mensagem",
      conversaId: snapshot.conversaId,
      clienteId: crypto.randomUUID(),
      texto: mensagem,
      revisaoApresentada:
        draft && estadoDraft === "aguardando_confirmacao"
          ? { rascunhoId: draft.id, revisao: draft.revisao }
          : null,
    };
    setTexto("");
    void enviar(entrada).then((aceita) => {
      if (!aceita) setTexto(mensagem);
    });
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            N
          </span>
          <strong>Nexo Assist</strong>
        </div>
        <nav className="sidebar-nav" aria-label="Navegação principal">
          <a className="nav-active" href="/" aria-current="page">
            <Icon nome="chat" />
            Atendimento
          </a>
          <a href="/perfil">
            <Icon nome="user" />
            Meu perfil
          </a>
        </nav>
        {onLogout && (
          <button
            className="mobile-logout"
            type="button"
            onClick={onLogout}
            aria-label="Sair da sessão"
          >
            <Icon nome="logout" />
          </button>
        )}
        <div className="sidebar-account">
          <div className="account-main">
            <span className="avatar">{snapshot.funcionario.iniciais}</span>
            <span>
              <strong>{snapshot.funcionario.nome}</strong>
              <small>{snapshot.funcionario.email}</small>
            </span>
          </div>
          <button
            className="logout-button"
            type="button"
            disabled={!onLogout}
            onClick={onLogout}
            title={onLogout ? "Encerrar sessão" : "Disponível após integrar a sessão"}
          >
            <Icon nome="logout" />
            Sair
          </button>
        </div>
      </aside>
      <div className="app-main">
        <header className="topbar">
          <div className="breadcrumb">
            <span>Service desk de TI</span>
            <Icon nome="arrow" size={15} />
            <strong>Atendimento</strong>
          </div>
          <span className={`online-status ${snapshot.assistenteOnline ? "" : "offline"}`}>
            <i />
            {snapshot.assistenteOnline ? "Assistente online" : "Assistente indisponível"}
          </span>
        </header>
        <main className="chat-main">
          {modoPrevia && (
            <div className="preview-note">
              Prévia da interface: este ambiente ainda não envia chamados reais.
            </div>
          )}
          <div className="chat-column">
            {snapshot.erro && (
              <div className="error-banner" role="alert">
                <span>{snapshot.erro}</span>
                <button type="button" onClick={onRetryLoad}>
                  Tentar novamente
                </button>
              </div>
            )}
            {erroLocal && (
              <div className="error-banner" role="alert">
                <span>{erroLocal}</span>
                <button type="button" onClick={() => setErroLocal(null)}>
                  Fechar
                </button>
              </div>
            )}
            {snapshot.carregando ? (
              <div className="loading-view" role="status">
                <span className="spinner" />
                Carregando conversa…
              </div>
            ) : snapshot.mensagens.length === 0 &&
              !draft &&
              !consulta &&
              !chamadoSelecionado &&
              !snapshot.transferencia &&
              !snapshot.erro ? (
              <div className="empty-view">
                <span className="empty-icon">
                  <Icon nome="chat" size={24} />
                </span>
                <h1>Como posso ajudar?</h1>
                <p>Descreva seu problema de TI ou pergunte sobre um chamado.</p>
                <div className="empty-suggestions">
                  <button
                    type="button"
                    onClick={() => {
                      setTexto("Meu computador está com um problema");
                      mensagemRef.current?.focus();
                    }}
                    disabled={limiteAtingido}
                  >
                    Relatar um problema
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setTexto("Quero consultar meus chamados");
                      mensagemRef.current?.focus();
                    }}
                    disabled={limiteAtingido}
                  >
                    Consultar meus chamados
                  </button>
                </div>
              </div>
            ) : (
              <div className="message-list">
                {snapshot.mensagens.map((mensagem) => (
                  <div
                    className={`message-row ${mensagem.autor === "funcionario" ? "message-user" : mensagem.autor === "sistema" ? "message-system" : "message-assistant"}`}
                    key={mensagem.id}
                  >
                    {(mensagem.autor === "assistente" || mensagem.autor === "analista") && (
                      <div className="message-head">
                        <strong>
                          {mensagem.autor === "analista"
                            ? `Analista · Suporte ${snapshot.transferencia?.nivel ?? "humano"}`
                            : "Nexo Assist"}
                        </strong>
                        {mensagem.progresso?.map((item) => (
                          <Metadata key={item}>
                            <Icon nome="check" size={11} />
                            {item}
                          </Metadata>
                        ))}
                      </div>
                    )}
                    <div className="message-bubble">
                      <p>
                        {mensagem.autor === "funcionario" &&
                        mensagem.clienteId &&
                        evidencias.has(mensagem.clienteId) ? (
                          <TextoComEvidencias
                            texto={mensagem.texto}
                            evidencias={evidencias.get(mensagem.clienteId) ?? []}
                          />
                        ) : (
                          mensagem.texto
                        )}
                      </p>
                      {mensagem.pergunta && (
                        <strong className="message-question">{mensagem.pergunta}</strong>
                      )}
                      {mensagem.respostasRapidas && (
                        <div
                          className="quick-replies"
                          aria-label={mensagem.pergunta ?? "Opções de resposta"}
                        >
                          {mensagem.respostasRapidas.map((opcao) => (
                            <button
                              type="button"
                              key={opcao.id}
                              className={
                                mensagem.respostaSelecionada === opcao.id ? "selected" : ""
                              }
                              onClick={() => escolherResposta(mensagem.id, opcao.id)}
                              disabled={
                                busy ||
                                mensagem.id !== ultimaPerguntaId ||
                                respostaPendente === mensagem.id ||
                                Boolean(mensagem.respostaSelecionada) ||
                                (opcao.id.startsWith("afetados:") &&
                                  !opcao.id.startsWith(`afetados:${draft?.id}:${draft?.revisao}:`))
                              }
                            >
                              {opcao.texto}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {mensagem.autor === "assistente" && mensagem.decisao && (
                      <DecisionDetails decisao={mensagem.decisao} />
                    )}
                  </div>
                ))}
                {snapshot.progressoAtual && snapshot.progressoAtual.length > 0 && (
                  <div className="message-progress-live" role="status" aria-live="polite">
                    <span className="spinner" aria-hidden="true" />
                    <div>
                      <strong>Nexo Assist</strong>
                      <span>{snapshot.progressoAtual.at(-1)}</span>
                    </div>
                  </div>
                )}
                {consulta && (
                  <TicketSelector
                    consulta={consulta}
                    selecionado={chamadoSelecionado?.numero ?? null}
                    busy={busy}
                    onSelect={escolherChamado}
                  />
                )}
                {chamadoSelecionado && (
                  <TicketDetail
                    chamado={chamadoSelecionado}
                    onAction={prepararPedido}
                    disabled={busy || limiteAtingido || !snapshot.assistenteOnline}
                  />
                )}
                {snapshot.transferencia && (
                  <div className="transfer-notice" role="status">
                    <strong>Atendimento encaminhado à equipe {snapshot.transferencia.nivel}</strong>
                    <p>{snapshot.transferencia.motivo}</p>
                    {snapshot.transferencia.previsaoEm && (
                      <p>
                        Previsão de atendimento:{" "}
                        {dataVisivel(snapshot.transferencia.previsaoEm) ??
                          snapshot.transferencia.previsaoEm}
                      </p>
                    )}
                    <small>
                      O assistente está pausado enquanto a equipe acompanha o atendimento.
                    </small>
                  </div>
                )}
                {draft && !aguardandoAfetados && (
                  <DraftCard
                    draft={draft}
                    state={estadoDraft ?? draft.estado}
                    onConfirm={confirmar}
                    onCancel={cancelar}
                    onEdit={abrirEdicao}
                    busy={busy}
                  />
                )}
              </div>
            )}
            {editando && draft && (
              <form className="edit-panel" onSubmit={editar}>
                <h2>Editar rascunho</h2>
                <label>
                  Título
                  <input
                    value={tituloEditado}
                    onChange={(e) => setTituloEditado(e.target.value)}
                    maxLength={LIMITES.titulo}
                    required
                  />
                </label>
                <label>
                  Descrição
                  <textarea
                    value={descricaoEditada}
                    onChange={(e) => setDescricaoEditada(e.target.value)}
                    maxLength={LIMITES.descricao}
                    required
                  />
                </label>
                <div>
                  <button type="submit" className="primary-button" disabled={busy}>
                    Salvar alteração
                  </button>
                  <button type="button" className="text-button" onClick={() => setEditando(false)}>
                    Voltar
                  </button>
                </div>
                <p>A nova revisão precisa ser confirmada antes do envio.</p>
              </form>
            )}
            <form className="composer" onSubmit={enviarMensagem}>
              <label className="visually-hidden" htmlFor="chat-message">
                Mensagem para o Nexo
              </label>
              <input
                ref={mensagemRef}
                id="chat-message"
                placeholder={
                  limiteAtingido ? "Limite de mensagens atingido" : "Escreva para o Nexo..."
                }
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                maxLength={LIMITES.mensagem}
                disabled={
                  busy ||
                  limiteAtingido ||
                  snapshot.carregando ||
                  Boolean(snapshot.erro && snapshot.mensagens.length === 0)
                }
              />
              <button
                className="primary-button"
                type="submit"
                disabled={
                  !texto.trim() ||
                  busy ||
                  limiteAtingido ||
                  snapshot.carregando ||
                  Boolean(snapshot.erro && snapshot.mensagens.length === 0)
                }
              >
                <Icon nome="send" size={16} />
                Enviar
              </button>
            </form>
            <div
              className={`message-count ${limiteAtingido ? "message-count-limit" : ""}`}
              role={limiteAtingido ? "status" : undefined}
            >
              {snapshot.contagem.usadas}/{snapshot.contagem.limite} mensagens nesta sessão
              {limiteAtingido
                ? " · Limite atingido. Entre novamente para iniciar outra sessão."
                : ""}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
