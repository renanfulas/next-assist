import { ChamadoSchema, type Chamado } from "@nexo/shared";
import { z } from "zod";
import { getWebPool } from "./db";
import { listarChamadosDoDono } from "./tickets";

export type ConsultaChamados = {
  chamados: Chamado[];
  origem: "atual" | "cache" | "indisponivel";
  consultadoEm: string | null;
};

const CacheRowSchema = z.object({ dados: z.array(ChamadoSchema), consultado_em: z.date() });
const ttlConfigurado = Number(process.env.TICKETS_CACHE_TTL_MS ?? 30_000);
const TTL_MS = Number.isFinite(ttlConfigurado) && ttlConfigurado >= 0 ? ttlConfigurado : 30_000;

export async function consultarChamados(
  donoId: string,
  agora = new Date(),
  exigirLeituraAtual = false,
): Promise<ConsultaChamados> {
  const result = await getWebPool().query(
    "SELECT dados,consultado_em FROM cache_chamados WHERE dono_id=$1",
    [donoId],
  );
  const salvo = result.rows[0] ? CacheRowSchema.parse(result.rows[0]) : null;
  if (!exigirLeituraAtual && salvo && agora.getTime() - salvo.consultado_em.getTime() < TTL_MS) {
    return {
      chamados: salvo.dados,
      origem: "atual",
      consultadoEm: salvo.consultado_em.toISOString(),
    };
  }
  let chamados: Chamado[];
  try {
    chamados = await listarChamadosDoDono(donoId);
  } catch {
    return salvo
      ? { chamados: salvo.dados, origem: "cache", consultadoEm: salvo.consultado_em.toISOString() }
      : { chamados: [], origem: "indisponivel", consultadoEm: null };
  }
  await getWebPool().query(
    "INSERT INTO cache_chamados(dono_id,dados,consultado_em) VALUES($1,$2,$3) ON CONFLICT(dono_id) DO UPDATE SET dados=EXCLUDED.dados,consultado_em=EXCLUDED.consultado_em",
    [donoId, JSON.stringify(chamados), agora],
  );
  return { chamados, origem: "atual", consultadoEm: agora.toISOString() };
}

export async function invalidarCacheChamados(donoId: string): Promise<void> {
  await getWebPool().query("DELETE FROM cache_chamados WHERE dono_id=$1", [donoId]);
}
