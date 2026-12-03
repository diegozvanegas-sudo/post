import { conPlataforma, obtenerPool } from "@/server/db/pool";

/** Borra las sesiones vencidas de todos los negocios y de la plataforma. Devuelve cuántas borró de cada lado. */
export async function limpiarSesionesVencidas() {
  const { rows } = await obtenerPool().query<{ borradas: number }>("select limpiar_sesiones_vencidas() as borradas");
  const plataforma = await conPlataforma((tx) => tx.query("delete from sesiones_plataforma where expira_en <= now()"));
  return { negocios: rows[0].borradas, plataforma: plataforma.rowCount ?? 0 };
}

const CADA_MS = 60 * 60 * 1000;
const estado = globalThis as unknown as { ultimaLimpiezaSesiones?: number };

/**
 * Se llama al iniciar sesión. Limpia como máximo una vez por hora por proceso y nunca hace fallar el ingreso.
 * En producción también conviene programar `npm run sesiones:limpiar`.
 */
export function limpiarSesionesSiToca(ahora = Date.now()) {
  if (estado.ultimaLimpiezaSesiones !== undefined && ahora - estado.ultimaLimpiezaSesiones < CADA_MS) return;
  estado.ultimaLimpiezaSesiones = ahora;
  limpiarSesionesVencidas().catch((error) => console.error("No se pudieron limpiar las sesiones vencidas", error));
}
