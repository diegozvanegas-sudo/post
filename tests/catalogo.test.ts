import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { decodificarTexto, leerCsv } from "@/lib/csv";
import { dineroDeTexto, formatearCantidad, formatearDinero, formatearEntradaDinero, normalizarDecimal, textoDeDinero, valorEditable } from "@/lib/decimal";
import { conAdmin, cerrarPool, conTenant, obtenerPool } from "@/server/db/pool";
import {
  actualizarVariante,
  cambiarActivoVariante,
  crearCategoria,
  crearImpuesto,
  crearProducto,
  crearVariante,
  listarCatalogo,
  obtenerVarianteInventario,
  listarImpuestos,
  obtenerProducto,
} from "@/server/negocio/catalogo";
import { obtenerEstructura } from "@/server/negocio/estructura";
import { importarCatalogo } from "@/server/negocio/importacion";
import { listarMovimientos, registrarAjuste } from "@/server/negocio/inventario";
import { actorDe, negocioDePrueba } from "./ayudas";

afterAll(cerrarPool);

async function escenario() {
  const n = await negocioDePrueba();
  const dueno = actorDe(n.tenantId, n.duenoId, "dueno");
  const impuestos = await listarImpuestos(dueno);
  const { bodegas } = await obtenerEstructura({ tenantId: n.tenantId });
  return { ...n, dueno, impuestoId: impuestos[0].id, bodegaId: bodegas[0].id };
}
type Escenario = Awaited<ReturnType<typeof escenario>>;

const producto = (e: Escenario, cambios: Record<string, string> = {}) => ({
  nombre: `Producto ${randomUUID().slice(0, 8)}`,
  categoriaId: "",
  impuestoId: e.impuestoId,
  unidad: "unidad",
  controlaInventario: "on",
  nombreVariante: "",
  sku: "",
  codigoBarras: "",
  precio: "1500",
  costo: "",
  stockMinimo: "",
  ...cambios,
});

const ajuste = (e: Escenario, varianteId: string, direccion: string, cantidad: string, operacionId = randomUUID()) => ({
  operacionId,
  bodegaId: e.bodegaId,
  varianteId,
  direccion,
  cantidad,
  motivo: "Prueba",
});

const existencia = async (e: Escenario, varianteId: string) => {
  const { filas } = await listarCatalogo(e.dueno, { busqueda: "" });
  return filas.find((f) => f.variante_id === varianteId)?.existencia;
};

describe("campos de pesos", () => {
  it("agrega puntos de miles mientras se escribe", () => {
    expect(formatearEntradaDinero("500000")).toBe("500.000");
    expect(formatearEntradaDinero("1000000")).toBe("1.000.000");
    expect(formatearEntradaDinero("999")).toBe("999");
    expect(formatearEntradaDinero("")).toBe("");
    expect(formatearEntradaDinero("1500,5")).toBe("1.500,5");
    expect(formatearEntradaDinero("1500,567")).toBe("1.500,56");
    expect(formatearEntradaDinero("$ 007abc")).toBe("7");
  });

  it("sigue bien al escribir y borrar sobre lo ya formateado", () => {
    expect(formatearEntradaDinero("1.5006", "1.500")).toBe("15.006");
    expect(formatearEntradaDinero("1.50", "1.500")).toBe("150");
    expect(formatearEntradaDinero("1.5", "1.500")).toBe("15");
    expect(formatearEntradaDinero("1.00", "1.500")).toBe("100");
  });

  it("un punto escrito como decimal no multiplica el valor", () => {
    expect(formatearEntradaDinero("1500.50")).toBe("1.500,50");
    expect(formatearEntradaDinero("1.500.", "1.500")).toBe("1.500,");
    expect(formatearEntradaDinero("1.500")).toBe("1.500");
  });

  it("al servidor siempre viaja el valor exacto", () => {
    expect(dineroDeTexto("500.000")).toBe("500000");
    expect(dineroDeTexto("1.500,50")).toBe("1500.50");
    expect(dineroDeTexto("12,")).toBe("12");
    expect(dineroDeTexto("")).toBe("");
    expect(textoDeDinero("1500.50")).toBe("1.500,50");
    expect(normalizarDecimal(dineroDeTexto("1.000.000,25"), 2)).toBe("1000000.25");
  });
});

