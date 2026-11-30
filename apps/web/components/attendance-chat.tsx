"use client";

import React, { useState, type FormEvent, type ReactNode } from "react";
import type { ChatEntry, ChatSnapshot, DraftView, DecisionView } from "@/components/chat-types";
import { entradaDeConfirmacao } from "@/components/chat-types";

type Props = {
  snapshot: ChatSnapshot;
  onEntry: (entrada: ChatEntry) => Promise<void> | void;
  onRetryLoad?: () => void;
  onLogout?: () => void;
  modoPrevia?: boolean;
};

function Icon({ nome, size = 18 }: { nome: "chat" | "user" | "logout" | "send" | "check" | "arrow"; size?: number }) {
  const common = { width: size, height: size, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true as const };
  if (nome === "chat") return <svg {...common}><path d="M4 5.5h16v11H9l-5 3v-14Z" /></svg>;
  if (nome === "user") return <svg {...common}><circle cx="12" cy="8" r="3" /><path d="M5.5 20c.4-4 2.8-6 6.5-6s6.1 2 6.5 6" /></svg>;
  if (nome === "logout") return <svg {...common}><path d="M10 4H5v16h5M14 7l5 5-5 5M8 12h11" /></svg>;
  if (nome === "send") return <svg {...common}><path d="M12 19V5m-5 5 5-5 5 5" /></svg>;
  if (nome === "check") return <svg {...common}><path d="m4 12 5 5L20 6" /></svg>;
  return <svg {...common}><path d="m9 6 6 6-6 6" /></svg>;
}

function Metadata({ children }: { children: ReactNode }) {
  return <span className="message-metadata">{children}</span>;
}

function DecisionDetails({ decisao }: { decisao: DecisionView }) {
  const [aberto, setAberto] = useState(false);
  const [raioX, setRaioX] = useState(false);
  const [replay, setReplay] = useState<{ status: string; motivo?: string; diferencas?: string[] } | null>(null);
  const [erro, setErro] = useState(false);
  async function abrirRaioX() {
    setRaioX((atual) => !atual);
    if (replay) return;
    try {
      const resposta = await fetch(`/api/decisoes/${encodeURIComponent(decisao.turnoId)}/replay`, { cache: "no-store" });
      if (!resposta.ok) throw new Error("Replay indisponível");
      setReplay(await resposta.json() as { status: string; motivo?: string; diferencas?: string[] });
    } catch { setErro(true); }
  }
  return <div className="decision-wrap">
    <button type="button" className="decision-toggle" onClick={() => setAberto((atual) => !atual)} aria-expanded={aberto}>Por quê?</button>
    {aberto && <section className="decision-card" aria-label="Por que o Nexo decidiu assim">
      <h3>Como chegamos a esta resposta</h3>
      <p><strong>Entendeu</strong>{decisao.resumo ?? "Sem resumo registrado neste turno."}</p>
      <p><strong>Proposta do modelo</strong>{decisao.proposta ?? "Sem proposta do modelo."}</p>
      <p><strong>Decisão do kernel</strong>{decisao.autorizacao ?? "Nenhuma ação autorizada."}</p>
      {decisao.regras.length > 0 && <div><strong>Regras aplicadas</strong><ul>{decisao.regras.map((regra) => <li key={regra.id}><b>{regra.nome}:</b> {regra.texto}</li>)}</ul></div>}
      {decisao.descartes.length > 0 && <div><strong>O que foi descartado</strong><ul>{decisao.descartes.map((item, indice) => <li key={`${item.oQue}-${indice}`}><b>{item.oQue}:</b> {item.motivo}</li>)}</ul></div>}
      {decisao.correcoes.length > 0 && <div><strong>Correções do kernel</strong><ul>{decisao.correcoes.map((item, indice) => <li key={indice}>{item.proposto} → {item.aplicado} ({item.regra})</li>)}</ul></div>}
      <button type="button" className="decision-toggle" onClick={() => void abrirRaioX()} aria-expanded={raioX}>Raio-X</button>
      {raioX && <div className="decision-ray" aria-label="Raio-X da decisão">
        <p><strong>Consulta</strong>{decisao.consultou.join("; ") || "Sem consulta registrada."}</p>
        <p><strong>Confiança do modelo</strong>{decisao.confianca === null ? "Não medida" : `${Math.round(decisao.confianca * 100)}%`}</p>
        <p><strong>Operação autorizada</strong>{decisao.operacoes.length ? decisao.operacoes.map((op) => `${op.tipo} (${op.id})`).join("; ") : "Nenhuma"}</p>
        <p><strong>Resultado real</strong>{decisao.recibos.length ? decisao.recibos.map((recibo) => `${recibo.resultado}: ${recibo.numeroChamado ?? "sem número"}`).join("; ") : "Nenhum recibo registrado neste turno"}</p>
        <p><strong>Versões</strong>Contrato {decisao.versoes.contrato}; regras {decisao.versoes.regras}; prompt {decisao.versoes.prompt ?? "não usado"}; modelo {decisao.versoes.modelo ?? "não usado"}</p>
        <p role="status"><strong>Replay</strong>{erro ? "Não foi possível verificar." : !replay ? "Verificando…" : replay.status === "igual" ? "Decisão reproduzida" : replay.status === "divergente" ? `Divergência: ${replay.diferencas?.join(", ")}` : replay.motivo ?? "Indisponível"}</p>
      </div>}
    </section>}
  </div>;
}

