import { createHash, randomBytes } from "node:crypto";
import { hashContrasena, verificarContrasena } from "@/server/auth/contrasena";
import { limpiarSesionesSiToca } from "@/server/auth/limpieza";
import { ipBloqueada, registrarFalloIp } from "@/server/auth/limite-ip";
import { MAX_INTENTOS } from "@/server/auth/sesiones";
import { conPlataforma, type Tx } from "@/server/db/pool";

export const DURACION_SESION_PLATAFORMA_MS = 8 * 60 * 60 * 1000;
/** Tiempo para escribir el código tras la contraseña. */
export const DURACION_VERIFICACION_MS = 10 * 60 * 1000;
export const BLOQUEO = "15 minutes";

// Evita que el tiempo de respuesta revele si un correo existe.
const hashFicticio = hashContrasena(randomBytes(16).toString("hex"));

export type Administrador = { id: string; nombre: string; email: string };

export function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function auditarPlataforma(
  tx: Tx,
  evento: { administradorId: string; accion: string; entidad: string; entidadId?: string; detalle?: Record<string, unknown> },
) {
  await tx.query(
    "insert into auditoria_plataforma (administrador_id, accion, entidad, entidad_id, detalle) values ($1, $2, $3, $4, $5)",
    [evento.administradorId, evento.accion, evento.entidad, evento.entidadId ?? null, evento.detalle ?? {}],
  );
}

export async function iniciarSesionPlataforma(datos: { email: string; contrasena: string; ip?: string | null }) {
  limpiarSesionesSiToca();
  if (await conPlataforma((tx) => ipBloqueada(tx, datos.ip))) {
    await verificarContrasena(datos.contrasena, await hashFicticio);
    return null;
  }
  const sesion = await iniciarSesionCuentaPlataforma(datos);
  if (!sesion) await conPlataforma((tx) => registrarFalloIp(tx, datos.ip));
  return sesion;
}

async function iniciarSesionCuentaPlataforma(datos: { email: string; contrasena: string }) {
  return conPlataforma(async (tx) => {
    const { rows } = await tx.query<{ id: string; contrasena_hash: string; activo: boolean; bloqueado: boolean }>(
      `select id, contrasena_hash, activo, coalesce(bloqueado_hasta > now(), false) as bloqueado
       from administradores_plataforma where email = $1 for update`,
      [datos.email.trim().toLowerCase()],
    );
    const admin = rows[0];
    const valida = await verificarContrasena(datos.contrasena, admin?.contrasena_hash ?? (await hashFicticio));
    if (!admin || !admin.activo || admin.bloqueado) return null;

    if (!valida) {
      const { rows: filas } = await tx.query<{ intentos_fallidos: number }>(
        `update administradores_plataforma
         set intentos_fallidos = case when intentos_fallidos + 1 >= $2 then 0 else intentos_fallidos + 1 end,
             bloqueado_hasta = case when intentos_fallidos + 1 >= $2 then now() + $3::interval else null end
         where id = $1
         returning intentos_fallidos`,
        [admin.id, MAX_INTENTOS, BLOQUEO],
      );
      if (filas[0].intentos_fallidos === 0) {
        await auditarPlataforma(tx, { administradorId: admin.id, accion: "sesion.bloqueada", entidad: "administrador", entidadId: admin.id });
      }
      return null;
    }

    await tx.query("update administradores_plataforma set intentos_fallidos = 0, bloqueado_hasta = null where id = $1", [admin.id]);
    await tx.query("delete from sesiones_plataforma where administrador_id = $1 and expira_en <= now()", [admin.id]);

    // La sesión nace sin verificar: solo sirve para escribir el código del doble factor (ver doble-factor.ts).
    const token = randomBytes(32).toString("base64url");
    await tx.query(
      "insert into sesiones_plataforma (administrador_id, token_hash, expira_en, verificada) values ($1, $2, $3, false)",
      [admin.id, hashToken(token), new Date(Date.now() + DURACION_VERIFICACION_MS)],
    );
    await auditarPlataforma(tx, { administradorId: admin.id, accion: "sesion.contrasena_validada", entidad: "administrador", entidadId: admin.id });
    return { token, expiraEn: new Date(Date.now() + DURACION_SESION_PLATAFORMA_MS) };
  });
}

export async function validarSesionPlataforma(token: string): Promise<Administrador | null> {
  return conPlataforma(async (tx) => {
    const { rows } = await tx.query<Administrador>(
      `select a.id, a.nombre, a.email
       from sesiones_plataforma s join administradores_plataforma a on a.id = s.administrador_id
       where s.token_hash = $1 and s.expira_en > now() and s.verificada and a.activo`,
      [hashToken(token)],
    );
    return rows[0] ?? null;
  });
}

export async function cerrarSesionPlataforma(token: string) {
  await conPlataforma(async (tx) => {
    const { rows } = await tx.query<{ administrador_id: string }>(
      "delete from sesiones_plataforma where token_hash = $1 returning administrador_id",
      [hashToken(token)],
    );
    if (rows[0]) {
      await auditarPlataforma(tx, {
        administradorId: rows[0].administrador_id,
        accion: "sesion.cerrada",
        entidad: "administrador",
        entidadId: rows[0].administrador_id,
      });
    }
  });
}
