import { z } from "zod";
import { campoDecimal, esPositivo } from "@/lib/decimal";
import type { Actor } from "@/server/auth/sesiones";
import { registrarAuditoria } from "@/server/auditoria";
import { conTenant, type Tx } from "@/server/db/pool";
import { ErrorNegocio } from "@/server/errores";
import { exigir } from "./catalogo";

const TAMANO_RANGO = 200;

function validar<T>(schema: z.ZodType<T>, entrada: unknown) {
  const resultado = schema.safeParse(entrada);
  if (!resultado.success) throw new ErrorNegocio(resultado.error.issues[0].message);
  return resultado.data;
}

const notas = z.string().trim().max(300).default("").transform((v) => v || null);

/** Lo que la pantalla de caja guarda en el dispositivo para seguir vendiendo sin conexión. Nunca incluye costos. */
export async function obtenerDatosCaja(actor: Actor) {
  exigir(actor, "ventas:registrar");
  return conTenant(actor.tenantId, async (tx) => {
    const cajas = await tx.query<{ id: string; nombre: string; serie: string; turno_id: string | null }>(
      `select c.id, c.nombre, c.serie, t.id as turno_id
       from cajas c left join turnos_caja t on t.caja_id = c.id and t.cerrado_en is null
       where c.activo order by c.creado_en`,
    );
    const catalogo = await tx.query<{
      variante_id: string;
      producto: string;
      variante: string;
      sku: string | null;
      codigo_barras: string | null;
      precio: string;
      tasa: string;
      unidad: string;
      controla_inventario: boolean;
      precio_libre: boolean;
      existencia: string;
    }>(
      `select v.id as variante_id, p.nombre as producto, v.nombre as variante, v.sku, v.codigo_barras,
              v.precio, i.tasa, p.unidad, p.controla_inventario, p.precio_libre,
              coalesce((select sum(e.cantidad) from existencias e where e.variante_id = v.id), 0) as existencia
       from variantes v
       join productos p on p.id = v.producto_id
       join impuestos i on i.id = p.impuesto_id
       where v.activo and p.activo
       order by p.nombre, v.nombre`,
    );
    const ajustes = await tx.query<{
      precio_libre_nota_obligatoria: boolean;
      cajero_descuenta: boolean;
      descuento_maximo_cajero: string | null;
      motivo_descuento_obligatorio: boolean;
      zona_horaria: string;
      redondeo_fraccion: number;
    }>(
      `select precio_libre_nota_obligatoria, cajero_descuenta, descuento_maximo_cajero, motivo_descuento_obligatorio, zona_horaria,
              redondeo_fraccion
       from tenants where id = $1`,
      [actor.tenantId],
    );
    const a = ajustes.rows[0];
    const { medios } = await leerAjustesCaja(tx, actor.tenantId);
    return {
      cajas: cajas.rows,
      catalogo: catalogo.rows,
      ajustes: {
        notaPrecioLibreObligatoria: a.precio_libre_nota_obligatoria,
        medios,
        cajeroDescuenta: a.cajero_descuenta,
        descuentoMaximoCajero: a.descuento_maximo_cajero,
        motivoDescuentoObligatorio: a.motivo_descuento_obligatorio,
        zonaHoraria: a.zona_horaria,
        redondeoFraccion: a.redondeo_fraccion,
      },
    };
  });
}

/** Reserva un bloque de números para un dispositivo. El contador avanza y nunca retrocede. */
export async function pedirRango(actor: Actor, entrada: unknown) {
  exigir(actor, "ventas:registrar");
  const datos = validar(z.object({ cajaId: z.uuid("Caja no encontrada."), dispositivoId: z.uuid("Dispositivo no válido.") }), entrada);
  return conTenant(actor.tenantId, async (tx) => {
    const { rows } = await tx.query<{ serie: string; desde: string; hasta: string }>(
      `update cajas set siguiente_numero = siguiente_numero + $2
       where id = $1 and activo
       returning serie, siguiente_numero - $2 as desde, siguiente_numero - 1 as hasta`,
      [datos.cajaId, TAMANO_RANGO],
    );
    if (!rows[0]) throw new ErrorNegocio("Caja no encontrada.");
    await tx.query(
      "insert into rangos_consecutivos (tenant_id, caja_id, dispositivo_id, desde, hasta) values ($1, $2, $3, $4, $5)",
      [actor.tenantId, datos.cajaId, datos.dispositivoId, rows[0].desde, rows[0].hasta],
    );
    return { cajaId: datos.cajaId, serie: rows[0].serie, siguiente: Number(rows[0].desde), hasta: Number(rows[0].hasta) };
  });
}

