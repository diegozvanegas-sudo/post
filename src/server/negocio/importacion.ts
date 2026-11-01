import { z } from "zod";
import { leerCsv } from "@/lib/csv";
import { campoDecimal, esPositivo } from "@/lib/decimal";
import type { Actor } from "@/server/auth/sesiones";
import { registrarAuditoria } from "@/server/auditoria";
import { conTenant, type Tx } from "@/server/db/pool";
import { ErrorNegocio } from "@/server/errores";
import { datosVarianteSchema, exigir, insertarVariante, traducirError, UNIDADES, type DatosVariante } from "./catalogo";
import { insertarMovimiento } from "./inventario";

export const COLUMNAS = [
  "producto",
  "categoria",
  "impuesto",
  "unidad",
  "variante",
  "sku",
  "codigo_barras",
  "precio",
  "costo",
  "stock_minimo",
  "existencia_inicial",
] as const;
const OBLIGATORIAS = ["producto", "impuesto", "precio"] as const;
export const MAX_FILAS = 5000;

export type ErrorFila = { linea: number; mensaje: string };
export type ResultadoImportacion = {
  aplicado: boolean;
  errores: ErrorFila[];
  productos: number;
  variantes: number;
  conExistencia: number;
};

type Fila = {
  linea: number;
  producto: string;
  categoria: string;
  impuesto: string;
  unidad: (typeof UNIDADES)[number];
  variante: DatosVariante;
  existencia: string;
};

const cantidad = campoDecimal(3, "la existencia inicial");

function analizar(contenido: string): { filas: Fila[]; errores: ErrorFila[] } {
  const { registros, error } = leerCsv(contenido);
  if (error) return { filas: [], errores: [{ linea: 1, mensaje: error }] };
  if (registros.length < 2) return { filas: [], errores: [{ linea: 1, mensaje: "El archivo no tiene productos." }] };
  if (registros.length - 1 > MAX_FILAS) {
    return { filas: [], errores: [{ linea: 1, mensaje: `El archivo supera el máximo de ${MAX_FILAS} filas.` }] };
  }

  const encabezado = registros[0].campos.map((c) => c.trim().toLowerCase());
  const desconocida = encabezado.find((c) => !(COLUMNAS as readonly string[]).includes(c));
  if (desconocida !== undefined) return { filas: [], errores: [{ linea: 1, mensaje: `Columna desconocida: "${desconocida}".` }] };
  const faltante = OBLIGATORIAS.find((c) => !encabezado.includes(c));
  if (faltante) return { filas: [], errores: [{ linea: 1, mensaje: `Falta la columna "${faltante}".` }] };

  const filas: Fila[] = [];
  const errores: ErrorFila[] = [];
  for (const { linea, campos } of registros.slice(1)) {
    const celda = (columna: string) => (campos[encabezado.indexOf(columna)] ?? "").trim();
    const agregarError = (mensaje: string) => errores.push({ linea, mensaje });

    if (!celda("producto")) agregarError("Falta el nombre del producto.");
    if (!celda("impuesto")) agregarError("Falta el impuesto.");
    const unidad = z.enum(UNIDADES).safeParse(celda("unidad").toLowerCase() || "unidad");
    if (!unidad.success) agregarError(`Unidad desconocida: "${celda("unidad")}".`);

    const variante = datosVarianteSchema.safeParse({
      nombreVariante: celda("variante"),
      sku: celda("sku"),
      codigoBarras: celda("codigo_barras"),
      precio: celda("precio"),
      costo: celda("costo"),
      stockMinimo: celda("stock_minimo"),
    });
    if (!variante.success) variante.error.issues.forEach((i) => agregarError(i.message));

    const existencia = cantidad.safeParse(celda("existencia_inicial") || "0");
    if (!existencia.success) agregarError(existencia.error.issues[0].message);

    if (unidad.success && variante.success && existencia.success) {
      filas.push({
        linea,
        producto: celda("producto"),
        categoria: celda("categoria"),
        impuesto: celda("impuesto"),
        unidad: unidad.data,
        variante: variante.data,
        existencia: existencia.data,
      });
    }
  }

  // Duplicados y datos contradictorios dentro del mismo archivo.
  const vistos = new Map<string, number>();
  const productos = new Map<string, Fila>();
  for (const fila of filas) {
    const clave = fila.producto.toLowerCase();
    const primera = productos.get(clave);
    if (!primera) productos.set(clave, fila);
    else if (primera.categoria.toLowerCase() !== fila.categoria.toLowerCase() ||
      primera.impuesto.toLowerCase() !== fila.impuesto.toLowerCase() || primera.unidad !== fila.unidad) {
      errores.push({ linea: fila.linea, mensaje: `"${fila.producto}" tiene categoría, impuesto o unidad distintos a los de la línea ${primera.linea}.` });
    }
    const unicos = [
      [`variante:${clave}:${fila.variante.nombreVariante.toLowerCase()}`, `variante "${fila.variante.nombreVariante}" de "${fila.producto}"`],
      fila.variante.sku && [`sku:${fila.variante.sku}`, `SKU ${fila.variante.sku}`],
      fila.variante.codigoBarras && [`codigo:${fila.variante.codigoBarras}`, `código de barras ${fila.variante.codigoBarras}`],
    ].filter(Boolean) as [string, string][];
    for (const [llave, etiqueta] of unicos) {
      const previa = vistos.get(llave);
      if (previa) errores.push({ linea: fila.linea, mensaje: `La ${etiqueta} ya aparece en la línea ${previa}.` });
      else vistos.set(llave, fila.linea);
    }
  }
  return { filas, errores };
}

