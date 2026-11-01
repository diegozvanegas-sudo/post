import { createHash, randomBytes } from "node:crypto";
import type { FuncionesActivas, Perfil } from "@/lib/funciones";
import { normalizarMarca, type Marca } from "@/lib/marca";
import type { Rol } from "@/lib/permisos";
import { registrarAuditoria } from "@/server/auditoria";
import { conTenant, obtenerPool } from "@/server/db/pool";
import { hashContrasena, verificarContrasena } from "./contrasena";

export const DURACION_SESION_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_INTENTOS = 5;
const BLOQUEO = "15 minutes";

// Evita que el tiempo de respuesta revele si un correo existe.
const hashFicticio = hashContrasena(randomBytes(16).toString("hex"));

export type Contexto = {
  tenantId: string;
  usuario: { id: string; nombre: string; email: string; rol: Rol };
  negocio: { nombre: string; slug: string; perfil: Perfil; funciones: FuncionesActivas; marca: Marca };
};

export type Actor = { tenantId: string; usuario: { id: string; rol: Rol } };

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export async function buscarNegocioPublico(slug: string) {
  const { rows } = await obtenerPool().query<{ id: string; slug: string; nombre: string; marca: unknown }>(
    "select * from marca_publica($1)",
    [slug],
  );
  const negocio = rows[0];
  return negocio ? { ...negocio, marca: normalizarMarca(negocio.marca) } : null;
}

/** Devuelve la sesión nueva, o null sin explicar el motivo para no revelar qué cuentas existen. */
export async function iniciarSesion(datos: { slug: string; email: string; contrasena: string }) {
  const negocio = await buscarNegocioPublico(datos.slug);
  if (!negocio) {
    await verificarContrasena(datos.contrasena, await hashFicticio);
    return null;
  }

  return conTenant(negocio.id, async (tx) => {
    const { rows } = await tx.query<{
      id: string;
      contrasena_hash: string;
      activo: boolean;
      bloqueado: boolean;
    }>(
      `select id, contrasena_hash, activo, coalesce(bloqueado_hasta > now(), false) as bloqueado
       from usuarios where email = $1 for update`,
      [datos.email.trim().toLowerCase()],
    );
    const usuario = rows[0];
    const valida = await verificarContrasena(datos.contrasena, usuario?.contrasena_hash ?? (await hashFicticio));
    if (!usuario || !usuario.activo || usuario.bloqueado) return null;

    if (!valida) {
      const { rows: filas } = await tx.query<{ intentos_fallidos: number }>(
        `update usuarios
         set intentos_fallidos = case when intentos_fallidos + 1 >= $2 then 0 else intentos_fallidos + 1 end,
             bloqueado_hasta = case when intentos_fallidos + 1 >= $2 then now() + $3::interval else null end
         where id = $1
         returning intentos_fallidos`,
        [usuario.id, MAX_INTENTOS, BLOQUEO],
      );
      if (filas[0].intentos_fallidos === 0) {
        await registrarAuditoria(tx, {
          tenantId: negocio.id,
          usuarioId: usuario.id,
          accion: "sesion.bloqueada",
          entidad: "usuario",
          entidadId: usuario.id,
        });
      }
      return null;
    }

    await tx.query("update usuarios set intentos_fallidos = 0, bloqueado_hasta = null where id = $1", [usuario.id]);
    await tx.query("delete from sesiones where usuario_id = $1 and expira_en <= now()", [usuario.id]);

    const token = randomBytes(32).toString("base64url");
    const expiraEn = new Date(Date.now() + DURACION_SESION_MS);
    await tx.query("insert into sesiones (tenant_id, usuario_id, token_hash, expira_en) values ($1, $2, $3, $4)", [
      negocio.id,
      usuario.id,
      hashToken(token),
      expiraEn,
    ]);
    await registrarAuditoria(tx, {
      tenantId: negocio.id,
      usuarioId: usuario.id,
      accion: "sesion.iniciada",
      entidad: "usuario",
      entidadId: usuario.id,
    });
    return { token, expiraEn };
  });
}

async function resolverToken(token: string) {
  const { rows } = await obtenerPool().query<{ tenant_id: string; usuario_id: string }>(
    "select * from sesion_por_token($1)",
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

/** El negocio del usuario sale siempre de su sesión, nunca de lo que envíe el navegador. */
export async function validarSesion(token: string): Promise<Contexto | null> {
  const sesion = await resolverToken(token);
  if (!sesion) return null;

  return conTenant(sesion.tenant_id, async (tx) => {
    const usuario = await tx.query<{ id: string; nombre: string; email: string; rol: Rol }>(
      "select id, nombre, email, rol from usuarios where id = $1",
      [sesion.usuario_id],
    );
    const negocio = await tx.query<{
      nombre: string;
      slug: string;
      perfil: Perfil;
      funciones: FuncionesActivas;
      marca: unknown;
    }>("select nombre, slug, perfil, funciones, marca from tenants where id = $1", [sesion.tenant_id]);
    return {
      tenantId: sesion.tenant_id,
      usuario: usuario.rows[0],
      negocio: { ...negocio.rows[0], marca: normalizarMarca(negocio.rows[0].marca) },
    };
  });
}

export async function cerrarSesion(token: string) {
  const sesion = await resolverToken(token);
  if (!sesion) return;
  await conTenant(sesion.tenant_id, async (tx) => {
    await tx.query("delete from sesiones where token_hash = $1", [hashToken(token)]);
    await registrarAuditoria(tx, {
      tenantId: sesion.tenant_id,
      usuarioId: sesion.usuario_id,
      accion: "sesion.cerrada",
      entidad: "usuario",
      entidadId: sesion.usuario_id,
    });
  });
}
