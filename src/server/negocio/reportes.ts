import { z } from "zod";
import type { Actor } from "@/server/auth/sesiones";
import { conTenant } from "@/server/db/pool";
import { ErrorNegocio } from "@/server/errores";
import { hoyEn, ZONA_PREDETERMINADA } from "@/lib/fechas";
import { puede } from "@/lib/permisos";
import { exigir } from "./catalogo";

/** Para las pruebas y los negocios que no la cambiaron: el día en Colombia. */
export function hoyEnColombia(ahora = new Date()) {
  return hoyEn(ZONA_PREDETERMINADA, ahora);
}

const fechaValida = z.iso.date("Fecha no válida.");

export const esFechaValida = (fecha: string | undefined): fecha is string => fechaValida.safeParse(fecha).success;

// $1 es la fecha y $2 la zona horaria del negocio. Una venta cuenta el día en que se hizo, aunque haya subido después sin conexión.
// Una devolución o anulación cuenta el día en que se registró, que es cuando sale el dinero.
const RANGO = `rango as (
  select ($1::date)::timestamp at time zone $2::text as desde,
         ($1::date + 1)::timestamp at time zone $2::text as hasta
), dia_ventas as (
  select v.* from ventas v, rango r where v.vendida_en >= r.desde and v.vendida_en < r.hasta
), dia_devoluciones as (
  select d.*, t.caja_id from devoluciones d join turnos_caja t on t.id = d.turno_id, rango r
  where d.creado_en >= r.desde and d.creado_en < r.hasta
)`;

export type FilaResumen = {
  caja: string | null;
  ventas: string;
  vendido: string;
  descuentos: string;
  anulaciones: string;
  devoluciones: string;
  devuelto: string;
  neto: string;
};

/**
 * Ventas, devoluciones, medios de pago, cierres y, solo para quien ve costos, la ganancia de un día.
 * Solo lee: no cambia nada. La fila con caja en null es el total del negocio.
 */
