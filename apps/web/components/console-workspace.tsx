"use client";

import React, { useState, type FormEvent } from "react";
import { LIMITES, type ComandoConsole } from "@nexo/shared";
import { DecisionDetails } from "./decision-details";
import type { ConsoleConversa, ConsoleItem, FiltroConsole } from "./console-client";
import type { UsuarioSessao } from "./live-client";

type Props = {
  usuario: UsuarioSessao;
  lista: ConsoleItem[];
  conversa: ConsoleConversa | null;
  selecionadaId: string | null;
  filtro: FiltroConsole;
  busca: string;
  carregandoLista: boolean;
  carregandoDetalhe: boolean;
  ocupado: boolean;
  erro: string | null;
  conflito: string | null;
  reconectando: boolean;
  onFiltro: (filtro: FiltroConsole) => void;
  onBusca: (busca: string) => void;
  onSelecionar: (id: string) => void;
  onComando: (comando: ComandoConsole) => Promise<boolean>;
  onAtualizar: () => void;
  onSair: () => void;
};

const filtros: Array<{ id: FiltroConsole; nome: string }> = [
  { id: "todas", nome: "Todas" },
  { id: "fila", nome: "Para você" },
  { id: "agent", nome: "Com o agent" },
  { id: "minhas", nome: "Minhas" },
];

function hora(iso: string): string {
  const data = new Date(iso);
  return Number.isFinite(data.getTime())
    ? data.toLocaleTimeString("pt-BR", {
        timeZone: "America/Sao_Paulo",
        hour: "2-digit",
        minute: "2-digit",
      })
    : "";
}

function estadoLegivel(estado: ConsoleItem["estado"]): string {
  return (
    {
      agent: "Agent atendendo",
      aguardando_analista: "Transferida",
      analista_atendendo: "Analista atendendo",
      encerrada: "Encerrada",
    } as const
  )[estado];
}