describe("decimales exactos", () => {
  it("normaliza valores válidos sin pasar por punto flotante", () => {
    expect(normalizarDecimal("1500", 2)).toBe("1500");
    expect(normalizarDecimal("1500,50", 2)).toBe("1500.50");
    expect(normalizarDecimal(" 0.1 ", 2)).toBe("0.1");
    expect(normalizarDecimal("0,250", 3)).toBe("0.250");
    expect(normalizarDecimal("007", 2)).toBe("7");
  });

  it("rechaza valores inválidos o ambiguos", () => {
    for (const valor of ["", "abc", "-5", "1.500", "1,500", "1.500,50", "$1500", "1e5", "1.234", "123456789012"]) {
      expect(normalizarDecimal(valor, 3)).toBeNull();
    }
    expect(normalizarDecimal("1.505", 2)).toBeNull();
  });

  it("muestra los valores con formato colombiano", () => {
    expect(formatearDinero("1500000.00")).toBe("$ 1.500.000");
    expect(formatearDinero("1500.50")).toBe("$ 1.500,50");
    expect(formatearDinero("6293.7")).toBe("$ 6.293,70");
    expect(formatearDinero("-0.30")).toBe("$ -0,30");
    expect(formatearDinero("1500.05")).toBe("$ 1.500,05");
    expect(formatearCantidad("-12.500")).toBe("-12,5");
    expect(valorEditable("1500.00")).toBe("1500");
    expect(valorEditable("100")).toBe("100");
    expect(valorEditable(null)).toBe("");
  });
});

describe("lectura de CSV", () => {
  it("detecta el separador y respeta comillas", () => {
    const { registros } = leerCsv('﻿a;b\n"x;y";"di ""hola"""\n\n1;2');
    expect(registros.map((r) => r.campos)).toEqual([["a", "b"], ["x;y", 'di "hola"'], ["1", "2"]]);
    expect(registros[2].linea).toBe(4);
    expect(leerCsv("a,b\n1,2").registros[1].campos).toEqual(["1", "2"]);
  });

  it("informa comillas sin cerrar y lee archivos de Excel en Windows-1252", () => {
    expect(leerCsv('a\n"sin cerrar').error).toMatch(/comillas/);
    expect(decodificarTexto(new Uint8Array([0x61, 0xf1, 0x6f]))).toBe("año");
  });
});

