import { z } from "zod";
import { campoCantidad, campoDecimal } from "@/lib/decimal";
import { puede, type Permiso } from "@/lib/permisos";
import type { Actor } from "@/server/auth/sesiones";
import { registrarAuditoria } from "@/server/auditoria";
import { conTenant, type Tx } from "@/server/db/pool";
import { ErrorNegocio, ErrorPermiso } from "@/server/errores";

export const UNIDADES = ["unidad", "kg", "g", "litro", "ml", "metro", "caja", "paca"] as const;
export const POR_PAGINA = 50;

const MENSAJES_UNICOS: Record<string, string> = {
  categorias_nombre_unico: "Ya existe una categoría con ese nombre.",
  impuestos_nombre_unico: "Ya existe un impuesto con ese nombre.",
  productos_nombre_unico: "Ya existe un producto con ese nombre.",
  variantes_nombre_unico: "Este producto ya tiene una variante con ese nombre.",
  variantes_sku_unico: "Ya existe una variante con ese SKU.",
  variantes_codigo_unico: "Ya existe una variante con ese código de barras.",
};

export function exigir(actor: Actor, permiso: Permiso) {
  if (!puede(actor.usuario.rol, permiso)) throw new ErrorPermiso();
}

export function traducirError(error: unknown): never {
  const e = error as { code?: string; constraint?: string };
  if (e.code === "23505" && e.constraint && MENSAJES_UNICOS[e.constraint]) {
    throw new ErrorNegocio(MENSAJES_UNICOS[e.constraint]);
  }
  if (e.code === "23503") throw new ErrorNegocio("La categoría, el impuesto o la bodega elegida no existe.");
  throw error;
}

function validar<T>(schema: z.ZodType<T>, entrada: unknown) {
  const resultado = schema.safeParse(entrada);
  if (!resultado.success) throw new ErrorNegocio(resultado.error.issues[0].message);
  return resultado.data;
}

function validarId(id: string, mensaje: string) {
  if (!z.uuid().safeParse(id).success) throw new ErrorNegocio(mensaje);
}

/** Escribe en la transacción y convierte violaciones de la base en mensajes claros. */
async function escribir<T>(actor: Actor, fn: (tx: Tx) => Promise<T>) {
  try {
    return await conTenant(actor.tenantId, fn);
  } catch (error) {
    traducirError(error);
  }
}

const textoOpcional = z.string().trim().max(100).default("").transform((v) => v || null);

const nombreSchema = (etiqueta: string) => z.string(`Escribe ${etiqueta}`).trim().min(1, `Escribe ${etiqueta}`).max(160);

export const datosVarianteSchema = z.object({
  nombreVariante: z.string().trim().max(120).default("").transform((v) => v || "Única"),
  sku: textoOpcional,
  codigoBarras: textoOpcional,
  precio: campoDecimal(2, "el precio"),
  costo: z.string().trim().default("").transform((v) => v || null).pipe(campoDecimal(2, "el costo").nullable()),
  stockMinimo: z.string().trim().default("").transform((v) => v || "0").pipe(campoCantidad("el stock mínimo")),
});

const datosProductoSchema = z.object({
  nombre: nombreSchema("el nombre del producto"),
  categoriaId: z.string().default("").transform((v) => v || null).pipe(z.uuid("Elige una categoría válida").nullable()),
  impuestoId: z.uuid("Elige un impuesto"),
  unidad: z.enum(UNIDADES, "Elige una unidad"),
  controlaInventario: z.string().optional().transform((v) => v === "on"),
  precioLibre: z.string().optional().transform((v) => v === "on"),
});

export type DatosVariante = z.infer<typeof datosVarianteSchema>;

// Categorías e impuestos

export async function listarCategorias(actor: Actor) {
  exigir(actor, "catalogo:ver");
  return conTenant(actor.tenantId, async (tx) => {
    const { rows } = await tx.query<{ id: string; nombre: string; activo: boolean }>(
      "select id, nombre, activo from categorias order by activo desc, nombre",
    );
    return rows;
  });
}

export async function crearCategoria(actor: Actor, entrada: unknown) {
  exigir(actor, "catalogo:editar");
  const { nombre } = validar(z.object({ nombre: nombreSchema("el nombre de la categoría") }), entrada);
  return escribir(actor, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      "insert into categorias (tenant_id, nombre) values ($1, $2) returning id",
      [actor.tenantId, nombre],
    );
    return rows[0].id;
  });
}

