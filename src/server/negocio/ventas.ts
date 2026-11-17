import { z } from "zod";
import {
  calcularDevolucionLinea,
  calcularVenta,
  cantidadMayor,
  MEDIOS_PAGO,
  mismoDinero,
  restarCantidades,
  sumarCantidades,
  sumarDinero,
} from "@/lib/calculo-venta";
import { campoCantidad, campoDecimal, esPositivo, formatearDinero } from "@/lib/decimal";
import { puede } from "@/lib/permisos";
import type { Actor } from "@/server/auth/sesiones";
import { registrarAuditoria } from "@/server/auditoria";
import { conTenant, type Tx } from "@/server/db/pool";
import { ErrorNegocio, ErrorPermiso } from "@/server/errores";
import { exigir, POR_PAGINA } from "./catalogo";
import { ZONA_HORARIA } from "./reportes";

function validar<T>(schema: z.ZodType<T>, entrada: unknown) {
  const resultado = schema.safeParse(entrada);
  if (!resultado.success) throw new ErrorNegocio(resultado.error.issues[0].message);
  return resultado.data;
}

const ventaSchema = z.object({
  id: z.uuid("Venta no válida."),
  dispositivoId: z.uuid("Dispositivo no válido."),
  cajaId: z.uuid("Caja no encontrada."),
  turnoId: z.uuid("Turno no encontrado."),
  numero: z.number().int().positive().nullable(),
  origen: z.enum(["en_linea", "sin_conexion"]),
  vendidaEn: z.iso.datetime({ offset: true, error: "Fecha de venta no válida." }),
  motivoDescuento: z.string().trim().max(300).default("").transform((v) => v || null),
  lineas: z
    .array(
      z.object({
        varianteId: z.uuid("Producto no encontrado."),
        // Ya viene normalizada por el dispositivo, con punto decimal: aquí "1.250" no es ambiguo.
        cantidad: z.string().regex(/^\d{1,11}(\.\d{1,3})?$/, "Revisa la cantidad de la venta."),
        precio: campoDecimal(2, "el precio"),
        descuento: campoDecimal(2, "el descuento"),
        tasa: campoDecimal(2, "el impuesto"),
        // Solo en productos con precio libre: qué se vendió.
        nota: z.string().trim().max(80, "La descripción de Varios es muy larga.").default(""),
      }),
    )
    .min(1, "La venta no tiene productos.")
    .max(500, "La venta tiene demasiadas líneas."),
  pagos: z
    .array(z.object({ medio: z.enum(MEDIOS_PAGO, "Medio de pago no válido."), valor: campoDecimal(2, "el valor del pago") }))
    .max(10, "La venta tiene demasiados pagos."),
});

function calcular(lineas: Parameters<typeof calcularVenta>[0], pagos: Parameters<typeof calcularVenta>[1]) {
  try {
    return calcularVenta(lineas, pagos);
  } catch (error) {
    if (error instanceof RangeError) throw new ErrorNegocio(error.message);
    throw error;
  }
}

async function siguienteNumero(tx: Tx, cajaId: string) {
  const { rows } = await tx.query<{ numero: string }>(
    "update cajas set siguiente_numero = siguiente_numero + 1 where id = $1 returning siguiente_numero - 1 as numero",
    [cajaId],
  );
  return rows[0].numero;
}

/**
 * Aplica una venta una sola vez, aunque llegue repetida.
 * En línea, lo que no cuadra se rechaza antes de cobrar. Sin conexión el dinero ya se recibió:
 * la venta se acepta tal como se hizo y queda marcada para revisión.
 */
