import { z } from "zod";
import { campoDecimal, esPositivo } from "@/lib/decimal";
import type { Actor } from "@/server/auth/sesiones";
import { registrarAuditoria } from "@/server/auditoria";
import { conTenant, type Tx } from "@/server/db/pool";
import { ErrorNegocio } from "@/server/errores";
import { exigir, POR_PAGINA } from "./catalogo";

const ajusteSchema = z.object({
  operacionId: z.uuid("Vuelve a abrir el formulario e inténtalo de nuevo."),
  bodegaId: z.uuid("Elige una bodega"),
  varianteId: z.uuid("Elige un producto"),
  direccion: z.enum(["entrada", "salida"], "Elige si es entrada o salida"),
  cantidad: campoDecimal(3, "la cantidad"),
  motivo: z.string("Escribe el motivo del ajuste").trim().min(3, "Escribe el motivo del ajuste").max(300),
});

/** Inserta un movimiento. La salida bloquea la variante para que dos operaciones simultáneas no dejen existencias negativas. */
export async function insertarMovimiento(
  tx: Tx,
  mov: {
    tenantId: string;
    usuarioId: string;
    bodegaId: string;
    varianteId: string;
    tipo: "inicial" | "ajuste";
    cantidad: string;
    salida?: boolean;
    motivo: string;
    operacionId?: string;
  },
) {
  const { rows: variantes } = await tx.query<{ controla_inventario: boolean }>(
    `select p.controla_inventario from variantes v join productos p on p.id = v.producto_id
     where v.id = $1 for update of v`,
    [mov.varianteId],
  );
  if (!variantes[0]) throw new ErrorNegocio("Producto no encontrado.");
  if (!variantes[0].controla_inventario) throw new ErrorNegocio("Este producto no controla inventario.");

  if (mov.operacionId) {
    const repetida = await tx.query("select 1 from movimientos_inventario where operacion_id = $1", [mov.operacionId]);
    if (repetida.rowCount) return false;
  }

  if (mov.salida) {
    const { rows } = await tx.query<{ alcanza: boolean }>(
      `select coalesce(sum(cantidad), 0) >= $3::numeric as alcanza
       from movimientos_inventario where variante_id = $1 and bodega_id = $2`,
      [mov.varianteId, mov.bodegaId, mov.cantidad],
    );
    if (!rows[0].alcanza) throw new ErrorNegocio("No hay existencias suficientes en esa bodega.");
  }

  await tx.query(
    `insert into movimientos_inventario
       (tenant_id, bodega_id, variante_id, tipo, cantidad, motivo, usuario_id, operacion_id)
     values ($1, $2, $3, $4, $5::numeric * $6, $7, $8, coalesce($9::uuid, gen_random_uuid()))`,
    [
      mov.tenantId,
      mov.bodegaId,
      mov.varianteId,
      mov.tipo,
      mov.cantidad,
      mov.salida ? -1 : 1,
      mov.motivo,
      mov.usuarioId,
      mov.operacionId ?? null,
    ],
  );
  return true;
}

/** Una corrección es siempre un movimiento nuevo con motivo y usuario. Reintentar la misma operación no la repite. */
export async function registrarAjuste(actor: Actor, entrada: unknown) {
  exigir(actor, "inventario:ajustar");
  const resultado = ajusteSchema.safeParse(entrada);
  if (!resultado.success) throw new ErrorNegocio(resultado.error.issues[0].message);
  const datos = resultado.data;
  if (!esPositivo(datos.cantidad)) throw new ErrorNegocio("La cantidad debe ser mayor que cero.");

  return conTenant(actor.tenantId, async (tx) => {
    const bodega = await tx.query("select 1 from bodegas where id = $1 and activo", [datos.bodegaId]);
    if (!bodega.rowCount) throw new ErrorNegocio("Bodega no encontrada.");

    const aplicado = await insertarMovimiento(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      bodegaId: datos.bodegaId,
      varianteId: datos.varianteId,
      tipo: "ajuste",
      cantidad: datos.cantidad,
      salida: datos.direccion === "salida",
      motivo: datos.motivo,
      operacionId: datos.operacionId,
    });
    if (aplicado) {
      await registrarAuditoria(tx, {
        tenantId: actor.tenantId,
        usuarioId: actor.usuario.id,
        accion: "inventario.ajustado",
        entidad: "variante",
        entidadId: datos.varianteId,
        detalle: { direccion: datos.direccion, cantidad: datos.cantidad, motivo: datos.motivo },
      });
    }
    return aplicado;
  });
}

export async function listarMovimientos(actor: Actor, opciones: { varianteId?: string; pagina?: number } = {}) {
  exigir(actor, "inventario:ver");
  const pagina = Math.max(1, opciones.pagina ?? 1);
  const varianteId = z.uuid().safeParse(opciones.varianteId).success ? opciones.varianteId : null;
  const { rows } = await conTenant(actor.tenantId, (tx) =>
    tx.query<{
      id: string;
      creado_en: Date;
      producto: string;
      variante: string;
      bodega: string;
      tipo: string;
      cantidad: string;
      motivo: string;
      usuario: string;
    }>(
      `select m.id, m.creado_en, p.nombre as producto, v.nombre as variante, b.nombre as bodega,
              m.tipo, m.cantidad, m.motivo, u.nombre as usuario
       from movimientos_inventario m
       join variantes v on v.id = m.variante_id
       join productos p on p.id = v.producto_id
       join bodegas b on b.id = m.bodega_id
       join usuarios u on u.id = m.usuario_id
       where ($1::uuid is null or m.variante_id = $1)
       order by m.id desc limit $2 offset $3`,
      [varianteId, POR_PAGINA + 1, (pagina - 1) * POR_PAGINA],
    ),
  );
  return { filas: rows.slice(0, POR_PAGINA), hayMas: rows.length > POR_PAGINA, pagina };
}