describe("catálogo", () => {
  it("cada negocio nuevo trae los impuestos base", async () => {
    const e = await escenario();
    const impuestos = await listarImpuestos(e.dueno);
    expect(impuestos.map((i) => i.tasa).sort()).toEqual(["0.00", "19.00", "5.00"]);
  });

  it("crea un producto con su variante y conserva el precio exacto", async () => {
    const e = await escenario();
    const creado = await crearProducto(e.dueno, producto(e, { precio: "1234567,89", costo: "0,1" }));
    const leido = await obtenerProducto(e.dueno, creado!.productoId);
    expect(leido?.variantes[0]).toMatchObject({ nombre: "Única", precio: "1234567.89", costo: "0.10", existencia: "0" });
  });

  it("crea un producto enviando solo los campos que trae el formulario de producto nuevo", async () => {
    const e = await escenario();
    const creado = await crearProducto(e.dueno, {
      nombre: "Solo formulario",
      categoriaId: "",
      impuestoId: e.impuestoId,
      unidad: "unidad",
      controlaInventario: "on",
      precio: "1500",
      costo: "",
      codigoBarras: "",
      sku: "",
      stockMinimo: "",
    });
    expect((await obtenerProducto(e.dueno, creado!.productoId))?.variantes[0].nombre).toBe("Única");
  });

  it("los campos ausentes dan un mensaje en español", async () => {
    const e = await escenario();
    await expect(crearProducto(e.dueno, { impuestoId: e.impuestoId, unidad: "unidad", precio: "1" })).rejects.toThrow(/Escribe el nombre/);
    await expect(crearProducto(e.dueno, { nombre: "X", impuestoId: e.impuestoId, unidad: "unidad" })).rejects.toThrow(/Escribe el precio/);
  });

  it("valida los datos del producto", async () => {
    const e = await escenario();
    await expect(crearProducto(e.dueno, producto(e, { nombre: " " }))).rejects.toThrow(/nombre/);
    await expect(crearProducto(e.dueno, producto(e, { precio: "1.500" }))).rejects.toThrow(/precio/);
    await expect(crearProducto(e.dueno, producto(e, { precio: "-1" }))).rejects.toThrow(/precio/);
    await expect(crearProducto(e.dueno, producto(e, { unidad: "x" }))).rejects.toThrow(/unidad/);
    await expect(crearImpuesto(e.dueno, { nombre: "Raro", tasa: "150" })).rejects.toThrow(/100/);
    await expect(crearImpuesto(e.dueno, { nombre: "Raro", tasa: "100,01" })).rejects.toThrow(/100/);
    await expect(crearImpuesto(e.dueno, { nombre: "Tope", tasa: "100" })).resolves.toBeTruthy();
  });

  it("rechaza nombres, SKU y códigos de barras repetidos, y permite repetirlos en otro negocio", async () => {
    const a = await escenario();
    const b = await escenario();
    const repetido = { nombre: "Gaseosa", sku: "S1", codigoBarras: "770" };
    await crearProducto(a.dueno, producto(a, repetido));
    await expect(crearProducto(a.dueno, producto(a, { ...repetido, nombre: "GASEOSA", sku: "", codigoBarras: "" }))).rejects.toThrow(/producto con ese nombre/);
    await expect(crearProducto(a.dueno, producto(a, { sku: "S1" }))).rejects.toThrow(/SKU/);
    await expect(crearProducto(a.dueno, producto(a, { codigoBarras: "770" }))).rejects.toThrow(/barras/);
    await expect(crearProducto(b.dueno, producto(b, repetido))).resolves.toBeTruthy();
  });

  it("no acepta impuestos ni categorías de otro negocio, ni modifica sus productos", async () => {
    const a = await escenario();
    const b = await escenario();
    const categoriaB = await crearCategoria(b.dueno, { nombre: "De B" });
    await expect(crearProducto(a.dueno, producto(a, { impuestoId: b.impuestoId }))).rejects.toThrow(/no existe/);
    await expect(crearProducto(a.dueno, producto(a, { categoriaId: categoriaB! }))).rejects.toThrow(/no existe/);
    const deB = await crearProducto(b.dueno, producto(b));
    expect(await obtenerProducto(a.dueno, deB!.productoId)).toBeNull();
    await expect(actualizarVariante(a.dueno, deB!.varianteId, { nombreVariante: "X", sku: "", codigoBarras: "", precio: "1", costo: "", stockMinimo: "" })).rejects.toThrow(/no encontrada/);
    await expect(crearVariante(a.dueno, deB!.productoId, { nombreVariante: "X", sku: "", codigoBarras: "", precio: "1", costo: "", stockMinimo: "" })).rejects.toThrow(/no existe/);
  });

  it("los cambios de precio quedan en la auditoría con el valor anterior y el nuevo", async () => {
    const e = await escenario();
    const creado = await crearProducto(e.dueno, producto(e, { precio: "1000" }));
    await actualizarVariante(e.dueno, creado!.varianteId, { nombreVariante: "Única", sku: "", codigoBarras: "", precio: "1200", costo: "", stockMinimo: "" });
    const { rows } = await conTenant(e.tenantId, (tx) => tx.query("select detalle, usuario_id from auditoria where accion = 'precio.cambiado'"));
    expect(rows).toEqual([{ detalle: { precioAnterior: "1000.00", precioNuevo: "1200" }, usuario_id: e.duenoId }]);
  });

  it("no deja un producto sin variantes activas", async () => {
    const e = await escenario();
    const creado = await crearProducto(e.dueno, producto(e));
    await expect(cambiarActivoVariante(e.dueno, creado!.varianteId, false)).rejects.toThrow(/única variante/);
  });

  it("busca por nombre, SKU y código, tratando % y _ como texto", async () => {
    const e = await escenario();
    await crearProducto(e.dueno, producto(e, { nombre: "Café 100%", sku: "CAF1", codigoBarras: "999" }));
    await crearProducto(e.dueno, producto(e, { nombre: "Té" }));
    const buscar = async (busqueda: string) => (await listarCatalogo(e.dueno, { busqueda })).filas.map((f) => f.producto);
    expect(await buscar("café")).toEqual(["Café 100%"]);
    expect(await buscar("CAF1")).toEqual(["Café 100%"]);
    expect(await buscar("999")).toEqual(["Café 100%"]);
    expect(await buscar("%")).toEqual(["Café 100%"]);
    expect(await buscar("_")).toEqual([]);
  });

  it("solo quien tiene permiso ve costos y edita el catálogo", async () => {
    const e = await escenario();
    const creado = await crearProducto(e.dueno, producto(e, { costo: "800" }));
    const cajero = actorDe(e.tenantId, e.duenoId, "cajero");
    expect((await listarCatalogo(e.dueno)).filas[0].costo).toBe("800.00");
    expect((await listarCatalogo(cajero)).filas[0].costo).toBeNull();
    expect((await obtenerProducto(cajero, creado!.productoId))?.variantes[0].costo).toBeNull();
    await expect(crearProducto(cajero, producto(e))).rejects.toThrow(/permiso/);
    await expect(importarCatalogo(cajero, "x", true)).rejects.toThrow(/permiso/);
    await expect(importarCatalogo(actorDe(e.tenantId, e.duenoId, "bodeguero"), "x", true)).rejects.toThrow(/permiso/);
  });
});