export async function registrarVenta(actor: Actor, entrada: unknown) {
  exigir(actor, "ventas:registrar");
  const datos = validar(ventaSchema, entrada);
  const enLinea = datos.origen === "en_linea";
  if (datos.lineas.some((l) => !esPositivo(l.cantidad))) throw new ErrorNegocio("La cantidad debe ser mayor que cero.");
  if (datos.pagos.some((p) => !esPositivo(p.valor))) throw new ErrorNegocio("El valor del pago debe ser mayor que cero.");

  const calculo = calcular(datos.lineas, datos.pagos);
  if (esPositivo(calculo.faltante)) throw new ErrorNegocio("El pago no alcanza para cubrir el total.");
  if (!calculo.cambioValido) throw new ErrorNegocio("El cambio solo se puede dar en efectivo.");

  return conTenant(actor.tenantId, async (tx) => {
    const repetida = await tx.query<{ serie: string; numero: string }>("select serie, numero from ventas where id = $1", [datos.id]);
    if (repetida.rows[0]) return { estado: "repetida" as const, id: datos.id, ...repetida.rows[0], revision: [] as string[] };

    const revision: string[] = [];
    const observar = (mensaje: string) => {
      if (enLinea) throw new ErrorNegocio(mensaje);
      revision.push(mensaje);
    };

    const { rows: cajas } = await tx.query<{ serie: string; sucursal_id: string }>("select serie, sucursal_id from cajas where id = $1", [datos.cajaId]);
    if (!cajas[0]) throw new ErrorNegocio("Caja no encontrada.");

    // Espera a un cierre en curso, para que una venta no quede por fuera del arqueo sin que se sepa.
    const { rows: turnos } = await tx.query<{ caja_id: string; cerrado: boolean }>(
      "select caja_id, cerrado_en is not null as cerrado from turnos_caja where id = $1 for share",
      [datos.turnoId],
    );
    if (!turnos[0] || turnos[0].caja_id !== datos.cajaId) throw new ErrorNegocio("Turno no encontrado.");
    if (turnos[0].cerrado) observar("La caja ya estaba cerrada cuando llegó esta venta.");

    const { rows: bodegas } = await tx.query<{ id: string }>(
      "select id from bodegas where sucursal_id = $1 and activo order by creado_en limit 1",
      [cajas[0].sucursal_id],
    );
    if (!bodegas[0]) throw new ErrorNegocio("Esta sucursal no tiene una bodega activa.");
    const bodegaId = bodegas[0].id;

    if (esPositivo(calculo.descuento) && !puede(actor.usuario.rol, "ventas:descontar")) {
      if (enLinea) throw new ErrorPermiso();
      revision.push("Descuento aplicado por un usuario sin ese permiso.");
    }
    if (esPositivo(calculo.descuento) && !datos.motivoDescuento) {
      observar("Escribe el motivo del descuento.");
    }

    const ids = [...new Set(datos.lineas.map((l) => l.varianteId))];
    // Bloquea en orden fijo: dos ventas simultáneas se turnan y no se traban entre sí.
    const { rows: variantes } = await tx.query<{
      id: string;
      producto: string;
      variante: string;
      precio: string;
      costo: string | null;
      tasa: string;
      activo: boolean;
      controla_inventario: boolean;
      precio_libre: boolean;
    }>(
      `select v.id, p.nombre as producto, v.nombre as variante, v.precio, v.costo, i.tasa,
              (v.activo and p.activo) as activo, p.controla_inventario, p.precio_libre
       from variantes v
       join productos p on p.id = v.producto_id
       join impuestos i on i.id = p.impuesto_id
       where v.id = any($1::uuid[])
       order by v.id for update of v`,
      [ids],
    );
    const porId = new Map(variantes.map((v) => [v.id, v]));
    if (porId.size !== ids.length) throw new ErrorNegocio("Producto no encontrado.");
    const descripcion = (id: string) => {
      const v = porId.get(id)!;
      return v.variante === "Única" ? v.producto : `${v.producto} · ${v.variante}`;
    };
    const descripcionLinea = (linea: (typeof datos.lineas)[number]) =>
      porId.get(linea.varianteId)!.precio_libre && linea.nota ? `${descripcion(linea.varianteId)}: ${linea.nota}` : descripcion(linea.varianteId);

    const { rows: negocio } = await tx.query<{
      vender_sin_existencias: boolean;
      precio_libre_nota_obligatoria: boolean;
      precio_libre_tope: string | null;
    }>("select vender_sin_existencias, precio_libre_nota_obligatoria, precio_libre_tope from tenants where id = $1", [actor.tenantId]);
    const ajustes = negocio[0];

    for (const [i, linea] of datos.lineas.entries()) {
      const actual = porId.get(linea.varianteId)!;
      const nombre = descripcion(linea.varianteId);
      if (!actual.activo) observar(`${nombre} ya no está activo.`);
      if (actual.precio_libre) {
        if (!esPositivo(linea.precio)) observar(`Escribe el precio de ${nombre}.`);
        if (!linea.nota && ajustes.precio_libre_nota_obligatoria) observar(`Escribe qué se vendió en ${nombre}.`);
        // Superar el tope no detiene la venta: queda para que el dueño la revise.
        if (ajustes.precio_libre_tope && cantidadMayor(calculo.lineas[i].total, ajustes.precio_libre_tope)) {
          revision.push(`${nombre} se vendió por ${formatearDinero(calculo.lineas[i].total)}, más que el tope de ${formatearDinero(ajustes.precio_libre_tope)}.`);
        }
      } else if (!mismoDinero(actual.precio, linea.precio)) {
        observar(`El precio de ${nombre} cambió. Revisa la venta.`);
      }
      if (!mismoDinero(actual.tasa, linea.tasa)) observar(`El impuesto de ${nombre} cambió. Revisa la venta.`);
    }

    const { rows: existencias } = await tx.query<{ variante_id: string; cantidad: string }>(
      "select variante_id, sum(cantidad) as cantidad from movimientos_inventario where bodega_id = $1 and variante_id = any($2::uuid[]) group by variante_id",
      [bodegaId, ids],
    );
    for (const id of ids) {
      if (!porId.get(id)!.controla_inventario) continue;
      const pedida = sumarCantidades(datos.lineas.filter((l) => l.varianteId === id).map((l) => l.cantidad));
      const hay = existencias.find((e) => e.variante_id === id)?.cantidad ?? "0";
      if (hay.startsWith("-") || cantidadMayor(pedida, hay)) {
        const mensaje = `No había existencias suficientes de ${descripcion(id)}.`;
        if (enLinea && !ajustes.vender_sin_existencias) throw new ErrorNegocio(mensaje);
        revision.push(mensaje);
      }
    }

    let numero: string;
    if (datos.numero === null) {
      numero = await siguienteNumero(tx, datos.cajaId);
    } else {
      const { rows } = await tx.query<{ valido: boolean }>(
        `select exists (select 1 from rangos_consecutivos where caja_id = $1 and dispositivo_id = $2 and $3::bigint between desde and hasta)
            and not exists (select 1 from ventas where serie = $4 and numero = $3::bigint) as valido`,
        [datos.cajaId, datos.dispositivoId, datos.numero, cajas[0].serie],
      );
      if (rows[0].valido) {
        numero = String(datos.numero);
      } else {
        numero = await siguienteNumero(tx, datos.cajaId);
        revision.push(`El número ${datos.numero} no era válido para este dispositivo y se reemplazó.`);
      }
    }

    const insertada = await tx.query(
      `insert into ventas (id, tenant_id, caja_id, turno_id, bodega_id, usuario_id, serie, numero, origen,
                           base, impuesto, descuento, total, cambio, motivo_descuento, vendida_en)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
       on conflict (tenant_id, id) do nothing`,
      [
        datos.id, actor.tenantId, datos.cajaId, datos.turnoId, bodegaId, actor.usuario.id, cajas[0].serie, numero, datos.origen,
        calculo.base, calculo.impuesto, calculo.descuento, calculo.total, calculo.cambio, datos.motivoDescuento, datos.vendidaEn,
      ],
    );
    // Dos envíos simultáneos de la misma venta: el segundo esperó al primero y no aplica nada.
    if (!insertada.rowCount) {
      const { rows } = await tx.query<{ serie: string; numero: string }>("select serie, numero from ventas where id = $1", [datos.id]);
      return { estado: "repetida" as const, id: datos.id, ...rows[0], revision: [] as string[] };
    }

    for (const [i, linea] of datos.lineas.entries()) {
      const actual = porId.get(linea.varianteId)!;
      const c = calculo.lineas[i];
      const { rows } = await tx.query<{ id: string }>(
        `insert into venta_lineas (tenant_id, venta_id, variante_id, descripcion, controla_inventario, cantidad, precio, descuento, tasa, base, impuesto, total, costo, precio_libre)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) returning id`,
        [
          actor.tenantId, datos.id, linea.varianteId, descripcionLinea(linea), actual.controla_inventario,
          linea.cantidad, linea.precio, c.descuento, linea.tasa, c.base, c.impuesto, c.total, actual.costo, actual.precio_libre,
        ],
      );
      if (actual.controla_inventario) {
        await tx.query(
          `insert into movimientos_inventario (tenant_id, bodega_id, variante_id, tipo, cantidad, motivo, usuario_id, operacion_id)
           values ($1, $2, $3, 'venta', -$4::numeric, $5, $6, $7)`,
          [actor.tenantId, bodegaId, linea.varianteId, linea.cantidad, `Venta ${cajas[0].serie}-${numero}`, actor.usuario.id, rows[0].id],
        );
      }
    }
    for (const pago of datos.pagos) {
      await tx.query("insert into pagos_venta (tenant_id, venta_id, medio, valor) values ($1, $2, $3, $4)", [actor.tenantId, datos.id, pago.medio, pago.valor]);
    }
    for (const motivo of revision) {
      await tx.query("insert into revisiones_venta (tenant_id, venta_id, motivo) values ($1, $2, $3)", [actor.tenantId, datos.id, motivo]);
    }
    if (esPositivo(calculo.descuento)) {
      await registrarAuditoria(tx, {
        tenantId: actor.tenantId,
        usuarioId: actor.usuario.id,
        accion: "venta.descuento",
        entidad: "venta",
        entidadId: datos.id,
        detalle: { descuento: calculo.descuento, motivo: datos.motivoDescuento },
      });
    }
    return { estado: "aplicada" as const, id: datos.id, serie: cajas[0].serie, numero, revision };
  });
}

