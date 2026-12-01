"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AttendanceChat } from "@/components/attendance-chat";
import type { ChatEntry, ChatSnapshot } from "@/components/chat-types";
import {
  enviarEntrada,
  HttpError,
  lerConversa,
  lerEventoSnapshot,
  lerSessao,
  type UsuarioSessao,
} from "@/components/live-client";

type Props = {
  usuario: UsuarioSessao;
  limiteMensagens: number;
  onLogout: () => void;
  onSessionExpired: () => void;
};

function aguardando(usuario: UsuarioSessao, limiteMensagens: number): ChatSnapshot {
  return {
    conversaId: "carregando",
    funcionario: {
      nome: usuario.nome,
      email: usuario.email,
      iniciais: usuario.nome
        .split(" ")
        .map((parte) => parte[0] ?? "")
        .slice(0, 2)
        .join("")
        .toUpperCase(),
    },
    mensagens: [],
    rascunho: null,
    contagem: { usadas: 0, limite: limiteMensagens },
    assistenteOnline: true,
    carregando: true,
  };
}

export function LiveChat({ usuario, limiteMensagens, onLogout, onSessionExpired }: Props) {
  const [snapshot, setSnapshot] = useState<ChatSnapshot>(() =>
    aguardando(usuario, limiteMensagens),
  );
  const [tentativa, setTentativa] = useState(0);
  const [reconectando, setReconectando] = useState(false);
  const cursor = useRef(0);

  const recarregar = useCallback(() => setTentativa((atual) => atual + 1), []);

  useEffect(() => {
    let ativo = true;
    let stream: EventSource | null = null;

    async function iniciar() {
      try {
        const estado = await lerConversa();
        if (!ativo) return;
        setSnapshot(estado);
        cursor.current = Math.max(cursor.current, estado.proximoCursor ?? 0);
        stream = new EventSource(`/api/stream?desde=${cursor.current}`);
        stream.addEventListener("snapshot", (evento) => {
          if (!ativo || !(evento instanceof MessageEvent)) return;
          try {
            const proximo = lerEventoSnapshot(evento.data as string);
            const id = Number(evento.lastEventId);
            if (Number.isSafeInteger(id) && id >= 0) cursor.current = Math.max(cursor.current, id);
            setSnapshot(proximo);
            setReconectando(false);
          } catch {
            setSnapshot((atual) => ({
              ...atual,
              erro: "Recebemos uma atualização inválida. Recarregue a conversa.",
            }));
          }
        });
        stream.onopen = () => {
          if (ativo) setReconectando(false);
        };
        stream.onerror = () => {
          if (!ativo) return;
          setReconectando(true);
          if (stream?.readyState === EventSource.CLOSED) {
            void lerSessao("funcionario")
              .then((sessao) => {
                if (ativo && !sessao) onSessionExpired();
              })
              .catch(() => undefined);
          }
        };
      } catch (error) {
        if (!ativo) return;
        if (error instanceof HttpError && error.status === 401) {
          onSessionExpired();
          return;
        }
        setSnapshot((atual) => ({
          ...atual,
          carregando: false,
          erro: error instanceof Error ? error.message : "Não foi possível carregar a conversa.",
        }));
      }
    }

    void iniciar();
    return () => {
      ativo = false;
      stream?.close();
    };
  }, [tentativa, usuario.id, onSessionExpired]);

  async function enviar(entrada: ChatEntry) {
    try {
      await enviarEntrada(entrada);
    } catch (error) {
      if (error instanceof HttpError && error.status === 401) onSessionExpired();
      throw error;
    }
  }

  return (
    <>
      {reconectando && (
        <div className="stream-notice" role="status">
          Conexão interrompida. Reconectando à conversa…
        </div>
      )}
      <AttendanceChat
        snapshot={snapshot}
        onEntry={enviar}
        onRetryLoad={recarregar}
        onLogout={onLogout}
      />
    </>
  );
}