describe("pesos con coma en inventario e importación", () => {
  it("un ajuste acepta 1,250 kg y sigue rechazando el punto ambiguo", async () => {
    const e = await escenario();
    const { varianteId } = (await crearProducto(e.dueno, producto(e, { unidad: "kg", stockMinimo: "0,500" })))!;
    await registrarAjuste(e.dueno, ajuste(e, varianteId, "entrada", "1,250"));
    expect(await existencia(e, varianteId)).toBe("1.250");
    await expect(registrarAjuste(e.dueno, ajuste(e, varianteId, "entrada", "1.250"))).rejects.toThrow(/cantidad/);
    const fila = (await listarCatalogo(e.dueno, { busqueda: "" })).filas.find((f) => f.variante_id === varianteId);
    expect(fila?.stock_minimo).toBe("0.500");
  });

  it("la importación acepta existencias como 1,250", async () => {
    const e = await escenario();
    const archivo = [
      "producto;categoria;impuesto;unidad;variante;sku;codigo_barras;precio;costo;stock_minimo;existencia_inicial",
      "Queso;;Sin IVA;kg;;Q1;;18000;;0,500;1,250",
    ].join("\n");
    expect(await importarCatalogo(e.dueno, archivo, false)).toMatchObject({ aplicado: true, errores: [] });
    const queso = (await listarCatalogo(e.dueno, { busqueda: "Queso" })).filas[0];
    expect(queso).toMatchObject({ existencia: "1.250", stock_minimo: "0.500" });
  });
});