export async function abrirTurno(actor: Actor, entrada: unknown) {
  exigir(actor, "caja:operar");
  const datos = validar(z.object({ cajaId: z.uuid("Elige una caja"), base: campoDecimal(2, "el dinero inicial") }), entrada);
  try {
    return await conTenant(actor.tenantId, async (tx) => {
      const caja = await tx.query("select 1 from cajas where id = $1 and activo for share", [datos.cajaId]);
      if (!caja.rowCount) throw new ErrorNegocio("Caja no encontrada.");
      const { rows } = await tx.query<{ id: string }>(
        "insert into turnos_caja (tenant_id, caja_id, base, abierto_por) values ($1, $2, $3, $4) returning id",
        [actor.tenantId, datos.cajaId, datos.base, actor.usuario.id],
      );
      await registrarAuditoria(tx, {
        tenantId: actor.tenantId,
        usuarioId: actor.usuario.id,
        accion: "caja.abierta",
        entidad: "turno",
        entidadId: rows[0].id,
        detalle: { base: datos.base },
      });
      return rows[0].id;
    });
  } catch (error) {
    if ((error as { constraint?: string }).constraint === "turnos_uno_abierto") throw new ErrorNegocio("Esa caja ya está abierta.");
    throw error;
  }
}

/** Reintentar el mismo identificador no repite el movimiento. */
export async function registrarMovimientoCaja(actor: Actor, entrada: unknown) {
  exigir(actor, "caja:operar");
  const datos = validar(
    z.object({
      operacionId: z.uuid("Vuelve a abrir el formulario e inténtalo de nuevo."),
      turnoId: z.uuid("Turno no encontrado."),
      tipo: z.enum(["ingreso", "retiro"], "Elige si es ingreso o retiro"),
      valor: campoDecimal(2, "el valor"),
      motivo: z.string("Escribe el motivo").trim().min(3, "Escribe el motivo").max(300),
    }),
    entrada,
  );
  if (!esPositivo(datos.valor)) throw new ErrorNegocio("El valor debe ser mayor que cero.");
  return conTenant(actor.tenantId, async (tx) => {
    const turno = await tx.query("select 1 from turnos_caja where id = $1 and cerrado_en is null for share", [datos.turnoId]);
    if (!turno.rowCount) throw new ErrorNegocio("Esa caja ya está cerrada.");
    const { rowCount } = await tx.query(
      `insert into movimientos_caja (id, tenant_id, turno_id, tipo, valor, motivo, usuario_id)
       values ($1, $2, $3, $4, $5, $6, $7) on conflict (tenant_id, id) do nothing`,
      [datos.operacionId, actor.tenantId, datos.turnoId, datos.tipo, datos.valor, datos.motivo, actor.usuario.id],
    );
    if (rowCount) {
      await registrarAuditoria(tx, {
        tenantId: actor.tenantId,
        usuarioId: actor.usuario.id,
        accion: `caja.${datos.tipo}`,
        entidad: "turno",
        entidadId: datos.turnoId,
        detalle: { valor: datos.valor, motivo: datos.motivo },
      });
    }
    return Boolean(rowCount);
  });
}

/** Explica el efectivo esperado, y el neto de cada medio de pago. */
export async function resumirTurno(tx: Tx, turnoId: string) {
  const { rows } = await tx.query<{
    base: string;
    ventas: string;
    ventas_valor: string;
    efectivo: string;
    cambios: string;
    ingresos: string;
    retiros: string;
    reembolsos_efectivo: string;
    esperado: string;
  }>(
    `with v as (
       select count(*) as ventas, coalesce(sum(total), 0) as valor, coalesce(sum(cambio), 0) as cambios
       from ventas where turno_id = $1
     ), r as (
       select
         (select coalesce(sum(p.valor), 0) from pagos_venta p join ventas x on x.id = p.venta_id
          where x.turno_id = $1 and p.medio = 'efectivo') as efectivo,
         (select coalesce(sum(valor) filter (where tipo = 'ingreso'), 0) from movimientos_caja where turno_id = $1) as ingresos,
         (select coalesce(sum(valor) filter (where tipo = 'retiro'), 0) from movimientos_caja where turno_id = $1) as retiros,
         (select coalesce(sum(total), 0) from devoluciones where turno_id = $1 and medio_reembolso = 'efectivo') as reembolsos
     )
     select t.base, v.ventas, v.valor as ventas_valor, r.efectivo, v.cambios, r.ingresos, r.retiros,
            r.reembolsos as reembolsos_efectivo,
            t.base + r.efectivo - v.cambios + r.ingresos - r.retiros - r.reembolsos as esperado
     from turnos_caja t, v, r where t.id = $1`,
    [turnoId],
  );
  if (!rows[0]) throw new ErrorNegocio("Turno no encontrado.");
  const medios = await tx.query<{ medio: string; valor: string }>(
    `select medio, sum(valor) as valor from (
       select p.medio, p.valor
       from pagos_venta p join ventas x on x.id = p.venta_id where x.turno_id = $1
       union all
       select 'efectivo', -cambio from ventas where turno_id = $1 and cambio > 0
       union all
       select medio_reembolso, -total from devoluciones where turno_id = $1
     ) m group by medio order by medio`,
    [turnoId],
  );
  return { ...rows[0], medios: medios.rows };
}

