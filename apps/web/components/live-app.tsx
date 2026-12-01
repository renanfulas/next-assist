"use client";

import { useCallback, useEffect, useState } from "react";
import { LoginDemo } from "@/components/login-demo";
import { LiveChat } from "@/components/live-chat";
import { ProfileView } from "@/components/profile-view";
import { entrar, lerSessao, sair, type UsuarioSessao } from "@/components/live-client";

export function LiveApp({
  initialView = "atendimento",
  limiteMensagens,
}: {
  initialView?: "atendimento" | "perfil";
  /** Vem da política do servidor; a interface só exibe. */
  limiteMensagens: number;
}) {
  const [usuario, setUsuario] = useState<UsuarioSessao | null>(null);
  const [checando, setChecando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  const expirarSessao = useCallback(() => {
    setUsuario(null);
    setErro("Sua sessão terminou. Entre novamente.");
  }, []);

  useEffect(() => {
    let ativo = true;
    lerSessao("funcionario")
      .then((sessao) => {
        if (ativo) setUsuario(sessao);
      })
      .catch((causa: unknown) => {
        if (ativo)
          setErro(
            causa instanceof Error ? causa.message : "Não foi possível verificar sua sessão.",
          );
      })
      .finally(() => {
        if (ativo) setChecando(false);
      });
    return () => {
      ativo = false;
    };
  }, []);

  async function fazerLogin(email: string, senha: string) {
    const pessoa = await entrar(email, senha);
    if (pessoa.papel === "analista") {
      window.location.assign("/console");
      return;
    }
    setErro(null);
    setUsuario(pessoa);
  }

  async function fazerLogout() {
    try {
      await sair("funcionario");
      setUsuario(null);
      setErro(null);
    } catch (causa) {
      setErro(causa instanceof Error ? causa.message : "Não foi possível sair.");
    }
  }

  if (checando)
    return (
      <div className="app-initial-loading" role="status">
        <span className="spinner" />
        Verificando sua sessão…
      </div>
    );
  if (!usuario)
    return (
      <>
        <LoginDemo onLogin={fazerLogin} limiteMensagens={limiteMensagens} />
        {erro && (
          <div className="app-global-error" role="alert">
            {erro}
          </div>
        )}
      </>
    );
  if (initialView === "perfil")
    return (
      <>
        {erro && (
          <div className="app-global-error" role="alert">
            {erro}
          </div>
        )}
        <ProfileView usuario={usuario} onLogout={() => void fazerLogout()} />
      </>
    );
  return (
    <>
      {erro && (
        <div className="app-global-error" role="alert">
          {erro}
        </div>
      )}
      <LiveChat
        usuario={usuario}
        limiteMensagens={limiteMensagens}
        onLogout={() => void fazerLogout()}
        onSessionExpired={expirarSessao}
      />
    </>
  );
}
