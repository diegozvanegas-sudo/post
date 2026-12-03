import { z } from "zod";
import type { Actor } from "@/server/auth/sesiones";
import { registrarAuditoria } from "@/server/auditoria";
import { conTenant, type Tx } from "@/server/db/pool";
import { ErrorNegocio } from "@/server/errores";
import { exigir } from "./catalogo";

// Cajas del negocio. La serie (C1, C2…) la asigna la base al crearla y nunca cambia: numera los recibos de esa caja.
// Una caja no se borra: se desactiva, para que sus ventas y turnos sigan apuntando a ella.

const nombreCaja = z.string().trim().min(1, "Escribe el nombre de la caja").max(60, "El nombre admite hasta 60 caracteres");
const idCaja = z.uuid("Caja no encontrada.");

function validar<T>(esquema: z.ZodType<T>, entrada: unknown): T {
  const resultado = esquema.safeParse(entrada);
  if (!resultado.success) throw new ErrorNegocio(resultado.error.issues[0].message);
  return resultado.data;
}

export type CajaGestion = {
  id: string;
  nombre: string;
  serie: string;
  sucursal: string;
  activo: boolean;
  abierta: boolean;
};

export async function listarCajasGestion(actor: Actor) {
  exigir(actor, "ventas:configurar");
  return conTenant(actor.tenantId, async (tx) => {
    const cajas = await tx.query<CajaGestion>(
      `select c.id, c.nombre, c.serie, s.nombre as sucursal, c.activo,
              exists (select 1 from turnos_caja t where t.caja_id = c.id and t.cerrado_en is null) as abierta
       from cajas c join sucursales s on s.id = c.sucursal_id
       order by c.activo desc, c.creado_en`,
    );
    const sucursales = await tx.query<{ id: string; nombre: string }>("select id, nombre from sucursales where activo order by creado_en");
    return { cajas: cajas.rows, sucursales: sucursales.rows };
  });
}

async function exigirNombreLibre(tx: Tx, nombre: string, excepto: string | null) {
  const { rowCount } = await tx.query("select 1 from cajas where lower(nombre) = lower($1) and id is distinct from $2", [nombre, excepto]);
  if (rowCount) throw new ErrorNegocio("Ya hay una caja con ese nombre.");
}

/** Un bloqueo por negocio, para que dos cajas creadas al mismo tiempo no reciban la misma serie ni el mismo nombre. */
const bloquearCajasDelNegocio = (tx: Tx, tenantId: string) => tx.query("select pg_advisory_xact_lock(hashtext('cajas:' || $1))", [tenantId]);

export async function crearCaja(actor: Actor, entrada: unknown) {
  exigir(actor, "ventas:configurar");
  const datos = validar(z.object({ nombre: nombreCaja, sucursalId: z.string().trim().default("") }), entrada);
  return conTenant(actor.tenantId, async (tx) => {
    await bloquearCajasDelNegocio(tx, actor.tenantId);
    const { rows: sucursales } = await tx.query<{ id: string }>(
      datos.sucursalId
        ? "select id from sucursales where id::text = $1 and activo"
        : "select id from sucursales where activo order by creado_en limit 1",
      datos.sucursalId ? [datos.sucursalId] : [],
    );
    if (!sucursales[0]) throw new ErrorNegocio("Elige una sucursal.");
    await exigirNombreLibre(tx, datos.nombre, null);
    const { rows } = await tx.query<{ id: string; serie: string }>(
      "insert into cajas (tenant_id, sucursal_id, nombre) values ($1, $2, $3) returning id, serie",
      [actor.tenantId, sucursales[0].id, datos.nombre],
    );
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "caja.creada",
      entidad: "caja",
      entidadId: rows[0].id,
      detalle: { nombre: datos.nombre, serie: rows[0].serie },
    });
    return rows[0];
  });
}

export async function renombrarCaja(actor: Actor, cajaId: string, entrada: unknown) {
  exigir(actor, "ventas:configurar");
  const id = validar(idCaja, cajaId);
  const { nombre } = validar(z.object({ nombre: nombreCaja }), entrada);
  await conTenant(actor.tenantId, async (tx) => {
    await bloquearCajasDelNegocio(tx, actor.tenantId);
    const { rows } = await tx.query<{ nombre: string }>("select nombre from cajas where id = $1 for update", [id]);
    if (!rows[0]) throw new ErrorNegocio("Caja no encontrada.");
    if (rows[0].nombre === nombre) return;
    await exigirNombreLibre(tx, nombre, id);
    await tx.query("update cajas set nombre = $1 where id = $2", [nombre, id]);
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "caja.renombrada",
      entidad: "caja",
      entidadId: id,
      detalle: { antes: rows[0].nombre, despues: nombre },
    });
  });
}

export async function cambiarActivoCaja(actor: Actor, cajaId: string, activo: boolean) {
  exigir(actor, "ventas:configurar");
  const id = validar(idCaja, cajaId);
  await conTenant(actor.tenantId, async (tx) => {
    await bloquearCajasDelNegocio(tx, actor.tenantId);
    // Bloquea la caja: abrirTurno la lee con "for share", así que no se abre un turno mientras se desactiva.
    const { rows } = await tx.query<{ activo: boolean }>("select activo from cajas where id = $1 for update", [id]);
    if (!rows[0]) throw new ErrorNegocio("Caja no encontrada.");
    if (rows[0].activo === activo) return;
    if (!activo) {
      const turno = await tx.query("select 1 from turnos_caja where caja_id = $1 and cerrado_en is null", [id]);
      if (turno.rowCount) throw new ErrorNegocio("Cierra el turno de esa caja antes de desactivarla.");
      const otras = await tx.query("select 1 from cajas where activo and id <> $1", [id]);
      if (!otras.rowCount) throw new ErrorNegocio("Debe quedar al menos una caja activa.");
    }
    await tx.query("update cajas set activo = $1 where id = $2", [activo, id]);
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: activo ? "caja.activada" : "caja.desactivada",
      entidad: "caja",
      entidadId: id,
    });
  });
}