export const MEDIOS_CONTADOS = ["efectivo", "tarjeta", "transferencia", "otro"] as const;
export type MedioContado = (typeof MEDIOS_CONTADOS)[number];
export type Conteo = { medio: MedioContado; esperado: string; contado: string; diferencia: string };

/** Cómo se cuenta cada medio al cerrar, y el nombre del campo en el formulario. */
export const CONTEO_POR_MEDIO: Record<MedioContado, { campo: string; nombre: string }> = {
  efectivo: { campo: "contado", nombre: "el efectivo contado" },
  tarjeta: { campo: "tarjeta", nombre: "el total del datáfono" },
  transferencia: { campo: "transferencia", nombre: "el total de transferencias" },
  otro: { campo: "otro", nombre: "el total de otros medios" },
};

export type AjustesCaja = { medios: MedioContado[]; cierreACiegas: boolean };

export async function leerAjustesCaja(tx: Tx, tenantId: string): Promise<AjustesCaja> {
  const { rows } = await tx.query<{ medios_pago: MedioContado[]; cierre_a_ciegas: boolean }>(
    "select medios_pago, cierre_a_ciegas from tenants where id = $1",
    [tenantId],
  );
  // Siempre en el mismo orden, con el efectivo primero.
  return { medios: MEDIOS_CONTADOS.filter((m) => rows[0].medios_pago.includes(m)), cierreACiegas: rows[0].cierre_a_ciegas };
}

/** Para la pantalla de turnos: qué medios se cuentan y si se muestra lo esperado antes de cerrar. */
export async function obtenerAjustesCaja(actor: Actor) {
  exigir(actor, "caja:operar");
  return conTenant(actor.tenantId, (tx) => leerAjustesCaja(tx, actor.tenantId));
}

async function leerConteos(tx: Tx, turnoId: string) {
  const { rows } = await tx.query<Conteo>(
    `select medio, esperado, contado, diferencia from conteos_cierre where turno_id = $1
     order by array_position(array['efectivo', 'tarjeta', 'transferencia', 'otro'], medio)`,
    [turnoId],
  );
  return rows;
}

/** Lo esperado de cada medio activo: el efectivo con base, cambio, retiros e ingresos; los demás, su neto. */
async function esperadosDe(tx: Tx, turnoId: string, medios: MedioContado[]) {
  const resumen = await resumirTurno(tx, turnoId);
  return medios.map((medio) => ({
    medio,
    esperado: medio === "efectivo" ? resumen.esperado : (resumen.medios.find((m) => m.medio === medio)?.valor ?? "0"),
  }));
}

/** Solo si el negocio desactivó el cierre a ciegas: lo esperado de un turno abierto. */
export async function esperadoDelTurno(actor: Actor, turnoId: string) {
  exigir(actor, "caja:operar");
  if (!z.uuid().safeParse(turnoId).success) return null;
  return conTenant(actor.tenantId, async (tx) => {
    const ajustes = await leerAjustesCaja(tx, actor.tenantId);
    if (ajustes.cierreACiegas) return null;
    const abierto = await tx.query("select 1 from turnos_caja where id = $1 and cerrado_en is null", [turnoId]);
    if (!abierto.rowCount) return null;
    return esperadosDe(tx, turnoId, ajustes.medios);
  });
}

/**
 * Compara lo contado de cada medio activo con lo esperado y registra las diferencias.
 * El efectivo se cuenta en la caja; la tarjeta, en el cierre del datáfono; la transferencia, en la app del banco.
 * Repetir un cierre devuelve el resultado que ya quedó.
 */