export async function cambiarActivoCategoria(actor: Actor, id: string, activo: boolean) {
  exigir(actor, "catalogo:editar");
  validarId(id, "Categoría no encontrada.");
  await conTenant(actor.tenantId, (tx) => tx.query("update categorias set activo = $1 where id = $2", [activo, id]));
}

export async function listarImpuestos(actor: Actor) {
  exigir(actor, "catalogo:ver");
  return conTenant(actor.tenantId, async (tx) => {
    const { rows } = await tx.query<{ id: string; nombre: string; tasa: string; activo: boolean }>(
      "select id, nombre, tasa, activo from impuestos order by activo desc, tasa desc, nombre",
    );
    return rows;
  });
}

export async function crearImpuesto(actor: Actor, entrada: unknown) {
  exigir(actor, "catalogo:editar");
  const datos = validar(
    z.object({ nombre: nombreSchema("el nombre del impuesto"), tasa: campoDecimal(2, "la tasa") }),
    entrada,
  );
  if (!/^(\d{1,2}(\.\d+)?|100(\.0+)?)$/.test(datos.tasa)) throw new ErrorNegocio("La tasa no puede ser mayor a 100.");
  return escribir(actor, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      "insert into impuestos (tenant_id, nombre, tasa) values ($1, $2, $3) returning id",
      [actor.tenantId, datos.nombre, datos.tasa],
    );
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "impuesto.creado",
      entidad: "impuesto",
      entidadId: rows[0].id,
      detalle: { tasa: datos.tasa },
    });
    return rows[0].id;
  });
}

export async function cambiarActivoImpuesto(actor: Actor, id: string, activo: boolean) {
  exigir(actor, "catalogo:editar");
  validarId(id, "Impuesto no encontrado.");
  await conTenant(actor.tenantId, (tx) => tx.query("update impuestos set activo = $1 where id = $2", [activo, id]));
}

// Productos y variantes

