import { LiveApp } from "@/components/live-app";
import { POLITICA } from "@/server/domain/regras";

export default function Perfil() {
  return <LiveApp initialView="perfil" limiteMensagens={POLITICA.limiteMensagensSessao} />;
}