export async function resumenDelDia(actor: Actor, fecha: string) {
  exigir(actor, "reportes:ver_dia");
  if (!esFechaValida(fecha)) throw new ErrorNegocio("Fecha no válida.");
  const verCostos = puede(actor.usuario.rol, "costos:ver");

  return conTenant(actor.tenantId, async (tx) => {
    const { rows: negocio } = await tx.query<{ zona: string }>("select zona_horaria as zona from tenants where id = $1", [actor.tenantId]);
    const zona = negocio[0].zona;
    const filas = await tx.query<FilaResumen>(
      `with ${RANGO}, mov as (
         select caja_id, 1 as ventas, total as vendido, descuento, 0 as anulaciones, 0 as devoluciones, 0::numeric as devuelto
         from dia_ventas
         union all
         select caja_id, 0, 0, 0, (tipo = 'anulacion')::int, (tipo = 'devolucion')::int, total
         from dia_devoluciones
       )
       select c.nombre as caja,
              coalesce(sum(m.ventas), 0)::text as ventas,
              coalesce(sum(m.vendido), 0)::numeric(14, 2)::text as vendido,
              coalesce(sum(m.descuento), 0)::numeric(14, 2)::text as descuentos,
              coalesce(sum(m.anulaciones), 0)::text as anulaciones,
              coalesce(sum(m.devoluciones), 0)::text as devoluciones,
              coalesce(sum(m.devuelto), 0)::numeric(14, 2)::text as devuelto,
              (coalesce(sum(m.vendido), 0) - coalesce(sum(m.devuelto), 0))::numeric(14, 2)::text as neto
       from mov m join cajas c on c.id = m.caja_id
       group by rollup ((c.id, c.nombre))
       order by grouping(c.id), c.nombre`,
      [fecha, zona],
    );
    // Sin movimientos, rollup no devuelve ni la fila del total.
    const total = filas.rows.find((f) => f.caja === null) ?? {
      caja: null, ventas: "0", vendido: "0.00", descuentos: "0.00", anulaciones: "0", devoluciones: "0", devuelto: "0.00", neto: "0.00",
    };
    const cajas = filas.rows.filter((f) => f.caja !== null);

    // Neto que entró por cada medio: lo pagado, menos el cambio entregado y lo reembolsado.
    const medios = await tx.query<{ medio: string; valor: string }>(
      `with ${RANGO}
       select medio, sum(valor)::numeric(14, 2)::text as valor from (
         select p.medio, p.valor from pagos_venta p join dia_ventas v on v.id = p.venta_id
         union all
         select 'efectivo', -cambio from dia_ventas where cambio > 0
         union all
         select medio_reembolso, -total from dia_devoluciones
       ) m
       -- El saldo a favor de un cambio entra y sale en la misma operación: no es dinero.
       where medio <> 'cambio'
       group by medio
       order by array_position(array['efectivo', 'tarjeta', 'transferencia', 'otro'], medio)`,
      [fecha, zona],
    );

    // Lo vendido con precio libre, como Varios, menos lo devuelto de esas líneas.
    const libre = await tx.query<{ valor: string }>(
      `with ${RANGO}
       select (coalesce((select sum(l.total) from venta_lineas l join dia_ventas v on v.id = l.venta_id where l.precio_libre), 0)
             - coalesce((select sum(dl.total) from devolucion_lineas dl
                         join dia_devoluciones d on d.id = dl.devolucion_id
                         join venta_lineas l on l.id = dl.venta_linea_id
                         where l.precio_libre), 0))::numeric(14, 2)::text as valor`,
      [fecha, zona],
    );

    const cierres = await tx.query<{
      id: string;
      caja: string;
      cerrado_en: Date;
      cerrado_por: string;
      conteos: { medio: string; esperado: string; contado: string; diferencia: string }[];
    }>(
      `with ${RANGO}
       select t.id, c.nombre as caja, t.cerrado_en, u.nombre as cerrado_por,
              coalesce(
                (select json_agg(json_build_object('medio', k.medio, 'esperado', k.esperado::text, 'contado', k.contado::text, 'diferencia', k.diferencia::text)
                        order by array_position(array['efectivo', 'tarjeta', 'transferencia'], k.medio))
                 from conteos_cierre k where k.turno_id = t.id),
                -- Cierres hechos antes de contar por medio: solo efectivo.
                json_build_array(json_build_object('medio', 'efectivo', 'esperado', t.esperado::text, 'contado', t.contado::text, 'diferencia', t.diferencia::text))
              ) as conteos
       from turnos_caja t join cajas c on c.id = t.caja_id join usuarios u on u.id = t.cerrado_por, rango r
       where t.cerrado_en >= r.desde and t.cerrado_en < r.hasta
       order by t.cerrado_en`,
      [fecha, zona],
    );

    let ganancia: { ventasSinIva: string; costo: string; ganancia: string; lineasSinCosto: string; ventasSinCosto: string } | null = null;
    if (verCostos) {
      // Ganancia = venta sin IVA menos costo, solo de las líneas con costo. Lo devuelto resta en la misma proporción.
      const g = await tx.query<{ ventas_sin_iva: string; costo: string; ganancia: string; lineas_sin_costo: string; ventas_sin_costo: string }>(
        `with ${RANGO}, partes as (
           select l.base, case when l.costo is null then null else round(l.costo * l.cantidad, 2) end as costo
           from venta_lineas l join dia_ventas v on v.id = l.venta_id
           union all
           select -dl.base, case when l.costo is null then null else -round(l.costo * dl.cantidad, 2) end
           from devolucion_lineas dl
           join dia_devoluciones d on d.id = dl.devolucion_id
           join venta_lineas l on l.id = dl.venta_linea_id
         )
         select coalesce(sum(base) filter (where costo is not null), 0)::numeric(14, 2)::text as ventas_sin_iva,
                coalesce(sum(costo), 0)::numeric(14, 2)::text as costo,
                (coalesce(sum(base) filter (where costo is not null), 0) - coalesce(sum(costo), 0))::numeric(14, 2)::text as ganancia,
                count(*) filter (where costo is null and base > 0)::text as lineas_sin_costo,
                coalesce(sum(base) filter (where costo is null), 0)::numeric(14, 2)::text as ventas_sin_costo
         from partes`,
        [fecha, zona],
      );
      const fila = g.rows[0];
      ganancia = {
        ventasSinIva: fila.ventas_sin_iva,
        costo: fila.costo,
        ganancia: fila.ganancia,
        lineasSinCosto: fila.lineas_sin_costo,
        ventasSinCosto: fila.ventas_sin_costo,
      };
    }

    return { fecha, zona, total, cajas, medios: medios.rows, precioLibre: libre.rows[0].valor, cierres: cierres.rows, ganancia };
  });
}