const devolucionBase = {
  operacionId: z.uuid("Vuelve a abrir el formulario e inténtalo de nuevo."),
  motivo: z.string("Escribe el motivo").trim().min(3, "Escribe el motivo").max(300),
  medio: z.enum(MEDIOS_PAGO, "Elige cómo se devuelve el dinero"),
};

type PedidoDevolucion = {
  tipo: "anulacion" | "devolucion";
  ventaId: string;
  operacionId: string;
  motivo: string;
  medio: (typeof MEDIOS_PAGO)[number];
  reingresa: boolean;
  /** Sin cantidades, se devuelve todo lo que aún no se ha devuelto. */
  cantidades: Map<string, string> | null;
  /** Hecha por alguien sin el permiso de devolver: aplica los límites que el negocio configuró para el cajero. */
  restringida: boolean;
};

type ReglasCajero = { plazo: number; tope: string | null; revisar: boolean };

const textoPlazo = (dias: number) => (dias === 0 ? "ventas de hoy" : dias === 1 ? "ventas de hoy o de ayer" : `ventas de los últimos ${dias} días`);

/** Lee los límites del cajero para esa venta. Falla si el negocio no le permite devolver o si la venta está fuera de plazo. */
async function reglasCajero(tx: Tx, tenantId: string, ventaId: string): Promise<ReglasCajero> {
  const { rows } = await tx.query<{ cajero_devuelve: boolean; plazo: number; tope: string | null; revisar: boolean; en_plazo: boolean }>(
    `select t.cajero_devuelve, t.plazo_devolucion_cajero_dias as plazo, t.tope_devolucion_cajero as tope,
            t.revisar_devoluciones_cajero as revisar,
            (v.vendida_en at time zone '${ZONA_HORARIA}')::date >= (now() at time zone '${ZONA_HORARIA}')::date - t.plazo_devolucion_cajero_dias as en_plazo
     from tenants t, ventas v where t.id = $1 and v.id = $2`,
    [tenantId, ventaId],
  );
  const r = rows[0];
  if (!r?.cajero_devuelve) throw new ErrorPermiso();
  if (!r.en_plazo) throw new ErrorNegocio(`Solo puedes devolver ${textoPlazo(r.plazo)}. Para esta venta, llama al dueño o al administrador.`);
  return r;
}

