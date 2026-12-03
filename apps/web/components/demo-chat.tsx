"use client";

import { useState } from "react";
import { AttendanceChat } from "@/components/attendance-chat";
import { fixtureDeChat, type PreviewState } from "@/components/chat-fixtures";
import type { ChatEntry } from "@/components/chat-types";

export function DemoChat({ estadoInicial }: { estadoInicial: PreviewState }) {
  const [snapshot, setSnapshot] = useState(() => fixtureDeChat(estadoInicial));

  async function aceitarEntrada(entrada: ChatEntry) {
    if (entrada.tipo === "confirmar_rascunho" && snapshot.rascunho) {
      setSnapshot((atual) =>
        atual.rascunho
          ? { ...atual, rascunho: { ...atual.rascunho, estado: "verificando" } }
          : atual,
      );
    }
  }

  return (
    <AttendanceChat
      snapshot={snapshot}
      onEntry={aceitarEntrada}
      onRetryLoad={() => setSnapshot(fixtureDeChat(estadoInicial))}
      modoPrevia
    />
  );
}