async function validarContraBase(tx: Tx, filas: Fila[]) {
  const errores: ErrorFila[] = [];
  const impuestos = await tx.query<{ id: string; nombre: string }>("select id, lower(nombre) as nombre from impuestos where activo");
  const idImpuesto = new Map(impuestos.rows.map((i) => [i.nombre, i.id]));
  const existentes = await tx.query<{ nombre: string }>("select lower(nombre) as nombre from productos");
  const productos = new Set(existentes.rows.map((p) => p.nombre));
  const variantes = await tx.query<{ sku: string | null; codigo_barras: string | null }>(
    "select sku, codigo_barras from variantes",
  );
  const skus = new Set(variantes.rows.map((v) => v.sku));
  const codigos = new Set(variantes.rows.map((v) => v.codigo_barras));

  for (const fila of filas) {
    if (!idImpuesto.has(fila.impuesto.toLowerCase())) {
      errores.push({ linea: fila.linea, mensaje: `No existe el impuesto "${fila.impuesto}".` });
    }
    if (productos.has(fila.producto.toLowerCase())) {
      errores.push({ linea: fila.linea, mensaje: `Ya existe el producto "${fila.producto}".` });
    }
    if (fila.variante.sku && skus.has(fila.variante.sku)) {
      errores.push({ linea: fila.linea, mensaje: `Ya existe el SKU ${fila.variante.sku}.` });
    }
    if (fila.variante.codigoBarras && codigos.has(fila.variante.codigoBarras)) {
      errores.push({ linea: fila.linea, mensaje: `Ya existe el código de barras ${fila.variante.codigoBarras}.` });
    }
  }
  return { errores, idImpuesto };
}

/**
 * Se aplica todo o nada: una sola fila con error impide importar el archivo.
 * Con simular = true solo informa qué pasaría, sin guardar.
 */
export async function importarCatalogo(actor: Actor, contenido: string, simular: boolean): Promise<ResultadoImportacion> {
  exigir(actor, "catalogo:editar");
  exigir(actor, "inventario:ajustar");
  const { filas, errores } = analizar(contenido);
  const resumen = {
    productos: new Set(filas.map((f) => f.producto.toLowerCase())).size,
    variantes: filas.length,
    conExistencia: filas.filter((f) => esPositivo(f.existencia)).length,
  };

  try {
    return await conTenant(actor.tenantId, async (tx) => {
      const base = await validarContraBase(tx, filas);
      const todos = [...errores, ...base.errores].sort((a, b) => a.linea - b.linea);
      if (todos.length || simular) return { aplicado: false, errores: todos, ...resumen };

      const bodega = await tx.query<{ id: string }>("select id from bodegas where activo order by creado_en limit 1");
      if (!bodega.rows[0]) throw new ErrorNegocio("El negocio no tiene una bodega activa.");

      const categorias = new Map<string, string>();
      const productos = new Map<string, string>();
      for (const fila of filas) {
        const claveProducto = fila.producto.toLowerCase();
        let productoId = productos.get(claveProducto);
        if (!productoId) {
          let categoriaId: string | null = null;
          if (fila.categoria) {
            const claveCategoria = fila.categoria.toLowerCase();
            categoriaId = categorias.get(claveCategoria) ?? null;
            if (!categoriaId) {
              const { rows } = await tx.query<{ id: string }>(
                `insert into categorias (tenant_id, nombre) values ($1, $2)
                 on conflict (tenant_id, lower(nombre)) do update set activo = categorias.activo
                 returning id`,
                [actor.tenantId, fila.categoria],
              );
              categoriaId = rows[0].id;
              categorias.set(claveCategoria, categoriaId);
            }
          }
          const { rows } = await tx.query<{ id: string }>(
            `insert into productos (tenant_id, nombre, categoria_id, impuesto_id, unidad)
             values ($1, $2, $3, $4, $5) returning id`,
            [actor.tenantId, fila.producto, categoriaId, base.idImpuesto.get(fila.impuesto.toLowerCase()), fila.unidad],
          );
          productoId = rows[0].id;
          productos.set(claveProducto, productoId);
        }
        const varianteId = await insertarVariante(tx, actor.tenantId, productoId, fila.variante);
        if (esPositivo(fila.existencia)) {
          await insertarMovimiento(tx, {
            tenantId: actor.tenantId,
            usuarioId: actor.usuario.id,
            bodegaId: bodega.rows[0].id,
            varianteId,
            tipo: "inicial",
            cantidad: fila.existencia,
            motivo: "Importación de catálogo",
          });
        }
      }
      await registrarAuditoria(tx, {
        tenantId: actor.tenantId,
        usuarioId: actor.usuario.id,
        accion: "catalogo.importado",
        entidad: "catalogo",
        detalle: resumen,
      });
      return { aplicado: true, errores: [], ...resumen };
    });
  } catch (error) {
    return traducirError(error);
  }
}