function DraftCard({ draft, state, onConfirm, onCancel, onEdit, busy }: {
  draft: DraftView;
  state: DraftView["estado"];
  onConfirm: () => void;
  onCancel: () => void;
  onEdit: () => void;
  busy: boolean;
}) {
  const status = {
    aguardando_confirmacao: "Aguardando confirmação",
    verificando: "Verificando o envio",
    enviado: "Chamado criado",
    erro: "Falha no envio",
  }[state];
  return <section className="draft-card" aria-label="Rascunho de chamado">
    <div className="draft-content">
      <div className="draft-overline">
        <div><span>{draft.tipo}</span><span className="draft-dot">·</span><span>Rascunho {draft.id}</span></div>
        <span className={`draft-status draft-status-${state}`}><i />{status}</span>
      </div>
      <h2>{draft.titulo}</h2>
      <p className="draft-description">{draft.descricao}</p>
      <div className="draft-facts">
        <div><span>Categoria</span><strong>{draft.categoria}</strong></div>
        <div><span>Prioridade</span><strong><i className="priority-dot" />{draft.prioridade}<small> · {draft.prazoResposta}</small></strong></div>
        <div><span>Afetados</span><strong>{draft.afetados}</strong></div>
      </div>
    </div>
    {state === "enviado" ? <div className="draft-result" role="status">
      <span className="result-icon"><Icon nome="check" size={15} /></span>
      <div><strong>Chamado {draft.numeroChamado} criado</strong><p>O número foi confirmado pelo serviço de chamados.</p></div>
    </div> : state === "verificando" ? <div className="draft-result draft-result-pending" role="status">
      <span className="spinner" aria-hidden="true" />
      <div><strong>Verificando o envio</strong><p>Aguardando o recibo do serviço de chamados. Você pode voltar mais tarde.</p></div>
    </div> : state === "erro" ? <div className="draft-result draft-result-error" role="alert">
      <strong>{draft.erro ?? "Não foi possível confirmar o envio."}</strong>
      <button type="button" onClick={onConfirm} disabled={busy}>Tentar novamente</button>
    </div> : <div className="draft-actions">
      <button type="button" className="primary-button" onClick={onConfirm} disabled={busy}>Confirmar <span className="keyboard-hint">⌘ ↵</span></button>
      <button type="button" className="secondary-button" onClick={onEdit} disabled={busy}>Editar</button>
      <button type="button" className="text-button" onClick={onCancel} disabled={busy}>Cancelar</button>
    </div>}
  </section>;
}

