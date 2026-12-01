import { randomUUID } from "node:crypto";
import { LIMITES } from "@nexo/shared";
import { z } from "zod";
import { getWebPool } from "./db";

const UsuarioRowSchema = z.object({
  id: z.string(),
  nome: z.string(),
  email: z.string().email(),
  area: z.string(),
  papel: z.enum(["funcionario", "analista"]),
  nivel: z.enum(["N1", "N2"]).nullable(),
});
export type UsuarioSessao = z.infer<typeof UsuarioRowSchema>;

export const LoginSchema = z.object({
  email: z.email().max(LIMITES.email).trim().toLowerCase(),
  senha: z.string().min(1).max(LIMITES.senha),
});

export async function criarSessao(
  email: string,
): Promise<{ sessaoId: string; usuario: UsuarioSessao } | null> {
  const result = await getWebPool().query(
    "SELECT id,nome,email,area,papel,nivel FROM usuarios WHERE lower(email)=lower($1)",
    [email],
  );
  const usuario = UsuarioRowSchema.safeParse(result.rows[0]);
  if (!usuario.success) return null;
  const sessaoId = randomUUID();
  await getWebPool().query(
    "INSERT INTO sessoes(id,usuario_id,criada_em,expira_em) VALUES ($1,$2,now(),now()+interval '8 hours')",
    [sessaoId, usuario.data.id],
  );
  return { sessaoId, usuario: usuario.data };
}

export async function lerSessao(sessaoId: string | undefined): Promise<UsuarioSessao | null> {
  const id = z.uuid().safeParse(sessaoId);
  if (!id.success) return null;
  const result = await getWebPool().query(
    `
    UPDATE sessoes s SET expira_em=now()+interval '8 hours'
    FROM usuarios u
    WHERE s.id=$1 AND s.usuario_id=u.id AND s.expira_em>now()
    RETURNING u.id,u.nome,u.email,u.area,u.papel,u.nivel
  `,
    [id.data],
  );
  const usuario = UsuarioRowSchema.safeParse(result.rows[0]);
  return usuario.success ? usuario.data : null;
}

export async function encerrarSessao(sessaoId: string | undefined): Promise<void> {
  const id = z.uuid().safeParse(sessaoId);
  if (id.success) await getWebPool().query("DELETE FROM sessoes WHERE id=$1", [id.data]);
}