export async function insertarVariante(tx: Tx, tenantId: string, productoId: string, datos: DatosVariante) {
  const { rows } = await tx.query<{ id: string }>(
    `insert into variantes (tenant_id, producto_id, nombre, sku, codigo_barras, precio, costo, stock_minimo)
     values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
    [tenantId, productoId, datos.nombreVariante, datos.sku, datos.codigoBarras, datos.precio, datos.costo, datos.stockMinimo],
  );
  return rows[0].id;
}

export async function crearProducto(actor: Actor, entrada: unknown) {
  exigir(actor, "catalogo:editar");
  const producto = validar(datosProductoSchema, entrada);
  const variante = validar(datosVarianteSchema, entrada);

  return escribir(actor, async (tx) => {
    const { rows } = await tx.query<{ id: string }>(
      `insert into productos (tenant_id, nombre, categoria_id, impuesto_id, unidad, controla_inventario, precio_libre)
       values ($1, $2, $3, $4, $5, $6, $7) returning id`,
      [actor.tenantId, producto.nombre, producto.categoriaId, producto.impuestoId, producto.unidad, producto.controlaInventario, producto.precioLibre],
    );
    const varianteId = await insertarVariante(tx, actor.tenantId, rows[0].id, variante);
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "producto.creado",
      entidad: "producto",
      entidadId: rows[0].id,
      detalle: { precio: variante.precio },
    });
    return { productoId: rows[0].id, varianteId };
  });
}

export async function actualizarProducto(actor: Actor, id: string, entrada: unknown) {
  exigir(actor, "catalogo:editar");
  validarId(id, "Producto no encontrado.");
  const datos = validar(datosProductoSchema, entrada);
  await escribir(actor, async (tx) => {
    const { rowCount } = await tx.query(
      "update productos set nombre = $1, categoria_id = $2, impuesto_id = $3, unidad = $4, controla_inventario = $5, precio_libre = $6 where id = $7",
      [datos.nombre, datos.categoriaId, datos.impuestoId, datos.unidad, datos.controlaInventario, datos.precioLibre, id],
    );
    if (!rowCount) throw new ErrorNegocio("Producto no encontrado.");
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "producto.actualizado",
      entidad: "producto",
      entidadId: id,
    });
  });
}

export async function cambiarActivoProducto(actor: Actor, id: string, activo: boolean) {
  exigir(actor, "catalogo:editar");
  validarId(id, "Producto no encontrado.");
  await conTenant(actor.tenantId, async (tx) => {
    const { rowCount } = await tx.query("update productos set activo = $1 where id = $2", [activo, id]);
    if (!rowCount) throw new ErrorNegocio("Producto no encontrado.");
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: activo ? "producto.activado" : "producto.desactivado",
      entidad: "producto",
      entidadId: id,
    });
  });
}

export async function crearVariante(actor: Actor, productoId: string, entrada: unknown) {
  exigir(actor, "catalogo:editar");
  validarId(productoId, "Producto no encontrado.");
  const datos = validar(datosVarianteSchema, entrada);
  return escribir(actor, async (tx) => {
    const id = await insertarVariante(tx, actor.tenantId, productoId, datos);
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "variante.creada",
      entidad: "variante",
      entidadId: id,
      detalle: { precio: datos.precio },
    });
    return id;
  });
}

export async function actualizarVariante(actor: Actor, id: string, entrada: unknown) {
  exigir(actor, "catalogo:editar");
  validarId(id, "Variante no encontrada.");
  const datos = validar(datosVarianteSchema, entrada);
  await escribir(actor, async (tx) => {
    const { rows } = await tx.query<{ precio: string; costo: string | null; cambio_precio: boolean; cambio_costo: boolean }>(
      `select precio, costo, precio <> $2::numeric as cambio_precio, costo is distinct from $3::numeric as cambio_costo
       from variantes where id = $1 for update`,
      [id, datos.precio, datos.costo],
    );
    const previa = rows[0];
    if (!previa) throw new ErrorNegocio("Variante no encontrada.");

    await tx.query(
      `update variantes set nombre = $1, sku = $2, codigo_barras = $3, precio = $4, costo = $5, stock_minimo = $6 where id = $7`,
      [datos.nombreVariante, datos.sku, datos.codigoBarras, datos.precio, datos.costo, datos.stockMinimo, id],
    );
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: previa.cambio_precio ? "precio.cambiado" : "variante.actualizada",
      entidad: "variante",
      entidadId: id,
      detalle: {
        ...(previa.cambio_precio && { precioAnterior: previa.precio, precioNuevo: datos.precio }),
        ...(previa.cambio_costo && { costoAnterior: previa.costo, costoNuevo: datos.costo }),
      },
    });
  });
}

export async function cambiarActivoVariante(actor: Actor, id: string, activo: boolean) {
  exigir(actor, "catalogo:editar");
  validarId(id, "Variante no encontrada.");
  await conTenant(actor.tenantId, async (tx) => {
    const { rows } = await tx.query<{ producto_id: string }>(
      "select producto_id from variantes where id = $1 for update",
      [id],
    );
    if (!rows[0]) throw new ErrorNegocio("Variante no encontrada.");
    // Bloquea el producto para que dos desactivaciones simultáneas no lo dejen sin variantes.
    await tx.query("select 1 from productos where id = $1 for update", [rows[0].producto_id]);
    if (!activo) {
      const otras = await tx.query("select 1 from variantes where producto_id = $1 and activo and id <> $2", [
        rows[0].producto_id,
        id,
      ]);
      if (!otras.rowCount) throw new ErrorNegocio("Es la única variante activa. Desactiva el producto completo.");
    }
    await tx.query("update variantes set activo = $1 where id = $2", [activo, id]);
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: activo ? "variante.activada" : "variante.desactivada",
      entidad: "variante",
      entidadId: id,
    });
  });
}

export type FilaCatalogo = {
  variante_id: string;
  producto_id: string;
  producto: string;
  variante: string;
  sku: string | null;
  codigo_barras: string | null;
  precio: string;
  costo: string | null;
  categoria: string | null;
  unidad: string;
  activo: boolean;
  controla_inventario: boolean;
  existencia: string;
  stock_minimo: string;
  bajo: boolean;
};

function comodin(texto: string) {
  return `%${texto.replace(/[\\%_]/g, "\\$&")}%`;
}

/** Busca por nombre, SKU o código de barras. Solo quien tiene permiso recibe el costo. */
export async function listarCatalogo(
  actor: Actor,
  opciones: { busqueda?: string; pagina?: number; soloBajos?: boolean; soloInventario?: boolean } = {},
) {
  exigir(actor, "catalogo:ver");
  const busqueda = (opciones.busqueda ?? "").trim();
  const pagina = Math.max(1, opciones.pagina ?? 1);
  const { rows } = await conTenant(actor.tenantId, (tx) =>
    tx.query<FilaCatalogo>(
      `select v.id as variante_id, p.id as producto_id, p.nombre as producto, v.nombre as variante, v.sku,
              v.codigo_barras, v.precio, v.costo, c.nombre as categoria, p.unidad,
              (p.activo and v.activo) as activo, p.controla_inventario, v.stock_minimo,
              coalesce((select sum(e.cantidad) from existencias e where e.variante_id = v.id), 0) as existencia,
              coalesce((select sum(e.cantidad) from existencias e where e.variante_id = v.id), 0) <= v.stock_minimo as bajo
       from variantes v
       join productos p on p.id = v.producto_id
       left join categorias c on c.id = p.categoria_id
       where ($1 = '' or p.nombre ilike $2 or v.nombre ilike $2 or v.sku = $1 or v.codigo_barras = $1)
         and (not $6 or (p.activo and v.activo and p.controla_inventario))
         and (not $5 or (p.activo and v.activo and p.controla_inventario and
              coalesce((select sum(e.cantidad) from existencias e where e.variante_id = v.id), 0) <= v.stock_minimo))
       order by (p.activo and v.activo) desc, p.nombre, v.nombre
       limit $3 offset $4`,
      [busqueda, comodin(busqueda), POR_PAGINA + 1, (pagina - 1) * POR_PAGINA, opciones.soloBajos ?? false, opciones.soloInventario ?? false],
    ),
  );
  const verCostos = puede(actor.usuario.rol, "costos:ver");
  return {
    filas: rows.slice(0, POR_PAGINA).map((f) => (verCostos ? f : { ...f, costo: null })),
    hayMas: rows.length > POR_PAGINA,
    pagina,
  };
}

/** Variante que se está ajustando en Inventario, aunque el filtro activo ya no la muestre en la lista. */
export async function obtenerVarianteInventario(actor: Actor, id: string) {
  exigir(actor, "inventario:ver");
  if (!z.uuid().safeParse(id).success) return null;
  const { rows } = await conTenant(actor.tenantId, (tx) =>
    tx.query<Pick<FilaCatalogo, "variante_id" | "producto" | "variante">>(
      `select v.id as variante_id, p.nombre as producto, v.nombre as variante
       from variantes v join productos p on p.id = v.producto_id
       where v.id = $1 and p.activo and v.activo and p.controla_inventario`,
      [id],
    ),
  );
  return rows[0] ?? null;
}

export async function obtenerProducto(actor: Actor, id: string) {
  exigir(actor, "catalogo:ver");
  if (!z.uuid().safeParse(id).success) return null;
  const verCostos = puede(actor.usuario.rol, "costos:ver");
  return conTenant(actor.tenantId, async (tx) => {
    const producto = await tx.query<{
      id: string;
      nombre: string;
      categoria_id: string | null;
      impuesto_id: string;
      unidad: string;
      controla_inventario: boolean;
      precio_libre: boolean;
      activo: boolean;
    }>("select id, nombre, categoria_id, impuesto_id, unidad, controla_inventario, precio_libre, activo from productos where id = $1", [id]);
    if (!producto.rows[0]) return null;
    const variantes = await tx.query<{
      id: string;
      nombre: string;
      sku: string | null;
      codigo_barras: string | null;
      precio: string;
      costo: string | null;
      stock_minimo: string;
      activo: boolean;
      existencia: string;
    }>(
      `select v.id, v.nombre, v.sku, v.codigo_barras, v.precio, v.costo, v.stock_minimo, v.activo,
              coalesce((select sum(e.cantidad) from existencias e where e.variante_id = v.id), 0) as existencia
       from variantes v where v.producto_id = $1 order by v.activo desc, v.nombre`,
      [id],
    );
    return {
      ...producto.rows[0],
      variantes: variantes.rows.map((v) => (verCostos ? v : { ...v, costo: null })),
    };
  });
}