export function AttendanceChat({ snapshot, onEntry, onRetryLoad, onLogout, modoPrevia = false }: Props) {
  const [texto, setTexto] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmando, setConfirmando] = useState<string | null>(null);
  const [erroLocal, setErroLocal] = useState<string | null>(null);
  const [editando, setEditando] = useState(false);
  const [tituloEditado, setTituloEditado] = useState(snapshot.rascunho?.titulo ?? "");
  const [descricaoEditada, setDescricaoEditada] = useState(snapshot.rascunho?.descricao ?? "");
  const draft = snapshot.rascunho;
  const estadoDraft = draft?.estado === "aguardando_confirmacao" && confirmando === `${draft.id}:${draft.revisao}` ? "verificando" : draft?.estado;

  async function enviar(entrada: ChatEntry): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setErroLocal(null);
    try {
      await onEntry(entrada);
      return true;
    } catch {
      setConfirmando(null);
      setErroLocal("Não foi possível enviar agora. Tente novamente.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  function confirmar() {
    if (!draft || estadoDraft === "verificando" || estadoDraft === "enviado") return;
    setConfirmando(`${draft.id}:${draft.revisao}`);
    void enviar(entradaDeConfirmacao(snapshot.conversaId, draft, crypto.randomUUID()));
  }

  function cancelar() {
    if (!draft) return;
    void enviar({ tipo: "cancelar_rascunho", conversaId: snapshot.conversaId, clienteId: crypto.randomUUID(), rascunhoId: draft.id, revisao: draft.revisao });
  }

  function editar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    if (!draft) return;
    setEditando(false);
    void enviar({ tipo: "editar_rascunho", conversaId: snapshot.conversaId, clienteId: crypto.randomUUID(), rascunhoId: draft.id, revisaoEsperada: draft.revisao, campos: { titulo: tituloEditado.trim(), descricao: descricaoEditada.trim() } });
  }

  function enviarMensagem(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const mensagem = texto.trim();
    if (!mensagem || busy) return;
    const entrada: ChatEntry = { tipo: "mensagem", conversaId: snapshot.conversaId, clienteId: crypto.randomUUID(), texto: mensagem, revisaoApresentada: draft && estadoDraft === "aguardando_confirmacao" ? { rascunhoId: draft.id, revisao: draft.revisao } : null };
    setTexto("");
    void enviar(entrada).then((aceita) => { if (!aceita) setTexto(mensagem); });
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <div className="brand"><span className="brand-mark" aria-hidden="true">N</span><strong>Nexo Assist</strong></div>
      <nav className="sidebar-nav" aria-label="Navegação principal">
        <a className="nav-active" href="/"><Icon nome="chat" />Atendimento</a>
        <a href="/perfil"><Icon nome="user" />Meu perfil</a>
      </nav>
      {onLogout && <button className="mobile-logout" type="button" onClick={onLogout} aria-label="Sair da sessão"><Icon nome="logout" /></button>}
      <div className="sidebar-account">
        <div className="account-main"><span className="avatar">{snapshot.funcionario.iniciais}</span><span><strong>{snapshot.funcionario.nome}</strong><small>{snapshot.funcionario.email}</small></span></div>
        <button className="logout-button" type="button" disabled={!onLogout} onClick={onLogout} title={onLogout ? "Encerrar sessão" : "Disponível após integrar a sessão"}><Icon nome="logout" />Sair</button>
      </div>
    </aside>
    <div className="app-main">
      <header className="topbar"><div className="breadcrumb"><span>Service desk de TI</span><Icon nome="arrow" size={15} /><strong>Atendimento</strong></div><span className={`online-status ${snapshot.assistenteOnline ? "" : "offline"}`}><i />{snapshot.assistenteOnline ? "Assistente online" : "Assistente indisponível"}</span></header>
      <main className="chat-main">
        {modoPrevia && <div className="preview-note">Prévia da interface: este ambiente ainda não envia chamados reais.</div>}
        <div className="chat-column">
          {snapshot.erro && <div className="error-banner" role="alert"><span>{snapshot.erro}</span><button type="button" onClick={onRetryLoad}>Tentar novamente</button></div>}
          {erroLocal && <div className="error-banner" role="alert"><span>{erroLocal}</span><button type="button" onClick={() => setErroLocal(null)}>Fechar</button></div>}
          {snapshot.carregando ? <div className="loading-view" role="status"><span className="spinner" />Carregando conversa…</div> : snapshot.mensagens.length === 0 && !draft && !snapshot.erro ? <div className="empty-view"><span className="empty-icon"><Icon nome="chat" size={24} /></span><h1>Como posso ajudar?</h1><p>Descreva seu problema de TI ou pergunte sobre um chamado.</p></div> : <div className="message-list">
            {snapshot.mensagens.map((mensagem) => <div className={`message-row ${mensagem.autor === "funcionario" ? "message-user" : "message-assistant"}`} key={mensagem.id}>
              {mensagem.autor === "assistente" && <div className="message-head"><strong>Nexo Assist</strong>{mensagem.progresso?.map((item) => <Metadata key={item}><Icon nome="check" size={11} />{item}</Metadata>)}</div>}
              <div className="message-bubble"><p>{mensagem.texto}</p>{mensagem.pergunta && <strong className="message-question">{mensagem.pergunta}</strong>}{mensagem.respostasRapidas && <div className="quick-replies">{mensagem.respostasRapidas.map((opcao) => <button type="button" key={opcao.id} className={mensagem.respostaSelecionada === opcao.id ? "selected" : ""} onClick={() => void enviar({ tipo: "resposta_rapida", conversaId: snapshot.conversaId, clienteId: crypto.randomUUID(), opcaoId: opcao.id })} disabled={busy || Boolean(mensagem.respostaSelecionada)}>{opcao.texto}</button>)}</div>}</div>
              {mensagem.autor === "assistente" && mensagem.decisao && <DecisionDetails decisao={mensagem.decisao} />}
            </div>)}
            {draft && <DraftCard draft={draft} state={estadoDraft ?? draft.estado} onConfirm={confirmar} onCancel={cancelar} onEdit={() => setEditando(true)} busy={busy} />}
          </div>}
          {editando && draft && <form className="edit-panel" onSubmit={editar}><h2>Editar rascunho</h2><label>Título<input value={tituloEditado} onChange={(e) => setTituloEditado(e.target.value)} required /></label><label>Descrição<textarea value={descricaoEditada} onChange={(e) => setDescricaoEditada(e.target.value)} required /></label><div><button type="submit" className="primary-button" disabled={busy}>Salvar alteração</button><button type="button" className="text-button" onClick={() => setEditando(false)}>Voltar</button></div><p>A nova revisão precisa ser confirmada antes do envio.</p></form>}
          <form className="composer" onSubmit={enviarMensagem}><label className="visually-hidden" htmlFor="chat-message">Mensagem para o Nexo</label><input id="chat-message" placeholder="Escreva para o Nexo..." value={texto} onChange={(e) => setTexto(e.target.value)} disabled={busy || snapshot.carregando || Boolean(snapshot.erro && snapshot.mensagens.length === 0)} /><button className="primary-button" type="submit" disabled={!texto.trim() || busy || snapshot.carregando || Boolean(snapshot.erro && snapshot.mensagens.length === 0)}><Icon nome="send" size={16} />Enviar</button></form>
          <div className="message-count">{snapshot.contagem.usadas}/{snapshot.contagem.limite} mensagens nesta sessão</div>
        </div>
      </main>
    </div>
  </div>;
}