describe("inventario", () => {
  it("la existencia es la suma exacta de los movimientos", async () => {
    const e = await escenario();
    const { varianteId } = (await crearProducto(e.dueno, producto(e)))!;
    await registrarAjuste(e.dueno, ajuste(e, varianteId, "entrada", "0,1"));
    await registrarAjuste(e.dueno, ajuste(e, varianteId, "entrada", "0,2"));
    await registrarAjuste(e.dueno, ajuste(e, varianteId, "salida", "0,3"));
    expect(await existencia(e, varianteId)).toBe("0.000");
    const { filas } = await listarMovimientos(e.dueno);
    expect(filas.map((m) => m.cantidad)).toEqual(["-0.300", "0.200", "0.100"]);
    expect(filas[0].usuario).toBe("Dueño");
  });

  it("no permite salidas mayores que la existencia, ni cantidades en cero", async () => {
    const e = await escenario();
    const { varianteId } = (await crearProducto(e.dueno, producto(e)))!;
    await registrarAjuste(e.dueno, ajuste(e, varianteId, "entrada", "2"));
    await expect(registrarAjuste(e.dueno, ajuste(e, varianteId, "salida", "3"))).rejects.toThrow(/suficientes/);
    await expect(registrarAjuste(e.dueno, ajuste(e, varianteId, "entrada", "0"))).rejects.toThrow(/mayor que cero/);
    expect(await existencia(e, varianteId)).toBe("2.000");
  });

  it("dos salidas simultáneas del último producto no dejan existencias negativas", async () => {
    const e = await escenario();
    const { varianteId } = (await crearProducto(e.dueno, producto(e)))!;
    await registrarAjuste(e.dueno, ajuste(e, varianteId, "entrada", "1"));
    const resultados = await Promise.allSettled(
      Array.from({ length: 8 }, () => registrarAjuste(e.dueno, ajuste(e, varianteId, "salida", "1"))),
    );
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(await existencia(e, varianteId)).toBe("0.000");
  });

  it("repetir la misma operación no la aplica dos veces, ni siquiera a la vez", async () => {
    const e = await escenario();
    const { varianteId } = (await crearProducto(e.dueno, producto(e)))!;
    const operacion = randomUUID();
    const resultados = await Promise.all(
      Array.from({ length: 5 }, () => registrarAjuste(e.dueno, ajuste(e, varianteId, "entrada", "3", operacion))),
    );
    expect(resultados.filter(Boolean)).toHaveLength(1);
    expect(await existencia(e, varianteId)).toBe("3.000");
  });

  it("los movimientos no se pueden editar ni borrar", async () => {
    const e = await escenario();
    await expect(conTenant(e.tenantId, (tx) => tx.query("update movimientos_inventario set cantidad = 1"))).rejects.toThrow(/permission denied/);
    await expect(conTenant(e.tenantId, (tx) => tx.query("delete from movimientos_inventario"))).rejects.toThrow(/permission denied/);
  });

  it("registra motivo y auditoría, y exige permiso", async () => {
    const e = await escenario();
    const { varianteId } = (await crearProducto(e.dueno, producto(e)))!;
    await expect(registrarAjuste(e.dueno, { ...ajuste(e, varianteId, "entrada", "1"), motivo: "" })).rejects.toThrow(/motivo/);
    await expect(registrarAjuste(actorDe(e.tenantId, e.duenoId, "cajero"), ajuste(e, varianteId, "entrada", "1"))).rejects.toThrow(/permiso/);
    await expect(registrarAjuste(actorDe(e.tenantId, e.duenoId, "bodeguero"), ajuste(e, varianteId, "entrada", "1"))).resolves.toBe(true);
    const { rowCount } = await conTenant(e.tenantId, (tx) => tx.query("select 1 from auditoria where accion = 'inventario.ajustado'"));
    expect(rowCount).toBe(1);
  });

  it("rechaza productos sin control de inventario y bodegas o variantes de otro negocio", async () => {
    const a = await escenario();
    const b = await escenario();
    const sinControl = (await crearProducto(a.dueno, producto(a, { controlaInventario: "" })))!;
    await expect(registrarAjuste(a.dueno, ajuste(a, sinControl.varianteId, "entrada", "1"))).rejects.toThrow(/no controla/);
    const propia = (await crearProducto(a.dueno, producto(a)))!;
    await expect(registrarAjuste(a.dueno, { ...ajuste(a, propia.varianteId, "entrada", "1"), bodegaId: b.bodegaId })).rejects.toThrow(/Bodega/);
    const ajena = (await crearProducto(b.dueno, producto(b)))!;
    await expect(registrarAjuste(a.dueno, ajuste(a, ajena.varianteId, "entrada", "1"))).rejects.toThrow(/no encontrado/);
  });

  it("filtra existencias bajas", async () => {
    const e = await escenario();
    const bajo = (await crearProducto(e.dueno, producto(e, { stockMinimo: "5" })))!;
    const normal = (await crearProducto(e.dueno, producto(e, { stockMinimo: "1" })))!;
    await registrarAjuste(e.dueno, ajuste(e, normal.varianteId, "entrada", "10"));
    const { filas } = await listarCatalogo(e.dueno, { soloBajos: true });
    expect(filas.map((f) => f.variante_id)).toEqual([bajo.varianteId]);
  });

  it("encuentra la variante que se ajusta aunque ya no esté entre las bajas, solo en su negocio", async () => {
    const e = await escenario();
    const { varianteId } = (await crearProducto(e.dueno, producto(e, { stockMinimo: "5" })))!;
    await registrarAjuste(e.dueno, ajuste(e, varianteId, "entrada", "10"));
    expect((await listarCatalogo(e.dueno, { soloBajos: true })).filas.map((f) => f.variante_id)).not.toContain(varianteId);
    expect((await obtenerVarianteInventario(e.dueno, varianteId))?.variante_id).toBe(varianteId);
    const otro = await escenario();
    expect(await obtenerVarianteInventario(otro.dueno, varianteId)).toBeNull();
    expect(await obtenerVarianteInventario(e.dueno, "no-es-un-id")).toBeNull();
  });

  it("la vista de existencias también respeta el aislamiento", async () => {
    const e = await escenario();
    const { varianteId } = (await crearProducto(e.dueno, producto(e)))!;
    await registrarAjuste(e.dueno, ajuste(e, varianteId, "entrada", "1"));
    expect((await obtenerPool().query("select * from existencias")).rowCount).toBe(0);
    const otro = await negocioDePrueba();
    expect((await conTenant(otro.tenantId, (tx) => tx.query("select * from existencias"))).rowCount).toBe(0);
    const admin = await conAdmin((tx) => tx.query("select reloptions from pg_class where relname = 'existencias'"));
    expect(admin.rows[0].reloptions).toContain("security_invoker=true");
  });
});

