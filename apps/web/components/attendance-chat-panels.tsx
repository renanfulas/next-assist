import React from "react";
import type { DraftView, TicketConsultationView, TicketDetailView } from "@/components/chat-types";

export function Icon({
  nome,
  size = 18,
}: {
  nome: "chat" | "user" | "logout" | "send" | "check" | "arrow";
  size?: number;
}) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true as const,
  };
  if (nome === "chat")
    return (
      <svg {...common}>
        <path d="M4 5.5h16v11H9l-5 3v-14Z" />
      </svg>
    );
  if (nome === "user")
    return (
      <svg {...common}>
        <circle cx="12" cy="8" r="3" />
        <path d="M5.5 20c.4-4 2.8-6 6.5-6s6.1 2 6.5 6" />
      </svg>
    );
  if (nome === "logout")
    return (
      <svg {...common}>
        <path d="M10 4H5v16h5M14 7l5 5-5 5M8 12h11" />
      </svg>
    );
  if (nome === "send")
    return (
      <svg {...common}>
        <path d="M12 19V5m-5 5 5-5 5 5" />
      </svg>
    );
  if (nome === "check")
    return (
      <svg {...common}>
        <path d="m4 12 5 5L20 6" />
      </svg>
    );
  return (
    <svg {...common}>
      <path d="m9 6 6 6-6 6" />
    </svg>
  );
}

export function DraftCard({
  draft,
  state,
  onConfirm,
  onCancel,
  onEdit,
  busy,
}: {
  draft: DraftView;
  state: DraftView["estado"];
  onConfirm: () => void;
  onCancel: () => void;
  onEdit: () => void;
  busy: boolean;
}) {
  const acao = {
    "Novo chamado": {
      enviado: "Chamado criado",
      resultado: "criado",
      gerundio: "criação",
      instrucao: "Confira os dados antes de criar este chamado.",
    },
    Atualização: {
      enviado: "Atualização enviada",
      resultado: "atualizado",
      gerundio: "atualização",
      instrucao: "As informações serão adicionadas ao chamado vinculado após sua confirmação.",
    },
    Reabertura: {
      enviado: "Chamado reaberto",
      resultado: "reaberto",
      gerundio: "reabertura",
      instrucao:
        "A solicitação de reabertura será enviada ao chamado vinculado após sua confirmação.",
    },
  }[draft.tipo];
  const status = {
    aguardando_confirmacao: "Aguardando confirmação",
    verificando: "Verificando o envio",
    enviado: acao.enviado,
    erro: "Falha no envio",
  }[state];
  return (
    <section
      className="draft-card"
      aria-label={
        draft.tipo === "Novo chamado"
          ? "Rascunho de chamado"
          : draft.tipo === "Atualização"
            ? "Rascunho de atualização"
            : "Rascunho de reabertura"
      }
    >
      <div className="draft-content">
        <div className="draft-overline">
          <div>
            <span>{draft.tipo}</span>
            <span className="draft-dot">·</span>
            <span>Rascunho {draft.id}</span>
          </div>
          <span className={`draft-status draft-status-${state}`}>
            <i />
            {status}
          </span>
        </div>
        <h2>{draft.titulo}</h2>
        <p className="draft-description">{draft.descricao}</p>
        {draft.tipo !== "Novo chamado" && state !== "enviado" && (
          <div className="draft-target">
            <strong>
              {draft.numeroChamado ? `Chamado ${draft.numeroChamado}` : "Chamado vinculado"}
            </strong>
            <span>
              {state === "aguardando_confirmacao"
                ? acao.instrucao
                : state === "verificando"
                  ? "O serviço de chamados está verificando este envio."
                  : "Confira o erro abaixo antes de tentar novamente."}
            </span>
          </div>
        )}
        <div className="draft-facts">
          <div>
            <span>Categoria</span>
            <strong>{draft.categoria}</strong>
          </div>
          <div>
            <span>Prioridade</span>
            <strong>
              <i className="priority-dot" />
              {draft.prioridade}
              <small> · {draft.prazoResposta}</small>
            </strong>
          </div>
          <div>
            <span>Afetados</span>
            <strong>{draft.afetados}</strong>
          </div>
        </div>
      </div>
      {state === "enviado" ? (
        <div className="draft-result" role="status">
          <span className="result-icon">
            <Icon nome="check" size={15} />
          </span>
          <div>
            <strong>
              {draft.numeroChamado
                ? `Chamado ${draft.numeroChamado} ${acao.resultado}`
                : acao.enviado}
            </strong>
            <p>O serviço de chamados confirmou a {acao.gerundio}.</p>
          </div>
        </div>
      ) : state === "verificando" ? (
        <div className="draft-result draft-result-pending" role="status">
          <span className="spinner" aria-hidden="true" />
          <div>
            <strong>Verificando o envio</strong>
            <p>Aguardando o recibo do serviço de chamados. Você pode voltar mais tarde.</p>
          </div>
        </div>
      ) : state === "erro" ? (
        <div className="draft-result draft-result-error" role="alert">
          <strong>{draft.erro ?? "Não foi possível confirmar o envio."}</strong>
          <button type="button" onClick={onConfirm} disabled={busy || !draft.confirmavel}>
            Tentar novamente
          </button>
        </div>
      ) : (
        <div className="draft-actions">
          <button
            type="button"
            className="primary-button"
            onClick={onConfirm}
            disabled={busy || !draft.confirmavel}
          >
            Confirmar
          </button>
          <button type="button" className="secondary-button" onClick={onEdit} disabled={busy}>
            Editar
          </button>
          <button type="button" className="text-button" onClick={onCancel} disabled={busy}>
            Cancelar
          </button>
        </div>
      )}
    </section>
  );
}

