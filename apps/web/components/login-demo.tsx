"use client";

import { useState, type FormEvent } from "react";
import { LIMITES } from "@nexo/shared";

type Props = {
  onLogin: (email: string, senha: string) => Promise<void>;
  limiteMensagens: number;
  initialEmail?: string;
};

export function LoginDemo({ onLogin, limiteMensagens, initialEmail = "bruno@nexo.local" }: Props) {
  const [email, setEmail] = useState(initialEmail);
  const [senha, setSenha] = useState("");
  const [mostrarSenha, setMostrarSenha] = useState(false);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [ajudaSenha, setAjudaSenha] = useState(false);

  async function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    setCarregando(true);
    setErro(null);
    try {
      await onLogin(email.trim(), senha);
    } catch (causa) {
      setErro(causa instanceof Error ? causa.message : "Não foi possível entrar. Tente novamente.");
    } finally {
      setCarregando(false);
    }
  }

  return (
    <main className="login-frame">
      <section className="login-intro" aria-label="Sobre o Nexo Assist">
        <div className="login-brand">
          <span className="login-brand-mark" aria-hidden="true">
            N
          </span>
          Nexo Assist
        </div>
        <div className="login-intro-content">
          <p className="login-eyebrow">Service desk de TI da Nexo</p>
          <h1>Seu problema de TI, resolvido em uma conversa.</h1>
          <p className="login-description">
            Descreva o que está acontecendo. O assistente consulta seus chamados, busca na central
            de ajuda e chama um analista quando precisa.
          </p>
          <div className="login-illustration" aria-label="Exemplo de atendimento">
            <div className="login-example-user">Meu notebook não conecta na VPN. Erro 809.</div>
            <div className="login-example-label">
              <strong>Nexo Assist</strong> · consultou seus chamados · criou um chamado
            </div>
            <div className="login-example-reply">
              Pronto: registrei o chamado para sua equipe de TI. Acompanhe o número e o prazo na
              conversa.
            </div>
            <div className="login-example-ticket">
              <i />
              INC-20517 <span>Rede e VPN · Alta</span>
            </div>
          </div>
        </div>
        <div className="login-metrics">
          <div>
            <strong>{limiteMensagens}</strong>
            <span>mensagens por sessão</span>
          </div>
          <div>
            <strong>1</strong>
            <span>decisão registrada por turno</span>
          </div>
          <div>
            <strong>
              N1 <i /> N2
            </strong>
            <span>ajuda humana quando precisa</span>
          </div>
        </div>
      </section>
      <section className="login-form-side" aria-label="Entrar na demonstração">
        <div className="login-help">
          Problema para entrar? <a href="tel:4000">Ligue no ramal 4000</a>
        </div>
        <div className="login-form-wrap">
          <h2>Entrar</h2>
          <p>Use uma conta de demonstração e qualquer senha.</p>
          <form onSubmit={enviar}>
            <label htmlFor="login-email">E-mail corporativo</label>
            <div className="login-field">
              <span aria-hidden="true">✉</span>
              <input
                id="login-email"
                type="email"
                autoComplete="username"
                maxLength={LIMITES.email}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="login-password-label">
              <label htmlFor="login-senha">Senha</label>
              <button
                type="button"
                onClick={() => setAjudaSenha((atual) => !atual)}
                aria-expanded={ajudaSenha}
                aria-controls="login-password-help"
              >
                Esqueci minha senha
              </button>
            </div>
            <div className="login-field login-password">
              <span aria-hidden="true">♙</span>
              <input
                id="login-senha"
                type={mostrarSenha ? "text" : "password"}
                autoComplete="current-password"
                maxLength={LIMITES.senha}
                value={senha}
                onChange={(e) => setSenha(e.target.value)}
                required
                placeholder="Qualquer senha"
              />
              <button
                type="button"
                onClick={() => setMostrarSenha((atual) => !atual)}
                aria-label={mostrarSenha ? "Ocultar senha" : "Mostrar senha"}
              >
                {mostrarSenha ? "Ocultar" : "Mostrar"}
              </button>
            </div>
            {ajudaSenha && (
              <p id="login-password-help" className="login-password-help" role="status">
                A recuperação de senha não está disponível nesta demonstração. Ligue para o ramal
                4000.
              </p>
            )}
            <div className="login-session-note">Sua sessão de demonstração dura até 8 horas.</div>
            {erro && (
              <div className="login-error" role="alert">
                {erro}
              </div>
            )}
            <button className="login-submit" type="submit" disabled={carregando}>
              {carregando ? "Entrando…" : "Entrar"}
              <span aria-hidden="true">→</span>
            </button>
          </form>
          <div className="login-demo-accounts">
            <p>Contas de demonstração</p>
            <div>
              <button type="button" onClick={() => setEmail("bruno@nexo.local")}>
                Bruno · VPN
              </button>
              <button type="button" onClick={() => setEmail("ana@nexo.local")}>
                Ana · Chamados
              </button>
              <button type="button" onClick={() => setEmail("rafael@nexo.local")}>
                Rafael · Analista
              </button>
            </div>
            <a href="/console">Abrir console do analista</a>
          </div>
        </div>
        <footer className="login-footer">
          <span>© 2026 Nexo · Service desk de TI</span>
          <span>Privacidade e uso de dados</span>
        </footer>
      </section>
    </main>
  );
}