export function ConsoleWorkspace(props: Props) {
  const {
    usuario,
    lista,
    conversa,
    selecionadaId,
    filtro,
    busca,
    carregandoLista,
    carregandoDetalhe,
    ocupado,
    erro,
    conflito,
    reconectando,
    onFiltro,
    onBusca,
    onSelecionar,
    onComando,
    onAtualizar,
    onSair,
  } = props;
  const [texto, setTexto] = useState("");
  const [nota, setNota] = useState("");
  const [resolverChamado, setResolverChamado] = useState(false);
  const [mostrarChamados, setMostrarChamados] = useState(false);
  const fila = conversa?.estado === "aguardando_analista";
  const atendendo = conversa?.estado === "analista_atendendo";
  const minha = atendendo && conversa.analistaResponsavel === usuario.id;

  async function executar(comando: ComandoConsole) {
    const concluido = await onComando(comando);
    if (concluido && comando.tipo === "mensagem_analista") setTexto("");
    if (concluido && comando.tipo === "devolver") setNota("");
  }

  function enviarMensagem(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!conversa || !minha || !texto.trim() || ocupado) return;
    void executar({
      tipo: "mensagem_analista",
      versaoEsperada: conversa.versao,
      texto: texto.trim(),
    });
  }

  return (
    <div className="console-shell">
      <aside className="console-rail" aria-label="Navegação do console">
        <a href="/console" className="console-rail-brand" aria-label="Nexo Assist">
          N
        </a>
        <span className="console-rail-active" aria-hidden="true">
          ▢
        </span>
        <div className="console-rail-account" title={usuario.nome}>
          {usuario.nome
            .split(" ")
            .map((parte) => parte[0])
            .slice(0, 2)
            .join("")
            .toUpperCase()}
        </div>
        <button
          type="button"
          className="console-rail-logout"
          onClick={onSair}
          aria-label="Sair do console"
          title="Sair"
        >
          Sair
        </button>
      </aside>

      <aside className="console-list-pane" aria-label="Conversas">
        <div className="console-list-header">
          <h1>Conversas</h1>
          <span className="console-available">
            <i />
            Disponível
          </span>
        </div>
        <label className="console-search">
          <span aria-hidden="true">⌕</span>
          <span className="visually-hidden">Pesquisar conversa ou chamado</span>
          <input
            type="search"
            value={busca}
            onChange={(evento) => onBusca(evento.target.value)}
            placeholder="Pesquisar conversa ou chamado"
            maxLength={LIMITES.busca}
          />
        </label>
        <div className="console-filters" role="group" aria-label="Filtrar conversas">
          {filtros.map((opcao) => (
            <button
              key={opcao.id}
              type="button"
              className={filtro === opcao.id ? "active" : ""}
              aria-pressed={filtro === opcao.id}
              onClick={() => onFiltro(opcao.id)}
            >
              {opcao.nome}
            </button>
          ))}
        </div>
        {reconectando && (
          <p className="console-reconnecting" role="status">
            Conexão interrompida. Reconectando…
          </p>
        )}
        {erro && (
          <div className="console-error" role="alert">
            <span>{erro}</span>
            <button type="button" onClick={onAtualizar}>
              Tentar novamente
            </button>
          </div>
        )}
        {carregandoLista && lista.length === 0 ? (
          <p className="console-list-state" role="status">
            Carregando conversas…
          </p>
        ) : lista.length === 0 ? (
          <p className="console-list-state">Nenhuma conversa neste filtro.</p>
        ) : (
          <div className="console-list" role="list">
            {lista.map((item) => (
              <button
                type="button"
                role="listitem"
                key={item.id}
                className={`console-list-item ${selecionadaId === item.id ? "selected" : ""}`}
                onClick={() => onSelecionar(item.id)}
                aria-current={selecionadaId === item.id ? "true" : undefined}
              >
                <span className="console-avatar">{item.funcionario.iniciais}</span>
                <span className="console-list-body">
                  <span className="console-list-title">
                    <strong>{item.funcionario.nome}</strong>
                    <time>{hora(item.atualizadaEm)}</time>
                  </span>
                  <span className="console-list-preview">
                    {item.ultimaMensagem ?? "Sem mensagens ainda"}
                  </span>
                  <span className={`console-list-status state-${item.estado}`}>
                    {estadoLegivel(item.estado)}
                    {item.numeroChamado ? ` · ${item.numeroChamado}` : ""}
                  </span>
                </span>
                {item.naoLidas > 0 && (
                  <span
                    className="console-unread"
                    aria-label={`${item.naoLidas} mensagens não lidas`}
                  >
                    {item.naoLidas}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
        <div className="console-list-footer">
          <span>{usuario.nome}</span>
          <button type="button" onClick={onSair}>
            Sair
          </button>
        </div>
      </aside>

      <main className="console-thread" aria-label="Atendimento selecionado">
        {!selecionadaId ? (
          <div className="console-placeholder">Selecione uma conversa para começar.</div>
        ) : carregandoDetalhe && !conversa ? (
          <div className="console-placeholder" role="status">
            Carregando atendimento…
          </div>
        ) : !conversa ? (
          <div className="console-placeholder">Conversa indisponível. Tente novamente.</div>
        ) : (
          <>
            <header className="console-thread-header">
              <div className="console-person">
                <span className="console-avatar">{conversa.funcionario.iniciais}</span>
                <div>
                  <strong>{conversa.funcionario.nome}</strong>
                  <small>
                    {conversa.funcionario.area}
                    {conversa.chamadoFoco ? ` · ${conversa.chamadoFoco}` : ""}
                  </small>
                </div>
              </div>
              <div className="console-thread-actions">
                {fila && <span className="console-state-chip">Aguardando atendente</span>}
                {minha && (
                  <>
                    <button
                      type="button"
                      onClick={() =>
                        void executar({
                          tipo: "devolver",
                          versaoEsperada: conversa.versao,
                          nota: nota.trim(),
                        })
                      }
                      disabled={ocupado}
                    >
                      Devolver ao agent
                    </button>
                    <button
                      type="button"
                      className="danger"
                      onClick={() =>
                        void executar({
                          tipo: "encerrar",
                          versaoEsperada: conversa.versao,
                          resolverChamado,
                        })
                      }
                      disabled={ocupado}
                    >
                      Encerrar atendimento
                    </button>
                  </>
                )}
                <button
                  type="button"
                  className="console-tickets-toggle"
                  onClick={() => setMostrarChamados((atual) => !atual)}
                  aria-expanded={mostrarChamados}
                >
                  Chamados
                </button>
              </div>
            </header>
            {conflito && (
              <div className="console-conflict" role="alert">
                {conflito} Confira o estado atualizado antes de tentar novamente.
              </div>
            )}
            <div className="console-thread-messages" role="log" aria-label="Histórico da conversa">
              {conversa.mensagens.length === 0 ? (
                <p className="console-history-empty">Ainda não há mensagens nesta conversa.</p>
              ) : (
                conversa.mensagens.map((mensagem) => (
                  <div
                    key={mensagem.id}
                    className={`console-message console-message-${mensagem.autor}`}
                  >
                    {mensagem.autor !== "funcionario" && mensagem.autor !== "sistema" && (
                      <span className="console-message-author">
                        {mensagem.autor === "analista" ? usuario.nome : "Nexo Assist"}
                      </span>
                    )}
                    <div className="console-message-bubble">
                      {mensagem.texto}
                      <time>{hora(mensagem.criadoEm)}</time>
                    </div>
                    {mensagem.decisao && <DecisionDetails decisao={mensagem.decisao} analista />}
                  </div>
                ))
              )}
            </div>
            <footer className="console-thread-footer">
              {fila ? (
                <div className="console-queue-action">
                  <div>
                    <strong>{conversa.funcionario.nome.split(" ")[0]} espera um atendente</strong>
                    <small>
                      Agent pausado
                      {conversa.transferencia?.previsaoEm
                        ? ` · previsão ${hora(conversa.transferencia.previsaoEm)}`
                        : ""}
                    </small>
                  </div>
                  <button
                    type="button"
                    className="primary-button"
                    onClick={() =>
                      void executar({ tipo: "assumir", versaoEsperada: conversa.versao })
                    }
                    disabled={ocupado}
                  >
                    Assumir atendimento
                  </button>
                </div>
              ) : minha ? (
                <>
                  <form className="console-compose" onSubmit={enviarMensagem}>
                    <label className="visually-hidden" htmlFor="console-message">
                      Mensagem para o funcionário
                    </label>
                    <input
                      id="console-message"
                      value={texto}
                      onChange={(evento) => setTexto(evento.target.value)}
                      placeholder="Escreva sua resposta…"
                      maxLength={LIMITES.mensagem}
                      disabled={ocupado}
                    />
                    <button
                      type="submit"
                      disabled={ocupado || !texto.trim()}
                      aria-label="Enviar mensagem"
                    >
                      ➤
                    </button>
                  </form>
                  <div className="console-secondary-actions">
                    <label>
                      Nota para devolução
                      <input
                        value={nota}
                        onChange={(evento) => setNota(evento.target.value)}
                        placeholder="O que o agent deve saber?"
                        maxLength={LIMITES.nota}
                      />
                    </label>
                    <label>
                      <input
                        type="checkbox"
                        checked={resolverChamado}
                        onChange={(evento) => setResolverChamado(evento.target.checked)}
                      />{" "}
                      Resolver chamado vinculado ao encerrar
                    </label>
                  </div>
                </>
              ) : (
                <p className="console-readonly">
                  {atendendo
                    ? "Outro analista está atendendo esta conversa."
                    : conversa.estado === "encerrada"
                      ? "Atendimento encerrado."
                      : "O agent está atendendo esta conversa."}
                </p>
              )}
            </footer>
          </>
        )}
      </main>

      {conversa && (
        <aside
          className={`console-tickets-pane ${mostrarChamados ? "open" : ""}`}
          aria-label={`Chamados de ${conversa.funcionario.nome}`}
        >
          <div className="console-tickets-header">
            <div>
              <strong>Chamados de {conversa.funcionario.nome.split(" ")[0]}</strong>
              <small>{conversa.chamados.length} chamados</small>
            </div>
            <button
              type="button"
              onClick={() => setMostrarChamados(false)}
              aria-label="Fechar painel de chamados"
            >
              ×
            </button>
          </div>
          {conversa.chamados.length === 0 ? (
            <p className="console-no-tickets">Esta conversa não tem chamado vinculado.</p>
          ) : (
            <div className="console-tickets-list">
              {conversa.chamados.map((chamado) => (
                <article
                  key={chamado.numero}
                  className={chamado.numero === conversa.chamadoFoco ? "focused" : ""}
                >
                  <small>
                    {chamado.numero} · {chamado.status}
                  </small>
                  <strong>{chamado.titulo}</strong>
                  <span>
                    {chamado.categoria} · prioridade {chamado.prioridade}
                  </span>
                </article>
              ))}
            </div>
          )}
        </aside>
      )}
    </div>
  );
}