export function dataVisivel(valor: string | null): string | null {
  if (!valor) return null;
  const instante = new Date(valor);
  if (Number.isNaN(instante.getTime())) return valor;
  return new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(instante);
}

export function TicketSelector({
  consulta,
  selecionado,
  busy,
  onSelect,
}: {
  consulta: TicketConsultationView;
  selecionado: string | null;
  busy: boolean;
  onSelect: (numero: string) => void;
}) {
  const atualizado = dataVisivel(consulta.atualizadoEm);
  return (
    <section className="ticket-consultation" aria-label="Seus chamados">
      <div className="ticket-consultation-head">
        <strong>Seus chamados</strong>
        <span>
          {consulta.estado === "carregando"
            ? "Consultando…"
            : consulta.chamados.length === 1
              ? "1 chamado"
              : `${consulta.chamados.length} chamados`}
        </span>
      </div>
      {consulta.origem === "cache" && (
        <p className="ticket-cache-note" role="status">
          Dados salvos de {atualizado ?? "uma consulta anterior"}. O status pode ter mudado.
        </p>
      )}
      {consulta.estado === "erro" && (
        <p className="ticket-query-error" role="alert">
          {consulta.mensagem ?? "Não foi possível consultar seus chamados agora."}
        </p>
      )}
      {consulta.estado === "carregando" && (
        <div className="ticket-query-loading" role="status">
          <span className="spinner" aria-hidden="true" />
          Carregando chamados…
        </div>
      )}
      {consulta.estado !== "carregando" && consulta.chamados.length === 0 && (
        <p className="ticket-query-empty">
          {consulta.estado === "erro"
            ? "Não há dados salvos para mostrar."
            : "Você não tem chamados para consultar."}
        </p>
      )}
      {consulta.chamados.length > 0 && (
        <div className="ticket-options" role="group" aria-label="Escolha um chamado para consultar">
          {consulta.chamados.map((chamado) => (
            <button
              type="button"
              className={`ticket-option ${selecionado === chamado.numero ? "ticket-option-selected" : ""}`}
              key={chamado.numero}
              aria-pressed={selecionado === chamado.numero}
              onClick={() => onSelect(chamado.numero)}
              disabled={busy || consulta.estado === "carregando"}
            >
              <span className="ticket-option-radio" aria-hidden="true" />
              <span className="ticket-option-number">{chamado.numero}</span>
              <strong>{chamado.titulo}</strong>
              <span className={`ticket-status ticket-status-${chamado.statusCor}`}>
                <i />
                {chamado.status}
              </span>
              <time>{chamado.dataResumo}</time>
            </button>
          ))}
        </div>
      )}
      {consulta.origem === "atual" && atualizado && (
        <p className="ticket-consultation-time">Consulta atualizada em {atualizado}</p>
      )}
    </section>
  );
}

export function TicketDetail({
  chamado,
  onAction,
  disabled,
}: {
  chamado: TicketDetailView;
  onAction: (texto: string) => void;
  disabled: boolean;
}) {
  return (
    <section className="ticket-detail" aria-label={`Detalhes do chamado ${chamado.numero}`}>
      <div className="ticket-detail-overline">
        <span>
          Chamado <b>·</b> {chamado.numero}
        </span>
        <span className={`ticket-status ticket-status-${chamado.statusCor}`}>
          <i />
          {chamado.status}
        </span>
      </div>
      <h2>{chamado.titulo}</h2>
      <p>{chamado.descricao}</p>
      <div className="ticket-detail-facts">
        <div>
          <span>Categoria</span>
          <strong>{chamado.categoria}</strong>
        </div>
        <div>
          <span>Prioridade</span>
          <strong>{chamado.prioridade}</strong>
        </div>
        <div>
          <span>Aberto em</span>
          <strong>{dataVisivel(chamado.abertoEm) ?? chamado.abertoEm}</strong>
        </div>
        <div>
          <span>Última atualização</span>
          <strong>{dataVisivel(chamado.ultimaAtualizacaoEm) ?? chamado.ultimaAtualizacaoEm}</strong>
        </div>
      </div>
      <div className={`ticket-deadline ${chamado.vencido ? "ticket-deadline-overdue" : ""}`}>
        <span>Prazo original</span>
        <strong>{chamado.prazoOriginalTexto}</strong>
        {chamado.vencido && <span className="ticket-overdue-tag">Vencido</span>}
      </div>
      {chamado.explicacaoAtraso && <p className="ticket-explanation">{chamado.explicacaoAtraso}</p>}
      {chamado.encaminhadoN2 && <p className="ticket-n2-inline">Encaminhado à equipe N2</p>}
      {chamado.previsaoAtendimentoEm && (
        <p className="ticket-forecast">
          Nova previsão de atendimento:{" "}
          <strong>
            {dataVisivel(chamado.previsaoAtendimentoEm) ?? chamado.previsaoAtendimentoEm}
          </strong>
        </p>
      )}
      <div className="ticket-next-actions">
        <p>
          Quer acrescentar informações ou pedir a reabertura? Descreva o que mudou. O assistente
          verificará o pedido e mostrará um rascunho para sua confirmação.
        </p>
        <div>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction(`Quero adicionar informações ao chamado ${chamado.numero}: `)}
          >
            Adicionar informação
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAction(`Quero solicitar a reabertura do chamado ${chamado.numero}: `)}
          >
            Solicitar reabertura
          </button>
        </div>
      </div>
    </section>
  );
}