export async function cerrarTurno(actor: Actor, entrada: unknown) {
  exigir(actor, "caja:operar");
  const datos = validar(z.object({ turnoId: z.uuid("Turno no encontrado."), notas }), entrada);
  const valores = (entrada ?? {}) as Record<string, unknown>;
  return conTenant(actor.tenantId, async (tx) => {
    const { rows } = await tx.query<{ esperado: string | null; contado: string | null; diferencia: string | null }>(
      "select esperado, contado, diferencia from turnos_caja where id = $1 for update",
      [datos.turnoId],
    );
    if (!rows[0]) throw new ErrorNegocio("Turno no encontrado.");
    if (rows[0].contado !== null) {
      return { esperado: rows[0].esperado!, contado: rows[0].contado, diferencia: rows[0].diferencia!, conteos: await leerConteos(tx, datos.turnoId) };
    }

    // Se exige el conteo de cada medio activo, aunque sea 0. Un medio apagado no se cuenta.
    const { medios } = await leerAjustesCaja(tx, actor.tenantId);
    const contados = new Map<MedioContado, string>();
    for (const medio of medios) {
      const { campo, nombre } = CONTEO_POR_MEDIO[medio];
      contados.set(medio, validar(campoDecimal(2, nombre), valores[campo]));
    }
    const esperados = await esperadosDe(tx, datos.turnoId, medios);
    const efectivo = esperados.find((e) => e.medio === "efectivo")!.esperado;
    const cierre = await tx.query<{ esperado: string; contado: string; diferencia: string }>(
      `update turnos_caja
       set cerrado_por = $2, cerrado_en = now(), esperado = $3, contado = $4, diferencia = $4::numeric - $3::numeric, notas_cierre = $5
       where id = $1 returning esperado, contado, diferencia`,
      [datos.turnoId, actor.usuario.id, efectivo, contados.get("efectivo"), datos.notas],
    );
    await tx.query(
      `insert into conteos_cierre (tenant_id, turno_id, medio, esperado, contado, diferencia)
       select $1, $2, c.medio, c.esperado, c.contado, c.contado - c.esperado
       from unnest($3::text[], $4::numeric[], $5::numeric[]) as c (medio, esperado, contado)`,
      [actor.tenantId, datos.turnoId, medios, esperados.map((e) => e.esperado), medios.map((m) => contados.get(m))],
    );
    const conteos = await leerConteos(tx, datos.turnoId);
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "caja.cerrada",
      entidad: "turno",
      entidadId: datos.turnoId,
      detalle: { ...cierre.rows[0], conteos },
    });
    return { ...cierre.rows[0], conteos };
  });
}

/** Los turnos abiertos no incluyen el valor esperado: quien cierra cuenta el dinero sin conocerlo antes. */
export async function listarCajas(actor: Actor) {
  exigir(actor, "caja:operar");
  const { rows } = await conTenant(actor.tenantId, (tx) =>
    tx.query<{ id: string; nombre: string; serie: string; turno_id: string | null; abierto_en: Date | null; abierto_por: string | null }>(
      `select c.id, c.nombre, c.serie, t.id as turno_id, t.abierto_en, u.nombre as abierto_por
       from cajas c
       left join turnos_caja t on t.caja_id = c.id and t.cerrado_en is null
       left join usuarios u on u.id = t.abierto_por
       where c.activo order by c.creado_en`,
    ),
  );
  return rows;
}

/** Solo de un turno ya cerrado: antes de contar, el valor esperado no se muestra. */
export async function obtenerCierre(actor: Actor, turnoId: string) {
  exigir(actor, "caja:operar");
  if (!z.uuid().safeParse(turnoId).success) return null;
  return conTenant(actor.tenantId, async (tx) => {
    const { rows } = await tx.query<{ caja: string; esperado: string; contado: string; diferencia: string }>(
      `select c.nombre as caja, t.esperado, t.contado, t.diferencia
       from turnos_caja t join cajas c on c.id = t.caja_id
       where t.id = $1 and t.cerrado_en is not null`,
      [turnoId],
    );
    if (!rows[0]) return null;
    return { ...rows[0], conteos: await leerConteos(tx, turnoId) };
  });
}

/** Cada cierre con la diferencia de cada medio contado. Los anteriores a los conteos por medio solo traen efectivo. */
export async function listarTurnos(actor: Actor) {
  exigir(actor, "caja:ver_historial");
  const { rows } = await conTenant(actor.tenantId, (tx) =>
    tx.query<{
      id: string;
      caja: string;
      abierto_en: Date;
      cerrado_en: Date;
      cerrado_por: string;
      esperado: string;
      contado: string;
      diferencia: string;
      otras: { medio: MedioContado; diferencia: string }[];
    }>(
      `select t.id, c.nombre as caja, t.abierto_en, t.cerrado_en, u.nombre as cerrado_por, t.esperado, t.contado, t.diferencia,
              coalesce((select json_agg(json_build_object('medio', k.medio, 'diferencia', k.diferencia::text)
                                        order by array_position(array['tarjeta', 'transferencia', 'otro'], k.medio))
                        from conteos_cierre k where k.turno_id = t.id and k.medio <> 'efectivo'), '[]') as otras
       from turnos_caja t
       join cajas c on c.id = t.caja_id
       join usuarios u on u.id = t.cerrado_por
       where t.cerrado_en is not null
       order by t.cerrado_en desc limit 30`,
    ),
  );
  return rows;
}
