import { createHash } from "node:crypto";
import type { Pool } from "pg";
import type { Tx } from "@/server/db/pool";

type Consultable = Pool | Tx;

function entero(valor: string | undefined, porDefecto: number) {
  const n = Number(valor);
  return Number.isInteger(n) && n > 0 ? n : porDefecto;
}

/** Se leen en cada llamada para que el servidor tome el valor de su `.env`. */
function configuracion() {
  return {
    activo: process.env.POS_LIMITE_IP !== "desactivado",
    cabecera: (process.env.POS_CABECERA_IP || "x-forwarded-for").toLowerCase(),
    max: entero(process.env.POS_MAX_FALLOS_IP, 20),
    ventana: `${entero(process.env.POS_VENTANA_IP_MINUTOS, 15)} minutes`,
  };
}

/**
 * La IP de quien intenta entrar. Se toma la última entrada de la cabecera, que es la que agrega el proxy propio:
 * las anteriores las puede escribir cualquiera. Sin proxy delante, Next.js respeta la cabecera que envíe el navegador,
 * así que en producción la aplicación debe estar detrás de un proxy (ver DESPLIEGUE.md).
 */
export function ipDeCabeceras(cabeceras: Pick<Headers, "get">): string | null {
  const { activo, cabecera } = configuracion();
  if (!activo) return null;
  const ultima = (cabeceras.get(cabecera) ?? "").split(",").pop()?.trim() ?? "";
  return ultima && ultima.length <= 100 ? ultima : null;
}

const hashIp = (ip: string) => createHash("sha256").update(`pos-ip:${ip}`).digest("hex");

/** Sin IP no se aplica: así nadie puede bloquear a todos los que lleguen sin ella. */
export async function ipBloqueada(db: Consultable, ip: string | null | undefined) {
  if (!ip) return false;
  const { max, ventana } = configuracion();
  const { rows } = await db.query<{ bloqueada: boolean }>("select ip_bloqueada($1, $2, $3::interval) as bloqueada", [hashIp(ip), max, ventana]);
  return rows[0].bloqueada;
}

export async function registrarFalloIp(db: Consultable, ip: string | null | undefined) {
  if (!ip) return;
  const { max, ventana } = configuracion();
  const { rows } = await db.query<{ bloqueada: boolean }>("select registrar_fallo_ip($1, $2, $3::interval) as bloqueada", [hashIp(ip), max, ventana]);
  if (rows[0].bloqueada) console.warn(`Ingreso bloqueado por intentos desde una dirección IP (${max} fallos en ${ventana}).`);
}
