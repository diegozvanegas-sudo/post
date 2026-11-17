import { z } from "zod";
import { puede, puedeGestionarRol, ROLES, type Rol } from "@/lib/permisos";
import { generarContrasena, hashContrasena, LARGO_MINIMO_CONTRASENA } from "@/server/auth/contrasena";
import type { Actor } from "@/server/auth/sesiones";
import { registrarAuditoria } from "@/server/auditoria";
import { conTenant } from "@/server/db/pool";
import { ErrorNegocio, ErrorPermiso } from "@/server/errores";

const nuevoUsuarioSchema = z.object({
  nombre: z.string().trim().min(1, "Escribe el nombre").max(120),
  email: z.string().trim().toLowerCase().pipe(z.email("Escribe un correo válido")),
  contrasena: z.string().min(LARGO_MINIMO_CONTRASENA, `La contraseña debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres`).max(200),
  rol: z.enum(ROLES, "Elige un rol"),
});

export async function listarUsuarios(actor: Actor) {
  if (!puede(actor.usuario.rol, "usuarios:gestionar")) throw new ErrorPermiso();
  return conTenant(actor.tenantId, async (tx) => {
    const { rows } = await tx.query<{ id: string; nombre: string; email: string; rol: Rol; activo: boolean }>(
      "select id, nombre, email, rol, activo from usuarios order by activo desc, nombre",
    );
    return rows;
  });
}

export async function crearUsuario(actor: Actor, entrada: unknown) {
  const resultado = nuevoUsuarioSchema.safeParse(entrada);
  if (!puede(actor.usuario.rol, "usuarios:gestionar")) throw new ErrorPermiso();
  if (!resultado.success) throw new ErrorNegocio(resultado.error.issues[0].message);
  const datos = resultado.data;
  if (!puedeGestionarRol(actor.usuario.rol, datos.rol)) throw new ErrorPermiso();

  const contrasenaHash = await hashContrasena(datos.contrasena);
  return conTenant(actor.tenantId, async (tx) => {
    const existente = await tx.query("select 1 from usuarios where email = $1", [datos.email]);
    if (existente.rowCount) throw new ErrorNegocio("Ya existe un usuario con ese correo.");

    const { rows } = await tx.query<{ id: string }>(
      `insert into usuarios (tenant_id, email, nombre, contrasena_hash, rol, debe_cambiar_contrasena)
       select $1, $2, $3, $4, $5, cambiar_contrasena_inicial from tenants where id = $1
       returning id`,
      [actor.tenantId, datos.email, datos.nombre, contrasenaHash, datos.rol],
    );
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "usuario.creado",
      entidad: "usuario",
      entidadId: rows[0].id,
      detalle: { rol: datos.rol },
    });
    return rows[0].id;
  });
}

export async function obtenerAjustesUsuarios(actor: Actor) {
  if (!puede(actor.usuario.rol, "usuarios:gestionar")) throw new ErrorPermiso();
  const { rows } = await conTenant(actor.tenantId, (tx) =>
    tx.query<{ cambiar_contrasena_inicial: boolean }>("select cambiar_contrasena_inicial from tenants where id = $1", [actor.tenantId]),
  );
  return { cambiarContrasenaInicial: rows[0].cambiar_contrasena_inicial };
}

/** Bajar una medida de seguridad es decisión del dueño, no del administrador. */
export async function guardarAjustesUsuarios(actor: Actor, entrada: unknown) {
  if (actor.usuario.rol !== "dueno") throw new ErrorPermiso();
  const resultado = z.object({ cambiarContrasenaInicial: z.boolean() }).safeParse(entrada);
  if (!resultado.success) throw new ErrorNegocio("Revisa los ajustes de usuarios.");
  await conTenant(actor.tenantId, async (tx) => {
    await tx.query("update tenants set cambiar_contrasena_inicial = $1 where id = $2", [resultado.data.cambiarContrasenaInicial, actor.tenantId]);
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "usuarios.configurados",
      entidad: "tenant",
      entidadId: actor.tenantId,
      detalle: resultado.data,
    });
  });
}

/** Devuelve la contraseña temporal una sola vez. Cierra las sesiones del usuario y lo obliga a cambiarla. */
export async function restablecerContrasena(actor: Actor, usuarioId: string) {
  if (!puede(actor.usuario.rol, "usuarios:gestionar")) throw new ErrorPermiso();
  if (!z.uuid().safeParse(usuarioId).success) throw new ErrorNegocio("Usuario no encontrado.");
  if (usuarioId === actor.usuario.id) throw new ErrorNegocio("Para tu propia cuenta, usa el cambio de contraseña.");

  const contrasenaTemporal = generarContrasena();
  const contrasenaHash = await hashContrasena(contrasenaTemporal);
  await conTenant(actor.tenantId, async (tx) => {
    const { rows } = await tx.query<{ rol: Rol }>("select rol from usuarios where id = $1 for update", [usuarioId]);
    if (!rows[0]) throw new ErrorNegocio("Usuario no encontrado.");
    if (!puedeGestionarRol(actor.usuario.rol, rows[0].rol)) throw new ErrorPermiso();

    await tx.query(
      `update usuarios set contrasena_hash = $1, debe_cambiar_contrasena = true, intentos_fallidos = 0, bloqueado_hasta = null
       where id = $2`,
      [contrasenaHash, usuarioId],
    );
    await tx.query("delete from sesiones where usuario_id = $1", [usuarioId]);
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "usuario.contrasena_restablecida",
      entidad: "usuario",
      entidadId: usuarioId,
    });
  });
  return contrasenaTemporal;
}

export async function cambiarActivoUsuario(actor: Actor, usuarioId: string, activo: boolean) {
  if (!puede(actor.usuario.rol, "usuarios:gestionar")) throw new ErrorPermiso();
  if (!z.uuid().safeParse(usuarioId).success) throw new ErrorNegocio("Usuario no encontrado.");
  if (usuarioId === actor.usuario.id) throw new ErrorNegocio("No puedes cambiar el estado de tu propia cuenta.");

  await conTenant(actor.tenantId, async (tx) => {
    const { rows } = await tx.query<{ rol: Rol }>("select rol from usuarios where id = $1 for update", [usuarioId]);
    if (!rows[0]) throw new ErrorNegocio("Usuario no encontrado.");
    if (!puedeGestionarRol(actor.usuario.rol, rows[0].rol)) throw new ErrorPermiso();

    await tx.query("update usuarios set activo = $1 where id = $2", [activo, usuarioId]);
    if (!activo) await tx.query("delete from sesiones where usuario_id = $1", [usuarioId]);
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: activo ? "usuario.activado" : "usuario.desactivado",
      entidad: "usuario",
      entidadId: usuarioId,
    });
  });
}