// Todo negocio nace con el producto Varios: las importaciones se cuentan sin él.
const sinVarios = <T extends { producto: string }>(filas: T[]) => filas.filter((f) => f.producto !== "Varios");

describe("importación", () => {
  const ENCABEZADO = "producto;categoria;impuesto;unidad;variante;sku;codigo_barras;precio;costo;stock_minimo;existencia_inicial";
  const VALIDO = [
    ENCABEZADO,
    "Gaseosa;Bebidas;IVA 19%;unidad;;G1;770;2500;1800;10;48",
    "Camiseta;Ropa;iva 19%;unidad;Talla M;C1;;35000;;2;5",
    "Camiseta;Ropa;IVA 19%;unidad;Talla L;C2;;35000;;2;",
    "Arroz;bebidas;Sin IVA;kg;;A1;;4200,50;;5;12,5",
  ].join("\n");

  it("revisar no guarda nada e importar crea todo", async () => {
    const e = await escenario();
    const revision = await importarCatalogo(e.dueno, VALIDO, true);
    expect(revision).toMatchObject({ aplicado: false, errores: [], productos: 3, variantes: 4, conExistencia: 3 });
    expect(sinVarios((await listarCatalogo(e.dueno)).filas)).toHaveLength(0);

    expect(await importarCatalogo(e.dueno, VALIDO, false)).toMatchObject({ aplicado: true, errores: [] });
    const filas = sinVarios((await listarCatalogo(e.dueno)).filas);
    expect(filas).toHaveLength(4);
    const arroz = filas.find((f) => f.producto === "Arroz");
    expect(arroz).toMatchObject({ precio: "4200.50", existencia: "12.500", unidad: "kg", categoria: "Bebidas" });
    expect((await listarMovimientos(e.dueno)).filas.every((m) => m.tipo === "inicial")).toBe(true);
  });

  it("si una fila falla no se guarda nada, y reporta cada línea", async () => {
    const e = await escenario();
    const contenido = [
      ENCABEZADO,
      "Bueno;;IVA 19%;unidad;;B1;;1000;;;",
      ";;IVA 19%;unidad;;;;1000;;;",
      "Mal precio;;IVA 19%;unidad;;;;1.500;;;",
      "Mal impuesto;;IVA 99%;unidad;;;;1000;;;",
      "Mala unidad;;IVA 19%;saco;;;;1000;;;",
      "Otro;;IVA 19%;unidad;;B1;;1000;;;",
    ].join("\n");
    const resultado = await importarCatalogo(e.dueno, contenido, false);
    expect(resultado.aplicado).toBe(false);
    expect(resultado.errores.map((x) => x.linea)).toEqual([3, 4, 5, 6, 7]);
    expect(sinVarios((await listarCatalogo(e.dueno)).filas)).toHaveLength(0);
    expect((await listarMovimientos(e.dueno)).filas).toHaveLength(0);
  });

  it("volver a importar el mismo archivo no duplica nada", async () => {
    const e = await escenario();
    await importarCatalogo(e.dueno, VALIDO, false);
    const segunda = await importarCatalogo(e.dueno, VALIDO, false);
    expect(segunda.aplicado).toBe(false);
    expect(segunda.errores.length).toBeGreaterThan(0);
    expect(sinVarios((await listarCatalogo(e.dueno)).filas)).toHaveLength(4);
  });

  it("detecta encabezados incorrectos, archivos vacíos y datos contradictorios", async () => {
    const e = await escenario();
    expect((await importarCatalogo(e.dueno, "producto;precio\nA;1", true)).errores[0].mensaje).toMatch(/impuesto/);
    expect((await importarCatalogo(e.dueno, "x;producto;impuesto;precio\n1;A;B;1", true)).errores[0].mensaje).toMatch(/desconocida/);
    expect((await importarCatalogo(e.dueno, "", true)).errores[0].mensaje).toMatch(/no tiene/);
    const contradictorio = [ENCABEZADO, "P;A;IVA 19%;unidad;V1;;;1;;;", "P;B;IVA 19%;unidad;V2;;;1;;;"].join("\n");
    expect((await importarCatalogo(e.dueno, contradictorio, true)).errores[0].mensaje).toMatch(/distintos/);
  });

  it("la plantilla publicada se importa sin errores", async () => {
    const { readFile } = await import("node:fs/promises");
    const e = await escenario();
    const plantilla = await readFile("public/plantilla-productos.csv", "utf8");
    expect(await importarCatalogo(e.dueno, plantilla, false)).toMatchObject({ aplicado: true, productos: 3, variantes: 4 });
  });
});