/** La venta original no cambia: se crea un documento nuevo, y el dinero sale del turno abierto de esa caja. */
async function aplicarDevolucion(actor: Actor, pedido: PedidoDevolucion) {
  return conTenant(actor.tenantId, async (tx) => {
    // Las ventas no admiten bloqueos de fila porque no se pueden editar. Se turnan las devoluciones de la misma venta.
    await tx.query("select pg_advisory_xact_lock(hashtextextended($1, 0))", [`${actor.tenantId}:${pedido.ventaId}`]);

    const repetida = await tx.query<{ id: string }>("select id from devoluciones where id = $1", [pedido.operacionId]);
    if (repetida.rowCount) return { estado: "repetida" as const, id: pedido.operacionId };

    const { rows: ventas } = await tx.query<{ caja_id: string; bodega_id: string; serie: string; numero: string; anulada: boolean }>(
      `select v.caja_id, v.bodega_id, v.serie, v.numero,
              exists (select 1 from devoluciones d where d.venta_id = v.id and d.tipo = 'anulacion') as anulada
       from ventas v where v.id = $1`,
      [pedido.ventaId],
    );
    const venta = ventas[0];
    if (!venta) throw new ErrorNegocio("Venta no encontrada.");
    if (venta.anulada) throw new ErrorNegocio("Esta venta ya está anulada.");
    const reglas = pedido.restringida ? await reglasCajero(tx, actor.tenantId, pedido.ventaId) : null;

    const { rows: turnos } = await tx.query<{ id: string }>(
      "select id from turnos_caja where caja_id = $1 and cerrado_en is null for share",
      [venta.caja_id],
    );
    if (!turnos[0]) throw new ErrorNegocio("Abre la caja de esta venta antes de devolver el dinero.");

    const { rows: lineas } = await tx.query<{
      id: string;
      variante_id: string;
      descripcion: string;
      controla_inventario: boolean;
      cantidad: string;
      total: string;
      impuesto: string;
      devuelta: string;
      devuelto_total: string;
      devuelto_impuesto: string;
    }>(
      `select l.id, l.variante_id, l.descripcion, l.controla_inventario, l.cantidad, l.total, l.impuesto,
              coalesce(sum(d.cantidad), 0) as devuelta,
              coalesce(sum(d.total), 0) as devuelto_total,
              coalesce(sum(d.impuesto), 0) as devuelto_impuesto
       from venta_lineas l left join devolucion_lineas d on d.venta_linea_id = l.id
       where l.venta_id = $1 group by l.id order by l.id`,
      [pedido.ventaId],
    );

    const partes: { linea: (typeof lineas)[number]; cantidad: string; total: string; impuesto: string; base: string }[] = [];
    if (pedido.cantidades) {
      for (const id of pedido.cantidades.keys()) {
        if (!lineas.some((l) => l.id === id)) throw new ErrorNegocio("Esa línea no pertenece a la venta.");
      }
    }
    for (const linea of lineas) {
      const ya = { cantidad: linea.devuelta, total: linea.devuelto_total, impuesto: linea.devuelto_impuesto };
      const pendiente = restarCantidades(linea.cantidad, linea.devuelta);
      const cantidad = pedido.cantidades ? pedido.cantidades.get(linea.id) : pendiente;
      if (!cantidad || !esPositivo(cantidad)) continue;
      if (cantidadMayor(cantidad, pendiente)) throw new ErrorNegocio(`De ${linea.descripcion} solo quedan ${pendiente} por devolver.`);
      partes.push({ linea, cantidad, ...calcularDevolucionLinea(linea, ya, cantidad) });
    }
    if (partes.length === 0) throw new ErrorNegocio("No hay nada por devolver en esta venta.");

    const total = sumarDinero(partes.map((p) => p.total));
    const impuesto = sumarDinero(partes.map((p) => p.impuesto));
    const base = sumarDinero(partes.map((p) => p.base));
    if (reglas?.tope && cantidadMayor(total, reglas.tope)) {
      throw new ErrorNegocio(`Solo puedes devolver hasta ${formatearDinero(reglas.tope)}. Para más, llama al dueño o al administrador.`);
    }
    // Mismo orden que una venta, primero productos y luego caja, para que no se traben entre sí.
    const variantesOrdenadas = [...new Set(partes.map((p) => p.linea.variante_id))].sort();
    await tx.query("select 1 from variantes where id = any($1::uuid[]) order by id for update", [variantesOrdenadas]);
    const { rows: numeros } = await tx.query<{ numero: string }>(
      "update cajas set siguiente_devolucion = siguiente_devolucion + 1 where id = $1 returning siguiente_devolucion - 1 as numero",
      [venta.caja_id],
    );
    await tx.query(
      `insert into devoluciones (id, tenant_id, tipo, venta_id, turno_id, usuario_id, serie, numero, motivo, medio_reembolso, reingresa_inventario, base, impuesto, total)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
      [
        pedido.operacionId, actor.tenantId, pedido.tipo, pedido.ventaId, turnos[0].id, actor.usuario.id, venta.serie, numeros[0].numero,
        pedido.motivo, pedido.medio, pedido.reingresa, base, impuesto, total,
      ],
    );

    const nombre = pedido.tipo === "anulacion" ? "Anulación" : "Devolución";
    for (const parte of partes) {
      const { rows } = await tx.query<{ id: string }>(
        `insert into devolucion_lineas (tenant_id, devolucion_id, venta_linea_id, cantidad, base, impuesto, total)
         values ($1, $2, $3, $4, $5, $6, $7) returning id`,
        [actor.tenantId, pedido.operacionId, parte.linea.id, parte.cantidad, parte.base, parte.impuesto, parte.total],
      );
      if (pedido.reingresa && parte.linea.controla_inventario) {
        await tx.query(
          `insert into movimientos_inventario (tenant_id, bodega_id, variante_id, tipo, cantidad, motivo, usuario_id, operacion_id)
           values ($1, $2, $3, 'devolucion', $4, $5, $6, $7)`,
          [actor.tenantId, venta.bodega_id, parte.linea.variante_id, parte.cantidad, `${nombre} de ${venta.serie}-${venta.numero}`, actor.usuario.id, rows[0].id],
        );
      }
    }
    if (reglas?.revisar) {
      const { rows: quien } = await tx.query<{ nombre: string }>("select nombre from usuarios where id = $1", [actor.usuario.id]);
      await tx.query("insert into revisiones_venta (tenant_id, venta_id, motivo) values ($1, $2, $3)", [
        actor.tenantId,
        pedido.ventaId,
        `Devolución D${venta.serie}-${numeros[0].numero} por ${formatearDinero(total)} hecha por ${quien[0]?.nombre ?? "un cajero"}: ${pedido.motivo}`,
      ]);
    }
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: pedido.tipo === "anulacion" ? "venta.anulada" : "venta.devuelta",
      entidad: "venta",
      entidadId: pedido.ventaId,
      detalle: { total, motivo: pedido.motivo, medio: pedido.medio },
    });
    return { estado: "aplicada" as const, id: pedido.operacionId, total };
  });
}

export async function anularVenta(actor: Actor, ventaId: string, entrada: unknown) {
  exigir(actor, "ventas:anular");
  if (!z.uuid().safeParse(ventaId).success) throw new ErrorNegocio("Venta no encontrada.");
  const datos = validar(z.object(devolucionBase), entrada);
  return aplicarDevolucion(actor, { tipo: "anulacion", ventaId, ...datos, reingresa: true, cantidades: null, restringida: false });
}

/** `cantidades` llega con una entrada `cantidad_<línea>` por cada línea del formulario. */
export async function devolverVenta(actor: Actor, ventaId: string, entrada: Record<string, unknown>) {
  // Sin el permiso, quien vende puede devolver si el negocio lo configuró, con sus límites.
  const restringida = !puede(actor.usuario.rol, "ventas:devolver");
  if (restringida) {
    exigir(actor, "ventas:registrar");
    // El permiso va antes que cualquier validación. Los demás límites se revisan con la venta bloqueada.
    const { rows } = await conTenant(actor.tenantId, (tx) =>
      tx.query<{ cajero_devuelve: boolean }>("select cajero_devuelve from tenants where id = $1", [actor.tenantId]),
    );
    if (!rows[0]?.cajero_devuelve) throw new ErrorPermiso();
  }
  if (!z.uuid().safeParse(ventaId).success) throw new ErrorNegocio("Venta no encontrada.");
  const datos = validar(z.object({ ...devolucionBase, reingresa: z.string().optional().transform((v) => v === "on") }), entrada);
  const cantidades = new Map<string, string>();
  for (const [campo, valor] of Object.entries(entrada)) {
    if (!campo.startsWith("cantidad_") || typeof valor !== "string" || !valor.trim()) continue;
    cantidades.set(campo.slice("cantidad_".length), validar(campoCantidad("la cantidad a devolver"), valor));
  }
  if (cantidades.size === 0) throw new ErrorNegocio("Escribe la cantidad a devolver.");
  return aplicarDevolucion(actor, { tipo: "devolucion", ventaId, ...datos, cantidades, restringida });
}

export async function marcarRevisada(actor: Actor, ventaId: string) {
  exigir(actor, "ventas:revisar");
  if (!z.uuid().safeParse(ventaId).success) throw new ErrorNegocio("Venta no encontrada.");
  await conTenant(actor.tenantId, async (tx) => {
    const { rowCount } = await tx.query(
      "update revisiones_venta set revisada_por = $1, revisada_en = now() where venta_id = $2 and revisada_en is null",
      [actor.usuario.id, ventaId],
    );
    if (rowCount) {
      await registrarAuditoria(tx, {
        tenantId: actor.tenantId,
        usuarioId: actor.usuario.id,
        accion: "venta.revisada",
        entidad: "venta",
        entidadId: ventaId,
      });
    }
  });
}

export async function listarVentas(actor: Actor, opciones: { numero?: string; pagina?: number; porRevisar?: boolean } = {}) {
  exigir(actor, "ventas:ver");
  const pagina = Math.max(1, opciones.pagina ?? 1);
  const numero = /^\d{1,15}$/.test((opciones.numero ?? "").trim()) ? opciones.numero!.trim() : null;
  const { rows } = await conTenant(actor.tenantId, (tx) =>
    tx.query<{
      id: string;
      serie: string;
      numero: string;
      vendida_en: Date;
      total: string;
      usuario: string;
      origen: string;
      anulada: boolean;
      devuelto: string;
      por_revisar: boolean;
    }>(
      `select v.id, v.serie, v.numero, v.vendida_en, v.total, u.nombre as usuario, v.origen,
              exists (select 1 from devoluciones d where d.venta_id = v.id and d.tipo = 'anulacion') as anulada,
              (select coalesce(sum(d.total), 0) from devoluciones d where d.venta_id = v.id) as devuelto,
              exists (select 1 from revisiones_venta r where r.venta_id = v.id and r.revisada_en is null) as por_revisar
       from ventas v join usuarios u on u.id = v.usuario_id
       where ($1::bigint is null or v.numero = $1)
         and (not $2 or exists (select 1 from revisiones_venta r where r.venta_id = v.id and r.revisada_en is null))
       order by v.vendida_en desc, v.id limit $3 offset $4`,
      [numero, opciones.porRevisar ?? false, POR_PAGINA + 1, (pagina - 1) * POR_PAGINA],
    ),
  );
  return { filas: rows.slice(0, POR_PAGINA), hayMas: rows.length > POR_PAGINA, pagina };
}

/** Nunca devuelve costos: el detalle de una venta también lo ve el cajero. */
export async function obtenerVenta(actor: Actor, id: string) {
  exigir(actor, "ventas:ver");
  if (!z.uuid().safeParse(id).success) return null;
  return conTenant(actor.tenantId, async (tx) => {
    const { rows } = await tx.query<{
      id: string;
      serie: string;
      numero: string;
      origen: string;
      base: string;
      impuesto: string;
      descuento: string;
      total: string;
      cambio: string;
      motivo_descuento: string | null;
      vendida_en: Date;
      usuario: string;
      caja: string;
    }>(
      `select v.id, v.serie, v.numero, v.origen, v.base, v.impuesto, v.descuento, v.total, v.cambio, v.motivo_descuento,
              v.vendida_en, u.nombre as usuario, c.nombre as caja
       from ventas v join usuarios u on u.id = v.usuario_id join cajas c on c.id = v.caja_id
       where v.id = $1`,
      [id],
    );
    if (!rows[0]) return null;
    const lineas = await tx.query<{
      id: string;
      descripcion: string;
      cantidad: string;
      precio: string;
      descuento: string;
      tasa: string;
      total: string;
      devuelta: string;
    }>(
      `select l.id, l.descripcion, l.cantidad, l.precio, l.descuento, l.tasa, l.total, coalesce(sum(d.cantidad), 0) as devuelta
       from venta_lineas l left join devolucion_lineas d on d.venta_linea_id = l.id
       where l.venta_id = $1 group by l.id order by l.descripcion, l.id`,
      [id],
    );
    const pagos = await tx.query<{ medio: (typeof MEDIOS_PAGO)[number]; valor: string }>(
      "select medio, valor from pagos_venta where venta_id = $1 order by id",
      [id],
    );
    const devoluciones = await tx.query<{
      id: string;
      tipo: string;
      serie: string;
      numero: string;
      total: string;
      motivo: string;
      medio_reembolso: (typeof MEDIOS_PAGO)[number];
      creado_en: Date;
      usuario: string;
    }>(
      `select d.id, d.tipo, d.serie, d.numero, d.total, d.motivo, d.medio_reembolso, d.creado_en, u.nombre as usuario
       from devoluciones d join usuarios u on u.id = d.usuario_id
       where d.venta_id = $1 order by d.creado_en`,
      [id],
    );
    const revisiones = await tx.query<{ id: string; motivo: string; revisada_en: Date | null }>(
      "select id, motivo, revisada_en from revisiones_venta where venta_id = $1 order by creado_en",
      [id],
    );
    return { ...rows[0], lineas: lineas.rows, pagos: pagos.rows, devoluciones: devoluciones.rows, revisiones: revisiones.rows };
  });
}

/** Lo que la pantalla de una venta necesita para saber si quien la ve puede devolver. */
export async function reglasDevolucion(actor: Actor, ventaId: string) {
  exigir(actor, "ventas:ver");
  if (puede(actor.usuario.rol, "ventas:devolver")) return { puede: true, limites: null };
  if (!puede(actor.usuario.rol, "ventas:registrar") || !z.uuid().safeParse(ventaId).success) return { puede: false, limites: null };
  return conTenant(actor.tenantId, async (tx) => {
    try {
      const r = await reglasCajero(tx, actor.tenantId, ventaId);
      return { puede: true, limites: { plazo: textoPlazo(r.plazo), tope: r.tope } };
    } catch (error) {
      if (error instanceof ErrorNegocio) return { puede: false, limites: null, motivo: error instanceof ErrorPermiso ? null : error.message };
      throw error;
    }
  });
}

export type ConfiguracionVentas = {
  vender_sin_existencias: boolean;
  precio_libre_nota_obligatoria: boolean;
  precio_libre_tope: string | null;
  cajero_devuelve: boolean;
  plazo_devolucion_cajero_dias: number;
  tope_devolucion_cajero: string | null;
  revisar_devoluciones_cajero: boolean;
};

const COLUMNAS_CONFIGURACION = `vender_sin_existencias, precio_libre_nota_obligatoria, precio_libre_tope,
  cajero_devuelve, plazo_devolucion_cajero_dias, tope_devolucion_cajero, revisar_devoluciones_cajero`;

const dineroOpcional = (nombre: string) =>
  z.string().trim().transform((v) => v || null).pipe(campoDecimal(2, nombre).nullable()).optional();

export async function obtenerConfiguracionVentas(actor: Actor) {
  exigir(actor, "ventas:configurar");
  const { rows } = await conTenant(actor.tenantId, (tx) =>
    tx.query<ConfiguracionVentas>(`select ${COLUMNAS_CONFIGURACION} from tenants where id = $1`, [actor.tenantId]),
  );
  return rows[0];
}

const configuracionSchema = z.object({
  venderSinExistencias: z.boolean().optional(),
  notaPrecioLibreObligatoria: z.boolean().optional(),
  // Un tope vacío quita el límite.
  topePrecioLibre: dineroOpcional("el tope de precio libre"),
  cajeroDevuelve: z.boolean().optional(),
  plazoDevolucionCajeroDias: z
    .string()
    .trim()
    .regex(/^\d{1,4}$/, "Escribe el plazo en días, de 0 a 3650.")
    .transform(Number)
    .refine((n) => n <= 3650, "Escribe el plazo en días, de 0 a 3650.")
    .optional(),
  topeDevolucionCajero: dineroOpcional("el tope de devolución"),
  revisarDevolucionesCajero: z.boolean().optional(),
});

/** Solo cambia lo que llega. */
export async function guardarConfiguracionVentas(actor: Actor, entrada: unknown) {
  exigir(actor, "ventas:configurar");
  const datos = validar(configuracionSchema, entrada);
  for (const tope of [datos.topePrecioLibre, datos.topeDevolucionCajero]) {
    if (tope && !esPositivo(tope)) throw new ErrorNegocio("El tope debe ser mayor que cero, o déjalo vacío.");
  }
  await conTenant(actor.tenantId, async (tx) => {
    const { rows } = await tx.query<ConfiguracionVentas>(
      `update tenants set
         vender_sin_existencias = coalesce($2, vender_sin_existencias),
         precio_libre_nota_obligatoria = coalesce($3, precio_libre_nota_obligatoria),
         precio_libre_tope = case when $4 then $5::numeric else precio_libre_tope end,
         cajero_devuelve = coalesce($6, cajero_devuelve),
         plazo_devolucion_cajero_dias = coalesce($7, plazo_devolucion_cajero_dias),
         tope_devolucion_cajero = case when $8 then $9::numeric else tope_devolucion_cajero end,
         revisar_devoluciones_cajero = coalesce($10, revisar_devoluciones_cajero)
       where id = $1 returning ${COLUMNAS_CONFIGURACION}`,
      [
        actor.tenantId,
        datos.venderSinExistencias ?? null,
        datos.notaPrecioLibreObligatoria ?? null,
        datos.topePrecioLibre !== undefined,
        datos.topePrecioLibre ?? null,
        datos.cajeroDevuelve ?? null,
        datos.plazoDevolucionCajeroDias ?? null,
        datos.topeDevolucionCajero !== undefined,
        datos.topeDevolucionCajero ?? null,
        datos.revisarDevolucionesCajero ?? null,
      ],
    );
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "ventas.configuradas",
      entidad: "tenant",
      entidadId: actor.tenantId,
      detalle: rows[0],
    });
  });
}
