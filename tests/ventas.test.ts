import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { calcularDevolucionLinea, calcularLinea, calcularVenta, esFraccionada, mismoDinero, sumarCantidades, sumarDinero, superaPorcentaje, textoPorcentaje } from "@/lib/calculo-venta";
import { normalizarCantidad } from "@/lib/decimal";
import { formatearFechaHora, hoyEn } from "@/lib/fechas";
import { cerrarPool, conAdmin, conTenant } from "@/server/db/pool";
import {
  abrirTurno,
  cerrarTurno,
  esperadoDelTurno,
  obtenerCierre,
  obtenerDatosCaja,
  pedirRango,
  registrarMovimientoCaja,
  resumirTurno,
} from "@/server/negocio/caja";
import { actualizarVariante, crearProducto, listarCatalogo, listarImpuestos } from "@/server/negocio/catalogo";
import { registrarAjuste } from "@/server/negocio/inventario";
import { obtenerEstructura } from "@/server/negocio/estructura";
import {
  anularVenta,
  cambiarProductos,
  datosCambio,
  devolverVenta,
  guardarConfiguracionVentas,
  listarVentas,
  marcarRevisada,
  mediosActivos,
  obtenerConfiguracionVentas,
  obtenerVenta,
  reglasDevolucion,
  registrarVenta,
} from "@/server/negocio/ventas";
import { crearUsuario, restablecerContrasena } from "@/server/negocio/usuarios";
import { hoyEnColombia, resumenDelDia } from "@/server/negocio/reportes";
import { iniciarSesion, validarSesion } from "@/server/auth/sesiones";
import { actorDe, contextoDe, CONTRASENA, negocioDePrueba } from "./ayudas";

afterAll(cerrarPool);

async function escenario(existencias = "10") {
  const n = await negocioDePrueba();
  const dueno = actorDe(n.tenantId, n.duenoId, "dueno");
  const cajero = actorDe(n.tenantId, n.duenoId, "cajero");
  const impuestos = await listarImpuestos(dueno);
  const iva19 = impuestos.find((i) => i.nombre === "IVA 19%")!;
  const { bodegas, cajas } = await obtenerEstructura({ tenantId: n.tenantId });
  const creado = await crearProducto(dueno, {
    nombre: "Galletas",
    categoriaId: "",
    impuestoId: iva19.id,
    unidad: "unidad",
    controlaInventario: "on",
    nombreVariante: "",
    sku: "",
    codigoBarras: "",
    precio: "1190",
    costo: "700",
    stockMinimo: "",
  });
  const varianteId = creado!.varianteId;
  await registrarAjuste(dueno, {
    operacionId: randomUUID(),
    bodegaId: bodegas[0].id,
    varianteId,
    direccion: "entrada",
    cantidad: existencias,
    motivo: "Inicial",
  });
  const cajaId = cajas[0].id;
  const turnoId = await abrirTurno(cajero, { cajaId, base: "50000" });
  const dispositivoId = randomUUID();
  const rango = await pedirRango(cajero, { cajaId, dispositivoId });
  let siguiente = rango.siguiente;
  const venta = (cambios: Record<string, unknown> = {}) => ({
    id: randomUUID(),
    dispositivoId,
    cajaId,
    turnoId,
    numero: siguiente++,
    origen: "en_linea",
    vendidaEn: new Date().toISOString(),
    motivoDescuento: "",
    lineas: [{ varianteId, cantidad: "2", precio: "1190", descuento: "0", tasa: "19" }],
    pagos: [{ medio: "efectivo", valor: "5000" }],
    ...cambios,
  });
  return { ...n, dueno, cajero, varianteId, cajaId, turnoId, dispositivoId, venta, rango };
}

const existencia = async (e: Awaited<ReturnType<typeof escenario>>) =>
  (await listarCatalogo(e.dueno)).filas.find((f) => f.variante_id === e.varianteId)!.existencia;

describe("cálculo exacto", () => {
  it("separa el IVA incluido en el precio", () => {
    expect(calcularLinea({ cantidad: "1", precio: "1190", descuento: "0", tasa: "19" })).toMatchObject({ base: "1000.00", impuesto: "190.00", total: "1190.00" });
    expect(calcularLinea({ cantidad: "1", precio: "1000", descuento: "0", tasa: "0" })).toMatchObject({ base: "1000.00", impuesto: "0.00" });
  });

  it("no acumula el error de los decimales aproximados", () => {
    const lineas = Array.from({ length: 3 }, () => ({ cantidad: "1", precio: "0.10", descuento: "0", tasa: "0" }));
    expect(calcularVenta(lineas, []).total).toBe("0.30");
    expect(calcularLinea({ cantidad: "0.250", precio: "3333", descuento: "0", tasa: "0" }).total).toBe("833.25");
    expect(calcularLinea({ cantidad: "1.005", precio: "1", descuento: "0", tasa: "0" }).total).toBe("1.01");
  });

  it("base más impuesto siempre da el total", () => {
    for (const precio of ["1", "99.99", "1234.57", "333.33", "7"]) {
      const l = calcularLinea({ cantidad: "3", precio, descuento: "0", tasa: "19" });
      expect(mismoDinero(sumarDinero([l.base, l.impuesto]), l.total)).toBe(true);
    }
  });

  it("rechaza un descuento mayor que la línea", () => {
    expect(() => calcularLinea({ cantidad: "1", precio: "100", descuento: "100.01", tasa: "0" })).toThrow(RangeError);
  });

  it("solo da cambio sobre el efectivo", () => {
    const lineas = [{ cantidad: "1", precio: "1000", descuento: "0", tasa: "0" }];
    expect(calcularVenta(lineas, [{ medio: "efectivo", valor: "2000" }])).toMatchObject({ cambio: "1000.00", cambioValido: true });
    expect(calcularVenta(lineas, [{ medio: "tarjeta", valor: "2000" }]).cambioValido).toBe(false);
    expect(calcularVenta(lineas, [{ medio: "efectivo", valor: "400" }]).faltante).toBe("600.00");
  });

  it("devolver por partes reparte el total sin perder un centavo", () => {
    const linea = { cantidad: "3", total: "100.00", impuesto: "15.97" };
    const primera = calcularDevolucionLinea(linea, { cantidad: "0", total: "0", impuesto: "0" }, "1");
    const segunda = calcularDevolucionLinea(linea, { cantidad: "1", total: primera.total, impuesto: primera.impuesto }, "2");
    expect(primera.total).toBe("33.33");
    expect(segunda.total).toBe("66.67");
    expect(segunda.impuesto).toBe((15.97 - Number(primera.impuesto)).toFixed(2));
  });
});

describe("casos límite de centavos y peso", () => {
  it("devolver de a poco una línea muy barata nunca da negativo y suma exacto", () => {
    const linea = { cantidad: "4", total: "0.02", impuesto: "0.01" };
    const ya = { cantidad: "0", total: "0.00", impuesto: "0.00" };
    for (let i = 0; i < 4; i++) {
      const parte = calcularDevolucionLinea(linea, ya, "1");
      expect(parte.total.startsWith("-")).toBe(false);
      ya.cantidad = sumarCantidades([ya.cantidad, "1"]);
      ya.total = sumarDinero([ya.total, parte.total]);
      ya.impuesto = sumarDinero([ya.impuesto, parte.impuesto]);
    }
    expect(ya).toEqual({ cantidad: "4.000", total: "0.02", impuesto: "0.01" });
  });

  it("acepta pesos con tres decimales escritos con coma, y sigue rechazando el punto ambiguo", () => {
    expect(normalizarCantidad("1,250")).toBe("1.250");
    expect(normalizarCantidad("0,250")).toBe("0.250");
    expect(normalizarCantidad("2")).toBe("2");
    expect(normalizarCantidad("1.250")).toBeNull();
    expect(normalizarCantidad("1,2505")).toBeNull();
  });

  it("registra una venta de 1,250 kg, incluso al sincronizar", async () => {
    const e = await escenario();
    const entrada = e.venta({
      origen: "sin_conexion",
      lineas: [{ varianteId: e.varianteId, cantidad: "1.250", precio: "1190", descuento: "0", tasa: "19" }],
    });
    await registrarVenta(e.cajero, entrada);
    expect((await obtenerVenta(e.dueno, entrada.id))!.total).toBe("1487.50");
  });

  it("devuelve 1,250 kg escritos en el formulario", async () => {
    const e = await escenario();
    const entrada = e.venta({ lineas: [{ varianteId: e.varianteId, cantidad: "2.500", precio: "1000", descuento: "0", tasa: "0" }], pagos: [{ medio: "efectivo", valor: "5000" }] });
    await actualizarVariante(e.dueno, e.varianteId, { nombreVariante: "", sku: "", codigoBarras: "", precio: "1000", costo: "", stockMinimo: "" });
    await registrarVenta(e.cajero, { ...entrada, origen: "sin_conexion" });
    const lineaId = (await obtenerVenta(e.dueno, entrada.id))!.lineas[0].id;
    const r = await devolverVenta(e.dueno, entrada.id, { operacionId: randomUUID(), motivo: "Prueba", medio: "efectivo", [`cantidad_${lineaId}`]: "1,250" });
    expect(r).toMatchObject({ estado: "aplicada", total: "1250.00" });
  });
});

describe("registrar una venta", () => {
  it("guarda la copia de lo vendido, descuenta inventario y calcula el cambio", async () => {
    const e = await escenario();
    const entrada = e.venta();
    const r = await registrarVenta(e.cajero, entrada);
    expect(r).toMatchObject({ estado: "aplicada", serie: "C1", revision: [] });

    const v = await obtenerVenta(e.dueno, entrada.id);
    expect(v).toMatchObject({ total: "2380.00", base: "2000.00", impuesto: "380.00", cambio: "2620.00" });
    expect(v!.lineas[0]).toMatchObject({ descripcion: "Galletas", cantidad: "2.000", precio: "1190.00" });
    expect(v!.lineas[0]).not.toHaveProperty("costo");
    expect(Number(await existencia(e))).toBe(8);
  });

  it("un reintento no duplica la venta, el cobro ni el inventario", async () => {
    const e = await escenario();
    const entrada = e.venta();
    const [a, b, c] = await Promise.all([registrarVenta(e.cajero, entrada), registrarVenta(e.cajero, entrada), registrarVenta(e.cajero, entrada)]);
    expect([a, b, c].filter((r) => r.estado === "aplicada")).toHaveLength(1);
    expect((await registrarVenta(e.cajero, entrada)).estado).toBe("repetida");
    expect((await listarVentas(e.dueno)).filas).toHaveLength(1);
    expect(Number(await existencia(e))).toBe(8);
    const resumen = await conTenant(e.tenantId, (tx) => resumirTurno(tx, e.turnoId));
    expect(Number(resumen.esperado)).toBe(52380);
  });

  it("dos ventas simultáneas del último producto dejan la cuenta coherente", async () => {
    const e = await escenario("1");
    await guardarConfiguracionVentas(e.dueno, { venderSinExistencias: false });
    const linea = [{ varianteId: e.varianteId, cantidad: "1", precio: "1190", descuento: "0", tasa: "19" }];
    const resultados = await Promise.allSettled([
      registrarVenta(e.cajero, e.venta({ lineas: linea })),
      registrarVenta(e.cajero, e.venta({ lineas: linea })),
    ]);
    expect(resultados.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(Number(await existencia(e))).toBe(0);
  });

  it("en línea respeta la configuración de vender sin existencias", async () => {
    const e = await escenario("1");
    await guardarConfiguracionVentas(e.dueno, { venderSinExistencias: false });
    await expect(registrarVenta(e.cajero, e.venta())).rejects.toThrow(/existencias/);
    await guardarConfiguracionVentas(e.dueno, { venderSinExistencias: true });
    const r = await registrarVenta(e.cajero, e.venta());
    expect(r.revision[0]).toMatch(/existencias/);
    expect(Number(await existencia(e))).toBe(-1);
  });

  it("sin conexión acepta la venta ya cobrada y la marca para revisión", async () => {
    const e = await escenario("1");
    await guardarConfiguracionVentas(e.dueno, { venderSinExistencias: false });
    const entrada = e.venta({ origen: "sin_conexion" });
    const r = await registrarVenta(e.cajero, entrada);
    expect(r.estado).toBe("aplicada");
    expect(r.revision[0]).toMatch(/existencias/);

    const { filas } = await listarVentas(e.dueno, { porRevisar: true });
    expect(filas.map((f) => f.id)).toContain(entrada.id);
    await marcarRevisada(e.dueno, entrada.id);
    expect((await listarVentas(e.dueno, { porRevisar: true })).filas).toHaveLength(0);
    await expect(marcarRevisada(e.cajero, entrada.id)).rejects.toThrow(/permiso/);
  });

  it("un precio desactualizado se rechaza en línea y se revisa sin conexión", async () => {
    const e = await escenario();
    await actualizarVariante(e.dueno, e.varianteId, { nombreVariante: "", sku: "", codigoBarras: "", precio: "2000", costo: "", stockMinimo: "" });
    await expect(registrarVenta(e.cajero, e.venta())).rejects.toThrow(/precio/);

    const entrada = e.venta({ origen: "sin_conexion" });
    const r = await registrarVenta(e.cajero, entrada);
    expect(r.revision[0]).toMatch(/precio/);
    expect((await obtenerVenta(e.dueno, entrada.id))!.total).toBe("2380.00");
  });

  it("un cambio de precio posterior no altera la venta", async () => {
    const e = await escenario();
    const entrada = e.venta();
    await registrarVenta(e.cajero, entrada);
    await actualizarVariante(e.dueno, e.varianteId, { nombreVariante: "", sku: "", codigoBarras: "", precio: "9999", costo: "", stockMinimo: "" });
    expect((await obtenerVenta(e.dueno, entrada.id))!.lineas[0].precio).toBe("1190.00");
  });

  it("los descuentos exigen permiso y motivo", async () => {
    const e = await escenario();
    const conDescuento = [{ varianteId: e.varianteId, cantidad: "1", precio: "1190", descuento: "190", tasa: "19" }];
    await expect(registrarVenta(e.cajero, e.venta({ lineas: conDescuento, motivoDescuento: "Amigo" }))).rejects.toThrow(/permiso/);
    await expect(registrarVenta(e.dueno, e.venta({ lineas: conDescuento }))).rejects.toThrow(/motivo/);
    const entrada = e.venta({ lineas: conDescuento, motivoDescuento: "Cliente frecuente" });
    await registrarVenta(e.dueno, entrada);
    expect((await obtenerVenta(e.dueno, entrada.id))!.total).toBe("1000.00");
    const { rows } = await conTenant(e.tenantId, (tx) => tx.query("select detalle from auditoria where accion = 'venta.descuento'"));
    expect(rows[0].detalle.motivo).toBe("Cliente frecuente");
  });

  it("rechaza pagos insuficientes, cambio con tarjeta y datos vacíos", async () => {
    const e = await escenario();
    await expect(registrarVenta(e.cajero, e.venta({ pagos: [{ medio: "efectivo", valor: "100" }] }))).rejects.toThrow(/alcanza/);
    await expect(registrarVenta(e.cajero, e.venta({ pagos: [{ medio: "tarjeta", valor: "5000" }] }))).rejects.toThrow(/efectivo/);
    await expect(registrarVenta(e.cajero, e.venta({ lineas: [] }))).rejects.toThrow(/productos/);
    await expect(registrarVenta(e.cajero, e.venta({ id: "no-es-uuid" }))).rejects.toThrow(/no válida/);
  });

  it("el bodeguero no puede vender", async () => {
    const e = await escenario();
    await expect(registrarVenta(actorDe(e.tenantId, e.duenoId, "bodeguero"), e.venta())).rejects.toThrow(/permiso/);
  });
});

describe("consecutivos", () => {
  it("dos dispositivos reciben rangos que no se cruzan", async () => {
    const e = await escenario();
    const otro = await pedirRango(e.cajero, { cajaId: e.cajaId, dispositivoId: randomUUID() });
    expect(otro.siguiente).toBeGreaterThan(e.rango.hasta);
  });

  it("un número ajeno al rango se reemplaza y queda para revisión", async () => {
    const e = await escenario();
    const r = await registrarVenta(e.cajero, e.venta({ numero: 999999, origen: "sin_conexion" }));
    expect(r.numero).not.toBe("999999");
    expect(r.revision[0]).toMatch(/número/);
  });

  it("un número ya usado no se repite", async () => {
    const e = await escenario();
    const primera = await registrarVenta(e.cajero, e.venta());
    const r = await registrarVenta(e.cajero, e.venta({ numero: Number(primera.numero), origen: "sin_conexion" }));
    expect(r.numero).not.toBe(primera.numero);
  });

  it("una venta sin número, por rango agotado, recibe uno al sincronizar", async () => {
    const e = await escenario();
    const r = await registrarVenta(e.cajero, e.venta({ numero: null, origen: "sin_conexion" }));
    expect(Number(r.numero)).toBeGreaterThan(e.rango.hasta);
    expect(r.revision).toEqual([]);
  });

  it("los datos de caja no incluyen costos", async () => {
    const e = await escenario();
    const datos = await obtenerDatosCaja(e.cajero);
    expect(datos.catalogo[0]).not.toHaveProperty("costo");
    expect(datos.cajas[0].turno_id).toBe(e.turnoId);
  });
});

describe("anular y devolver", () => {
  const base = (cambios: Record<string, string> = {}) => ({ operacionId: randomUUID(), motivo: "Error de cobro", medio: "efectivo", ...cambios });

  it("anular conserva la venta, reintegra inventario y resta de la caja, una sola vez", async () => {
    const e = await escenario();
    const entrada = e.venta();
    await registrarVenta(e.cajero, entrada);
    const pedido = base();
    expect((await anularVenta(e.dueno, entrada.id, pedido)).estado).toBe("aplicada");
    expect((await anularVenta(e.dueno, entrada.id, pedido)).estado).toBe("repetida");
    await expect(anularVenta(e.dueno, entrada.id, base())).rejects.toThrow(/anulada/);

    const v = await obtenerVenta(e.dueno, entrada.id);
    expect(v!.total).toBe("2380.00");
    expect(v!.devoluciones).toHaveLength(1);
    expect(Number(await existencia(e))).toBe(10);
    const resumen = await conTenant(e.tenantId, (tx) => resumirTurno(tx, e.turnoId));
    expect(Number(resumen.esperado)).toBe(50000);
  });

  it("devolver por partes no permite devolver más de lo vendido", async () => {
    const e = await escenario();
    const entrada = e.venta();
    await registrarVenta(e.cajero, entrada);
    const lineaId = (await obtenerVenta(e.dueno, entrada.id))!.lineas[0].id;
    await devolverVenta(e.dueno, entrada.id, { ...base(), reingresa: "on", [`cantidad_${lineaId}`]: "1" });
    expect(Number(await existencia(e))).toBe(9);
    await expect(devolverVenta(e.dueno, entrada.id, { ...base(), [`cantidad_${lineaId}`]: "2" })).rejects.toThrow(/quedan/);
    await devolverVenta(e.dueno, entrada.id, { ...base(), [`cantidad_${lineaId}`]: "1" });
    expect(Number(await existencia(e))).toBe(9);
    await expect(anularVenta(e.dueno, entrada.id, base())).rejects.toThrow(/nada por devolver/);
    const resumen = await conTenant(e.tenantId, (tx) => resumirTurno(tx, e.turnoId));
    expect(Number(resumen.esperado)).toBe(50000);
  });

  it("no permite devolver una línea de otra venta", async () => {
    const e = await escenario();
    const a = e.venta();
    const b = e.venta();
    await registrarVenta(e.cajero, a);
    await registrarVenta(e.cajero, b);
    const ajena = (await obtenerVenta(e.dueno, b.id))!.lineas[0].id;
    await expect(devolverVenta(e.dueno, a.id, { ...base(), [`cantidad_${ajena}`]: "1" })).rejects.toThrow(/no pertenece/);
  });

  it("el cajero no puede anular ni devolver", async () => {
    const e = await escenario();
    const entrada = e.venta();
    await registrarVenta(e.cajero, entrada);
    await expect(anularVenta(e.cajero, entrada.id, base())).rejects.toThrow(/permiso/);
    await expect(devolverVenta(e.cajero, entrada.id, base())).rejects.toThrow(/permiso/);
  });

  it("exige una caja abierta para devolver el dinero", async () => {
    const e = await escenario();
    const entrada = e.venta();
    await registrarVenta(e.cajero, entrada);
    await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "52380", tarjeta: "0", transferencia: "0", otro: "0" });
    await expect(anularVenta(e.dueno, entrada.id, base())).rejects.toThrow(/Abre la caja/);
  });
});

describe("caja", () => {
  it("el cierre cuadra con ventas, retiros, ingresos, devoluciones y cambio", async () => {
    const e = await escenario();
    const efectivo = e.venta(); // 2380 en efectivo, 5000 recibidos y 2620 de cambio
    const tarjeta = e.venta({ pagos: [{ medio: "tarjeta", valor: "2380" }] });
    const devuelta = e.venta();
    await registrarVenta(e.cajero, efectivo);
    await registrarVenta(e.cajero, tarjeta);
    await registrarVenta(e.cajero, devuelta);
    await anularVenta(e.dueno, devuelta.id, { operacionId: randomUUID(), motivo: "Se arrepintió", medio: "efectivo" });
    await registrarMovimientoCaja(e.cajero, { operacionId: randomUUID(), turnoId: e.turnoId, tipo: "retiro", valor: "10000", motivo: "Consignación" });
    await registrarMovimientoCaja(e.cajero, { operacionId: randomUUID(), turnoId: e.turnoId, tipo: "ingreso", valor: "500", motivo: "Monedas" });

    const cierre = await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "42800", tarjeta: "0", transferencia: "0", otro: "0" });
    expect(cierre).toMatchObject({ esperado: "42880.00", contado: "42800.00", diferencia: "-80.00" });
    const repetido = await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "1", tarjeta: "0", transferencia: "0", otro: "0" });
    expect(repetido).toMatchObject({ contado: "42800.00" });
  });

  it("no abre dos turnos en la misma caja y permite abrir tras cerrar", async () => {
    const e = await escenario();
    await expect(abrirTurno(e.cajero, { cajaId: e.cajaId, base: "0" })).rejects.toThrow(/ya está abierta/);
    await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "50000", tarjeta: "0", transferencia: "0", otro: "0" });
    await expect(abrirTurno(e.cajero, { cajaId: e.cajaId, base: "0" })).resolves.toBeTruthy();
  });

  it("un retiro repetido no se aplica dos veces y no entra a una caja cerrada", async () => {
    const e = await escenario();
    const retiro = { operacionId: randomUUID(), turnoId: e.turnoId, tipo: "retiro", valor: "1000", motivo: "Consignación" };
    expect(await registrarMovimientoCaja(e.cajero, retiro)).toBe(true);
    expect(await registrarMovimientoCaja(e.cajero, retiro)).toBe(false);
    await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "49000", tarjeta: "0", transferencia: "0", otro: "0" });
    await expect(registrarMovimientoCaja(e.cajero, { ...retiro, operacionId: randomUUID() })).rejects.toThrow(/cerrada/);
  });

  it("una venta sin conexión que llega tras el cierre queda para revisión; en línea se rechaza", async () => {
    const e = await escenario();
    await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "50000", tarjeta: "0", transferencia: "0", otro: "0" });
    await expect(registrarVenta(e.cajero, e.venta())).rejects.toThrow(/cerrada/);
    const r = await registrarVenta(e.cajero, e.venta({ origen: "sin_conexion" }));
    expect(r.revision[0]).toMatch(/cerrada/);
  });

  it("el bodeguero no opera la caja", async () => {
    const e = await escenario();
    await expect(cerrarTurno(actorDe(e.tenantId, e.duenoId, "bodeguero"), { turnoId: e.turnoId, contado: "0" })).rejects.toThrow(/permiso/);
  });
});

describe("cierre por medio de pago y resumen del día", () => {
  // Efectivo: 2380 (paga 5000, cambio 2620). Tarjeta: 2380, con 1 unidad devuelta por tarjeta (1190).
  // Mixta: 1000 en efectivo y 1380 por transferencia.
  async function diaConVentas() {
    const e = await escenario();
    const efectivo = e.venta();
    const tarjeta = e.venta({ pagos: [{ medio: "tarjeta", valor: "2380" }] });
    const mixta = e.venta({ pagos: [{ medio: "efectivo", valor: "1000" }, { medio: "transferencia", valor: "1380" }] });
    for (const v of [efectivo, tarjeta, mixta]) await registrarVenta(e.cajero, v);
    const lineaId = (await obtenerVenta(e.dueno, tarjeta.id))!.lineas[0].id;
    await devolverVenta(e.dueno, tarjeta.id, { operacionId: randomUUID(), motivo: "Defectuoso", medio: "tarjeta", [`cantidad_${lineaId}`]: "1" });
    return e;
  }

  it("cuadra efectivo, datáfono y transferencias por separado", async () => {
    const e = await diaConVentas();
    const cierre = await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "53380", tarjeta: "1190", transferencia: "1300", otro: "0" });
    expect(cierre.conteos).toEqual([
      { medio: "efectivo", esperado: "53380.00", contado: "53380.00", diferencia: "0.00" },
      { medio: "tarjeta", esperado: "1190.00", contado: "1190.00", diferencia: "0.00" },
      { medio: "transferencia", esperado: "1380.00", contado: "1300.00", diferencia: "-80.00" },
      { medio: "otro", esperado: "0.00", contado: "0.00", diferencia: "0.00" },
    ]);
    expect((await obtenerCierre(e.cajero, e.turnoId))!.conteos).toEqual(cierre.conteos);
  });

  it("un cierre repetido no duplica ni cambia los conteos", async () => {
    const e = await diaConVentas();
    const pedido = { turnoId: e.turnoId, contado: "53380", tarjeta: "1190", transferencia: "1380", otro: "0" };
    const [a, b] = await Promise.all([cerrarTurno(e.cajero, pedido), cerrarTurno(e.cajero, pedido)]);
    expect(b.conteos).toEqual(a.conteos);
    const otro = await cerrarTurno(e.cajero, { ...pedido, tarjeta: "999" });
    expect(otro.conteos.find((c) => c.medio === "tarjeta")!.contado).toBe("1190.00");
    const { rows } = await conTenant(e.tenantId, (tx) => tx.query("select 1 from conteos_cierre where turno_id = $1", [e.turnoId]));
    expect(rows).toHaveLength(4);
  });

  it("exige los tres conteos, aunque sean cero", async () => {
    const e = await escenario();
    await expect(cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "50000", transferencia: "0", otro: "0" })).rejects.toThrow(/datáfono/);
    await expect(cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "50000", tarjeta: "0" })).rejects.toThrow(/transferencias/);
    await expect(cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "50000", tarjeta: "-1", transferencia: "0", otro: "0" })).rejects.toThrow(/datáfono/);
    const r = await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "50000", tarjeta: "0", transferencia: "0", otro: "0" });
    expect(r.conteos.every((c) => c.diferencia === "0.00")).toBe(true);
  });

  it("la base de datos impide editar o borrar un conteo", async () => {
    const e = await escenario();
    await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "50000", tarjeta: "0", transferencia: "0", otro: "0" });
    for (const consulta of ["update conteos_cierre set contado = 1", "delete from conteos_cierre"]) {
      await expect(conTenant(e.tenantId, (tx) => tx.query(consulta))).rejects.toThrow(/permission denied/);
    }
  });

  it("resume ventas, devoluciones, medios, cierres y ganancia del día", async () => {
    const e = await diaConVentas();
    await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "53380", tarjeta: "1190", transferencia: "1380", otro: "0" });
    const r = await resumenDelDia(e.dueno, hoyEnColombia());
    expect(r.total).toMatchObject({ ventas: "3", vendido: "7140.00", anulaciones: "0", devoluciones: "1", devuelto: "1190.00", neto: "5950.00" });
    expect(r.cajas).toHaveLength(1);
    expect(r.medios).toEqual([
      { medio: "efectivo", valor: "3380.00" },
      { medio: "tarjeta", valor: "1190.00" },
      { medio: "transferencia", valor: "1380.00" },
    ]);
    // 3 ventas de 2 unidades: 6000 sin IVA y 4200 de costo. Se devuelve 1 unidad: 1000 y 700.
    expect(r.ganancia).toEqual({ ventasSinIva: "5000.00", costo: "3500.00", ganancia: "1500.00", lineasSinCosto: "0", ventasSinCosto: "0.00" });
    expect(r.cierres).toHaveLength(1);
    expect(r.cierres[0].conteos).toHaveLength(4);
  });

  it("separa lo vendido sin costo para no inflar la ganancia", async () => {
    const e = await escenario();
    await actualizarVariante(e.dueno, e.varianteId, { nombreVariante: "", sku: "", codigoBarras: "", precio: "1190", costo: "", stockMinimo: "" });
    await registrarVenta(e.cajero, e.venta());
    const r = await resumenDelDia(e.dueno, hoyEnColombia());
    expect(r.ganancia).toEqual({ ventasSinIva: "0.00", costo: "0.00", ganancia: "0.00", lineasSinCosto: "1", ventasSinCosto: "2000.00" });
  });

  it("un día sin movimientos da ceros, y la fecha se valida", async () => {
    const e = await diaConVentas();
    const r = await resumenDelDia(e.dueno, "2020-01-01");
    expect(r.total).toMatchObject({ ventas: "0", neto: "0.00" });
    expect(r.medios).toEqual([]);
    expect(r.cierres).toEqual([]);
    await expect(resumenDelDia(e.dueno, "2026-13-01")).rejects.toThrow(/Fecha/);
    await expect(resumenDelDia(e.dueno, "2026-01-01; select 1")).rejects.toThrow(/Fecha/);
  });

  it("el día se cuenta en hora de Colombia", () => {
    expect(hoyEnColombia(new Date("2026-11-17T04:59:00Z"))).toBe("2026-11-16");
    expect(hoyEnColombia(new Date("2026-11-17T05:00:00Z"))).toBe("2026-11-17");
  });

  it("solo dueño y administrador ven el resumen", async () => {
    const e = await diaConVentas();
    await expect(resumenDelDia(e.cajero, hoyEnColombia())).rejects.toThrow(/permiso/);
    await expect(resumenDelDia(actorDe(e.tenantId, e.duenoId, "bodeguero"), hoyEnColombia())).rejects.toThrow(/permiso/);
    const admin = await resumenDelDia(actorDe(e.tenantId, e.duenoId, "administrador"), hoyEnColombia());
    expect(admin.ganancia).not.toBeNull();
  });

  it("un negocio no ve los conteos ni el resumen de otro", async () => {
    const a = await diaConVentas();
    const b = await escenario();
    await cerrarTurno(a.cajero, { turnoId: a.turnoId, contado: "53380", tarjeta: "1190", transferencia: "1380", otro: "0" });
    expect(await obtenerCierre(b.cajero, a.turnoId)).toBeNull();
    const r = await resumenDelDia(b.dueno, hoyEnColombia());
    expect(r.total.ventas).toBe("0");
    expect(r.cierres).toEqual([]);
    const { rows } = await conTenant(b.tenantId, (tx) => tx.query("select 1 from conteos_cierre where turno_id = $1", [a.turnoId]));
    expect(rows).toHaveLength(0);
    await expect(
      conTenant(b.tenantId, (tx) =>
        tx.query("insert into conteos_cierre (tenant_id, turno_id, medio, esperado, contado, diferencia) values ($1, $2, 'tarjeta', 0, 0, 0)", [a.tenantId, a.turnoId]),
      ),
    ).rejects.toThrow();
  });
});

describe("precio libre y Varios", () => {
  async function conVarios() {
    const e = await escenario();
    const varios = (await obtenerDatosCaja(e.cajero)).catalogo.find((p) => p.precio_libre)!;
    const lineaVarios = (precio: string, nota: string) => ({ varianteId: varios.variante_id, cantidad: "1", precio, descuento: "0", tasa: varios.tasa, nota });
    return { ...e, varios, lineaVarios };
  }

  it("todo negocio nuevo tiene Varios, con IVA 19%, sin inventario y con precio libre", async () => {
    const e = await conVarios();
    expect(e.varios).toMatchObject({ producto: "Varios", controla_inventario: false, precio_libre: true, tasa: "19.00" });
  });

  it("vende con el precio y la descripción que escribe el cajero, sin tocar inventario", async () => {
    const e = await conVarios();
    const entrada = e.venta({ lineas: [e.lineaVarios("11900", "Pila AA")], pagos: [{ medio: "efectivo", valor: "11900" }] });
    expect(await registrarVenta(e.cajero, entrada)).toMatchObject({ estado: "aplicada", revision: [] });
    const v = (await obtenerVenta(e.dueno, entrada.id))!;
    expect(v.lineas[0]).toMatchObject({ descripcion: "Varios: Pila AA", precio: "11900.00", total: "11900.00" });
    expect(v).toMatchObject({ base: "10000.00", impuesto: "1900.00" });
    const { rows } = await conTenant(e.tenantId, (tx) => tx.query("select 1 from movimientos_inventario where variante_id = $1", [e.varios.variante_id]));
    expect(rows).toHaveLength(0);
  });

  it("dos Varios distintos en la misma venta quedan como líneas separadas", async () => {
    const e = await conVarios();
    const entrada = e.venta({ lineas: [e.lineaVarios("1000", "Pila AA"), e.lineaVarios("2000", "Pila AAA")], pagos: [{ medio: "efectivo", valor: "100000" }] });
    await registrarVenta(e.cajero, entrada);
    const v = (await obtenerVenta(e.dueno, entrada.id))!;
    expect(v.lineas.map((l) => l.descripcion)).toEqual(["Varios: Pila AA", "Varios: Pila AAA"]);
    expect(v.total).toBe("3000.00");
  });

  it("exige precio y, si el negocio lo pide, la descripción", async () => {
    const e = await conVarios();
    await expect(registrarVenta(e.cajero, e.venta({ lineas: [e.lineaVarios("5000", "")], pagos: [{ medio: "efectivo", valor: "100000" }] }))).rejects.toThrow(/qué se vendió/);
    await expect(registrarVenta(e.cajero, e.venta({ lineas: [e.lineaVarios("0", "Pila")], pagos: [{ medio: "efectivo", valor: "100000" }] }))).rejects.toThrow(/precio de Varios/);
    await guardarConfiguracionVentas(e.dueno, { notaPrecioLibreObligatoria: false });
    const sinNota = e.venta({ lineas: [e.lineaVarios("5000", "")], pagos: [{ medio: "efectivo", valor: "100000" }] });
    expect((await registrarVenta(e.cajero, sinNota)).estado).toBe("aplicada");
    expect((await obtenerVenta(e.dueno, sinNota.id))!.lineas[0].descripcion).toBe("Varios");
  });

  it("sin conexión, una venta sin descripción se acepta y queda por revisar", async () => {
    const e = await conVarios();
    const r = await registrarVenta(e.cajero, e.venta({ origen: "sin_conexion", lineas: [e.lineaVarios("5000", "")], pagos: [{ medio: "efectivo", valor: "100000" }] }));
    expect(r.estado).toBe("aplicada");
    expect(r.revision[0]).toMatch(/qué se vendió/);
  });

  it("por encima del tope se vende igual, pero queda por revisar", async () => {
    const e = await conVarios();
    await guardarConfiguracionVentas(e.dueno, { topePrecioLibre: "10000" });
    const r = await registrarVenta(e.cajero, e.venta({ lineas: [e.lineaVarios("20000", "Audífonos usados")], pagos: [{ medio: "efectivo", valor: "100000" }] }));
    expect(r.estado).toBe("aplicada");
    expect(r.revision[0]).toMatch(/\$ 20\.000.*\$ 10\.000/);
    const debajo = await registrarVenta(e.cajero, e.venta({ lineas: [e.lineaVarios("10000", "Pila")], pagos: [{ medio: "efectivo", valor: "100000" }] }));
    expect(debajo.revision).toEqual([]);
  });

  it("un producto normal sigue sin aceptar otro precio", async () => {
    const e = await conVarios();
    await expect(
      registrarVenta(e.cajero, e.venta({ lineas: [{ varianteId: e.varianteId, cantidad: "1", precio: "1", descuento: "0", tasa: "19", nota: "trampa" }] })),
    ).rejects.toThrow(/precio de Galletas cambió/);
  });

  it("la configuración cambia solo lo que llega, y el tope vacío lo quita", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { topePrecioLibre: "50000", notaPrecioLibreObligatoria: false });
    await guardarConfiguracionVentas(e.dueno, { venderSinExistencias: false });
    expect(await obtenerConfiguracionVentas(e.dueno)).toMatchObject({
      vender_sin_existencias: false,
      precio_libre_nota_obligatoria: false,
      precio_libre_tope: "50000.00",
    });
    await guardarConfiguracionVentas(e.dueno, { topePrecioLibre: "" });
    expect((await obtenerConfiguracionVentas(e.dueno)).precio_libre_tope).toBeNull();
    await expect(guardarConfiguracionVentas(e.dueno, { topePrecioLibre: "0" })).rejects.toThrow(/mayor que cero/);
    await expect(guardarConfiguracionVentas(e.cajero, { venderSinExistencias: true })).rejects.toThrow(/permiso/);
  });

  it("el resumen muestra lo vendido con precio libre y no lo cuenta en la ganancia", async () => {
    const e = await conVarios();
    await registrarVenta(e.cajero, e.venta({ lineas: [e.lineaVarios("11900", "Pila AA")], pagos: [{ medio: "efectivo", valor: "100000" }] }));
    await registrarVenta(e.cajero, e.venta());
    const r = await resumenDelDia(e.dueno, hoyEnColombia());
    expect(r.precioLibre).toBe("11900.00");
    expect(r.ganancia).toMatchObject({ ganancia: "600.00", lineasSinCosto: "1", ventasSinCosto: "10000.00" });
  });

  it("un negocio no puede vender el Varios de otro", async () => {
    const a = await conVarios();
    const b = await escenario();
    await expect(registrarVenta(b.cajero, b.venta({ lineas: [a.lineaVarios("1000", "Pila")], pagos: [{ medio: "efectivo", valor: "100000" }] }))).rejects.toThrow(/Producto no encontrado/);
  });
});

describe("devoluciones del cajero", () => {
  const pedido = (lineaId: string, cambios: Record<string, unknown> = {}) => ({
    operacionId: randomUUID(),
    motivo: "No le sirvió",
    medio: "efectivo",
    reingresa: "on",
    [`cantidad_${lineaId}`]: "1",
    ...cambios,
  });
  const diasAtras = (dias: number) => new Date(Date.now() - dias * 86400000).toISOString();

  async function vendida(e: Awaited<ReturnType<typeof escenario>>, cambios: Record<string, unknown> = {}) {
    const entrada = e.venta(cambios);
    await registrarVenta(e.cajero, entrada);
    return { id: entrada.id, lineaId: (await obtenerVenta(e.dueno, entrada.id))!.lineas[0].id };
  }

  it("por defecto el cajero no puede devolver", async () => {
    const e = await escenario();
    const v = await vendida(e);
    await expect(devolverVenta(e.cajero, v.id, pedido(v.lineaId))).rejects.toThrow(/permiso/);
    expect(await reglasDevolucion(e.cajero, v.id)).toMatchObject({ puede: false });
  });

  it("si el negocio lo permite, devuelve y queda por revisar con su nombre", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { cajeroDevuelve: true });
    const v = await vendida(e);
    expect(await reglasDevolucion(e.cajero, v.id)).toEqual({ puede: true, limites: { plazo: "ventas de los últimos 30 días", tope: null } });
    expect(await devolverVenta(e.cajero, v.id, pedido(v.lineaId))).toMatchObject({ estado: "aplicada", total: "1190.00" });
    expect(Number(await existencia(e))).toBe(9);
    const detalle = (await obtenerVenta(e.dueno, v.id))!;
    expect(detalle.revisiones[0].motivo).toMatch(/^Devolución DC1-\d+ por \$ 1\.190 hecha por Dueño: No le sirvió$/);
    await marcarRevisada(e.dueno, v.id);
    expect((await obtenerVenta(e.dueno, v.id))!.revisiones.every((r) => r.revisada_en)).toBe(true);
  });

  it("anular sigue siendo solo del dueño y del administrador", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { cajeroDevuelve: true });
    const v = await vendida(e);
    await expect(anularVenta(e.cajero, v.id, { operacionId: randomUUID(), motivo: "Prueba", medio: "efectivo" })).rejects.toThrow(/permiso/);
  });

  it("respeta el plazo, contado en días de Colombia", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { cajeroDevuelve: true, plazoDevolucionCajeroDias: "30" });
    const vieja = await vendida(e, { origen: "sin_conexion", vendidaEn: diasAtras(40) });
    await expect(devolverVenta(e.cajero, vieja.id, pedido(vieja.lineaId))).rejects.toThrow(/últimos 30 días/);
    expect(await reglasDevolucion(e.cajero, vieja.id)).toMatchObject({ puede: false, motivo: expect.stringMatching(/últimos 30 días/) });
    // El dueño no tiene plazo.
    expect((await devolverVenta(e.dueno, vieja.id, pedido(vieja.lineaId))).estado).toBe("aplicada");

    await guardarConfiguracionVentas(e.dueno, { plazoDevolucionCajeroDias: "0" });
    const ayer = await vendida(e, { origen: "sin_conexion", vendidaEn: diasAtras(1.5) });
    await expect(devolverVenta(e.cajero, ayer.id, pedido(ayer.lineaId))).rejects.toThrow(/ventas de hoy/);
    const hoy = await vendida(e);
    expect((await devolverVenta(e.cajero, hoy.id, pedido(hoy.lineaId))).estado).toBe("aplicada");
  });

  it("respeta el valor máximo, y sin revisión configurada no la deja", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { cajeroDevuelve: true, topeDevolucionCajero: "1000", revisarDevolucionesCajero: false });
    const v = await vendida(e);
    await expect(devolverVenta(e.cajero, v.id, pedido(v.lineaId))).rejects.toThrow(/hasta \$ 1\.000/);
    await guardarConfiguracionVentas(e.dueno, { topeDevolucionCajero: "1190" });
    expect((await devolverVenta(e.cajero, v.id, pedido(v.lineaId))).estado).toBe("aplicada");
    expect((await obtenerVenta(e.dueno, v.id))!.revisiones).toHaveLength(0);
  });

  it("un reintento del cajero no duplica la devolución ni la revisión", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { cajeroDevuelve: true });
    const v = await vendida(e);
    const mismo = pedido(v.lineaId);
    const [a, b] = await Promise.all([devolverVenta(e.cajero, v.id, mismo), devolverVenta(e.cajero, v.id, mismo)]);
    expect([a.estado, b.estado].sort()).toEqual(["aplicada", "repetida"]);
    const detalle = (await obtenerVenta(e.dueno, v.id))!;
    expect(detalle.devoluciones).toHaveLength(1);
    expect(detalle.revisiones).toHaveLength(1);
  });

  it("el bodeguero sigue sin poder devolver, y el plazo se valida", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { cajeroDevuelve: true });
    const v = await vendida(e);
    await expect(devolverVenta(actorDe(e.tenantId, e.duenoId, "bodeguero"), v.id, pedido(v.lineaId))).rejects.toThrow(/permiso/);
    await expect(guardarConfiguracionVentas(e.dueno, { plazoDevolucionCajeroDias: "abc" })).rejects.toThrow(/plazo/);
    await expect(guardarConfiguracionVentas(e.dueno, { plazoDevolucionCajeroDias: "4000" })).rejects.toThrow(/plazo/);
    await expect(guardarConfiguracionVentas(e.dueno, { topeDevolucionCajero: "0" })).rejects.toThrow(/mayor que cero/);
  });

  it("un cajero de otro negocio no alcanza las ventas de este", async () => {
    const a = await escenario();
    const b = await escenario();
    await guardarConfiguracionVentas(b.dueno, { cajeroDevuelve: true });
    const v = await vendida(a);
    await expect(devolverVenta(b.cajero, v.id, pedido(v.lineaId))).rejects.toThrow(/no encontrada/);
  });
});

describe("cambio de producto", () => {
  // La venta original: 2 Galletas por 2380, pagadas con 5000 en efectivo y 2620 de cambio.
  async function conVenta() {
    const e = await escenario();
    const impuestos = await listarImpuestos(e.dueno);
    const { bodegas } = await obtenerEstructura({ tenantId: e.tenantId });
    const cargador = await crearProducto(e.dueno, {
      nombre: "Cargador",
      categoriaId: "",
      impuestoId: impuestos.find((i) => i.nombre === "IVA 19%")!.id,
      unidad: "unidad",
      controlaInventario: "on",
      nombreVariante: "",
      sku: "",
      codigoBarras: "",
      precio: "5000",
      costo: "3000",
      stockMinimo: "",
    });
    await registrarAjuste(e.dueno, { operacionId: randomUUID(), bodegaId: bodegas[0].id, varianteId: cargador!.varianteId, direccion: "entrada", cantidad: "5", motivo: "Inicial" });
    const original = e.venta();
    await registrarVenta(e.cajero, original);
    const lineaId = (await obtenerVenta(e.dueno, original.id))!.lineas[0].id;
    const varios = (await obtenerDatosCaja(e.cajero)).catalogo.find((p) => p.precio_libre)!;
    const lleva = {
      cargador: [{ varianteId: cargador!.varianteId, cantidad: "1", precio: "5000", descuento: "0", tasa: "19" }],
      varios: (precio: string) => [{ varianteId: varios.variante_id, cantidad: "1", precio, descuento: "0", tasa: "19", nota: "Pila" }],
    };
    const cambio = (cantidad: string, lineas: unknown[], pagos: unknown[] = [], extra: Record<string, unknown> = {}) => ({
      operacionId: randomUUID(),
      ventaId: original.id,
      motivo: "No le sirvió",
      reingresa: true,
      devolver: [{ lineaId, cantidad }],
      venta: e.venta({ numero: null, lineas, pagos }),
      ...extra,
    });
    const existenciaDe = async (varianteId: string) => (await listarCatalogo(e.dueno)).filas.find((f) => f.variante_id === varianteId)!.existencia;
    return { ...e, original, lineaId, cargador: cargador!.varianteId, lleva, cambio, existenciaDe };
  }
  const efectivoEsperado = async (e: { tenantId: string; turnoId: string }) =>
    (await conTenant(e.tenantId, (tx) => resumirTurno(tx, e.turnoId))).esperado;

  it("el cliente lleva algo más caro y paga solo la diferencia", async () => {
    const e = await conVenta();
    const r = await cambiarProductos(e.dueno, e.cambio("1", e.lleva.cargador, [{ medio: "efectivo", valor: "3810" }]));
    expect(r).toMatchObject({ estado: "aplicada", devolucion: { total: "1190.00" }, cambio: "0.00" });
    const nueva = (await obtenerVenta(e.dueno, r.ventaId))!;
    expect(nueva.total).toBe("5000.00");
    expect(nueva.pagos).toEqual([{ medio: "cambio", valor: "1190.00" }, { medio: "efectivo", valor: "3810.00" }]);
    expect(nueva.cambio_de_recibo).toBe(`C1-${(await obtenerVenta(e.dueno, e.original.id))!.numero}`);
    const original = (await obtenerVenta(e.dueno, e.original.id))!;
    expect(original.devoluciones[0]).toMatchObject({ medio_reembolso: "cambio", motivo: "Cambio: No le sirvió", venta_cambio: r.ventaId });
    expect(Number(await e.existenciaDe(e.varianteId))).toBe(9);
    expect(Number(await e.existenciaDe(e.cargador))).toBe(4);
    // 50000 de base + 5000 - 2620 de la venta original + 3810 de la diferencia.
    expect(await efectivoEsperado(e)).toBe("56190.00");
  });

  it("el cliente lleva algo más barato y recibe el sobrante en efectivo", async () => {
    const e = await conVenta();
    const r = await cambiarProductos(e.dueno, e.cambio("2", e.lleva.varios("1000")));
    expect(r).toMatchObject({ estado: "aplicada", devolucion: { total: "2380.00" }, cambio: "1380.00" });
    expect(await efectivoEsperado(e)).toBe("51000.00");
    const resumen = await resumenDelDia(e.dueno, hoyEnColombia());
    expect(resumen.medios.map((m) => m.medio)).toEqual(["efectivo"]);
    expect(resumen.total).toMatchObject({ vendido: "3380.00", devuelto: "2380.00", neto: "1000.00" });
  });

  it("si el negocio no devuelve dinero en cambios, no aplica nada", async () => {
    const e = await conVenta();
    await guardarConfiguracionVentas(e.dueno, { cambioDevuelveDinero: false });
    await expect(cambiarProductos(e.dueno, e.cambio("2", e.lleva.varios("1000")))).rejects.toThrow(/al menos lo devuelto/);
    expect((await obtenerVenta(e.dueno, e.original.id))!.devoluciones).toHaveLength(0);
    expect(Number(await e.existenciaDe(e.varianteId))).toBe(8);
    expect((await cambiarProductos(e.dueno, e.cambio("1", e.lleva.cargador, [{ medio: "tarjeta", valor: "3810" }]))).estado).toBe("aplicada");
  });

  it("no cobra de más cuando el saldo cubre la venta, y exige cubrir la diferencia", async () => {
    const e = await conVenta();
    await expect(cambiarProductos(e.dueno, e.cambio("2", e.lleva.varios("1000"), [{ medio: "efectivo", valor: "500" }]))).rejects.toThrow(/nada por pagar/);
    await expect(cambiarProductos(e.dueno, e.cambio("1", e.lleva.cargador, [{ medio: "efectivo", valor: "100" }]))).rejects.toThrow(/no alcanza/);
    await expect(cambiarProductos(e.dueno, e.cambio("1", e.lleva.cargador, [{ medio: "tarjeta", valor: "5000" }]))).rejects.toThrow(/solo se puede dar en efectivo/);
    expect((await obtenerVenta(e.dueno, e.original.id))!.devoluciones).toHaveLength(0);
  });

  it("un reintento no duplica la devolución ni la venta", async () => {
    const e = await conVenta();
    const pedido = e.cambio("1", e.lleva.cargador, [{ medio: "efectivo", valor: "3810" }]);
    const [a, b] = await Promise.all([cambiarProductos(e.dueno, pedido), cambiarProductos(e.dueno, pedido)]);
    expect([a.estado, b.estado].sort()).toEqual(["aplicada", "repetida"]);
    expect(a.ventaId).toBe(b.ventaId);
    expect((await obtenerVenta(e.dueno, e.original.id))!.devoluciones).toHaveLength(1);
    expect((await listarVentas(e.dueno)).filas).toHaveLength(2);
    expect(Number(await e.existenciaDe(e.cargador))).toBe(4);
  });

  it("si la venta nueva no se puede registrar, la devolución tampoco queda", async () => {
    const e = await conVenta();
    // El identificador de la venta original ya existe.
    const pedido = e.cambio("1", e.lleva.cargador, [{ medio: "efectivo", valor: "3810" }]);
    await expect(cambiarProductos(e.dueno, { ...pedido, venta: { ...pedido.venta, id: e.original.id } })).rejects.toThrow(/inténtalo de nuevo/);
    // Un producto de otro negocio.
    const otro = await conVenta();
    await expect(cambiarProductos(e.dueno, e.cambio("1", otro.lleva.cargador, [{ medio: "efectivo", valor: "3810" }]))).rejects.toThrow(/Producto no encontrado/);
    expect((await obtenerVenta(e.dueno, e.original.id))!.devoluciones).toHaveLength(0);
    expect(Number(await e.existenciaDe(e.varianteId))).toBe(8);
  });

  it("el saldo a favor no se puede usar fuera de un cambio, ni sin conexión", async () => {
    const e = await conVenta();
    await expect(registrarVenta(e.cajero, e.venta({ pagos: [{ medio: "cambio", valor: "2380" }] }))).rejects.toThrow(/Medio de pago no válido/);
    const pedido = e.cambio("1", e.lleva.cargador, [{ medio: "efectivo", valor: "3810" }]);
    await expect(cambiarProductos(e.dueno, { ...pedido, venta: { ...pedido.venta, origen: "sin_conexion" } })).rejects.toThrow(/conexión/);
  });

  it("el cajero cambia solo si puede devolver, y su tope se mide en el dinero que sale", async () => {
    const e = await conVenta();
    await expect(cambiarProductos(e.cajero, e.cambio("1", e.lleva.cargador, [{ medio: "efectivo", valor: "3810" }]))).rejects.toThrow(/permiso/);
    expect(await datosCambio(e.cajero, e.original.id)).toBeNull();
    await guardarConfiguracionVentas(e.dueno, { cajeroDevuelve: true, topeDevolucionCajero: "500" });
    expect((await datosCambio(e.cajero, e.original.id))!.lineas).toHaveLength(1);
    // Devuelve 1190, más que el tope, pero no sale dinero.
    expect((await cambiarProductos(e.cajero, e.cambio("1", e.lleva.cargador, [{ medio: "efectivo", valor: "3810" }]))).estado).toBe("aplicada");
    // Saldo 1190 y lleva 500: salen 690 en efectivo, más que el tope.
    await expect(cambiarProductos(e.cajero, e.cambio("1", e.lleva.varios("500")))).rejects.toThrow(/hasta \$ 500 en dinero/);
  });

  it("se puede apagar, y un negocio no cambia ventas de otro", async () => {
    const a = await conVenta();
    const b = await conVenta();
    await expect(cambiarProductos(b.dueno, { ...b.cambio("1", b.lleva.cargador, [{ medio: "efectivo", valor: "3810" }]), ventaId: a.original.id })).rejects.toThrow(/no encontrada/);
    expect(await datosCambio(b.dueno, a.original.id)).toBeNull();
    await guardarConfiguracionVentas(a.dueno, { permitirCambios: false });
    await expect(cambiarProductos(a.dueno, a.cambio("1", a.lleva.cargador, [{ medio: "efectivo", valor: "3810" }]))).rejects.toThrow(/no tiene activos/);
    expect(await datosCambio(a.dueno, a.original.id)).toBeNull();
  });
});

describe("medios de pago y cierre configurables", () => {
  it("el cierre cuenta solo los medios activos, y el efectivo siempre", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { mediosPago: ["tarjeta"] });
    expect((await obtenerConfiguracionVentas(e.dueno)).medios_pago).toEqual(["efectivo", "tarjeta"]);
    expect((await obtenerDatosCaja(e.cajero)).ajustes.medios).toEqual(["efectivo", "tarjeta"]);
    await expect(cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "50000" })).rejects.toThrow(/datáfono/);
    const r = await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "50000", tarjeta: "0", transferencia: "999" });
    expect(r.conteos.map((c) => c.medio)).toEqual(["efectivo", "tarjeta"]);
  });

  it("no se puede quitar el efectivo ni agregar un medio que no existe", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { mediosPago: [] });
    expect((await obtenerConfiguracionVentas(e.dueno)).medios_pago).toEqual(["efectivo"]);
    await expect(guardarConfiguracionVentas(e.dueno, { mediosPago: ["bitcoin"] })).rejects.toThrow(/no válido/);
    await expect(conTenant(e.tenantId, (tx) => tx.query("update tenants set medios_pago = array['tarjeta'] where id = $1", [e.tenantId]))).rejects.toThrow(
      /check/,
    );
  });

  it("un medio apagado no se puede cobrar en línea; sin conexión queda por revisar", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { mediosPago: ["tarjeta"] });
    const transferencia = [{ medio: "transferencia", valor: "2380" }];
    await expect(registrarVenta(e.cajero, e.venta({ pagos: transferencia }))).rejects.toThrow(/no recibe pagos con Transferencia/);
    const r = await registrarVenta(e.cajero, e.venta({ origen: "sin_conexion", pagos: transferencia }));
    expect(r.estado).toBe("aplicada");
    expect(r.revision[0]).toMatch(/no recibe pagos con Transferencia/);
  });

  it("no devuelve dinero por un medio apagado", async () => {
    const e = await escenario();
    const entrada = e.venta();
    await registrarVenta(e.cajero, entrada);
    await guardarConfiguracionVentas(e.dueno, { mediosPago: ["tarjeta"] });
    await expect(anularVenta(e.dueno, entrada.id, { operacionId: randomUUID(), motivo: "Prueba", medio: "otro" })).rejects.toThrow(/no devuelve dinero por Otro/);
    expect(await mediosActivos(e.cajero)).toEqual(["efectivo", "tarjeta"]);
  });

  it("con el cierre a ciegas no se ve lo esperado; sin él, sí, solo con la caja abierta", async () => {
    const e = await escenario();
    await registrarVenta(e.cajero, e.venta({ pagos: [{ medio: "tarjeta", valor: "2380" }] }));
    expect(await esperadoDelTurno(e.cajero, e.turnoId)).toBeNull();
    await guardarConfiguracionVentas(e.dueno, { cierreACiegas: false, mediosPago: ["tarjeta"] });
    expect(await esperadoDelTurno(e.cajero, e.turnoId)).toEqual([
      { medio: "efectivo", esperado: "50000.00" },
      { medio: "tarjeta", esperado: "2380.00" },
    ]);
    await cerrarTurno(e.cajero, { turnoId: e.turnoId, contado: "50000", tarjeta: "2380" });
    expect(await esperadoDelTurno(e.cajero, e.turnoId)).toBeNull();
    const otro = await escenario();
    expect(await esperadoDelTurno(otro.cajero, e.turnoId)).toBeNull();
  });
});

describe("descuentos configurables", () => {
  // 2 Galletas de 1190: 2380 antes de descuentos.
  const conDescuento = (e: Awaited<ReturnType<typeof escenario>>, descuento: string, cambios: Record<string, unknown> = {}) =>
    e.venta({ lineas: [{ varianteId: e.varianteId, cantidad: "2", precio: "1190", descuento, tasa: "19" }], motivoDescuento: "Cliente frecuente", ...cambios });

  it("el cajero descuenta si el negocio lo permite, hasta su porcentaje exacto", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { cajeroDescuenta: true, descuentoMaximoCajero: "10" });
    expect((await registrarVenta(e.cajero, conDescuento(e, "238"))).estado).toBe("aplicada");
    await expect(registrarVenta(e.cajero, conDescuento(e, "238.01"))).rejects.toThrow(/supera el 10% que puede dar el cajero/);
    const sinConexion = await registrarVenta(e.cajero, conDescuento(e, "500", { origen: "sin_conexion" }));
    expect(sinConexion.revision[0]).toMatch(/supera el 10%/);
  });

  it("el tope no aplica al dueño, y sin tope el cajero descuenta lo que quiera", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { cajeroDescuenta: true, descuentoMaximoCajero: "5" });
    expect((await registrarVenta(e.dueno, conDescuento(e, "1000"))).estado).toBe("aplicada");
    await guardarConfiguracionVentas(e.dueno, { descuentoMaximoCajero: "" });
    expect((await obtenerConfiguracionVentas(e.dueno)).descuento_maximo_cajero).toBeNull();
    expect((await registrarVenta(e.cajero, conDescuento(e, "1000"))).estado).toBe("aplicada");
  });

  it("el motivo puede dejar de ser obligatorio", async () => {
    const e = await escenario();
    await expect(registrarVenta(e.dueno, conDescuento(e, "100", { motivoDescuento: "" }))).rejects.toThrow(/motivo/);
    await guardarConfiguracionVentas(e.dueno, { motivoDescuentoObligatorio: false });
    expect((await registrarVenta(e.dueno, conDescuento(e, "100", { motivoDescuento: "" }))).estado).toBe("aplicada");
  });

  it("los datos de la caja traen las reglas de descuento, y el porcentaje se valida", async () => {
    const e = await escenario();
    await guardarConfiguracionVentas(e.dueno, { cajeroDescuenta: true, descuentoMaximoCajero: "12,5" });
    expect((await obtenerDatosCaja(e.cajero)).ajustes).toMatchObject({ cajeroDescuenta: true, descuentoMaximoCajero: "12.50", motivoDescuentoObligatorio: true });
    for (const malo of ["0", "101", "abc", "10.123"]) {
      await expect(guardarConfiguracionVentas(e.dueno, { descuentoMaximoCajero: malo })).rejects.toThrow(/porcentaje/);
    }
  });

  it("el porcentaje se compara sin redondeos", () => {
    expect(superaPorcentaje("238.00", "2380.00", "10.00")).toBe(false);
    expect(superaPorcentaje("238.01", "2380.00", "10.00")).toBe(true);
    expect(superaPorcentaje("0.01", "0.03", "33.33")).toBe(true);
    expect(textoPorcentaje("12.50")).toBe("12,5");
    expect(textoPorcentaje("100.00")).toBe("100");
  });
});

describe("zona horaria del negocio", () => {
  it("viene en Colombia, viaja en la sesión y solo acepta zonas reales", async () => {
    const e = await escenario();
    expect((await obtenerConfiguracionVentas(e.dueno)).zona_horaria).toBe("America/Bogota");
    expect((await contextoDe(e.slug, e.email)).negocio.zonaHoraria).toBe("America/Bogota");
    await guardarConfiguracionVentas(e.dueno, { zonaHoraria: "America/Mexico_City" });
    expect((await obtenerDatosCaja(e.cajero)).ajustes.zonaHoraria).toBe("America/Mexico_City");
    await expect(guardarConfiguracionVentas(e.dueno, { zonaHoraria: "Marte/Base" })).rejects.toThrow(/Zona horaria no válida/);
    await expect(conTenant(e.tenantId, (tx) => tx.query("update tenants set zona_horaria = 'Marte/Base' where id = $1", [e.tenantId]))).rejects.toThrow(
      /no válida/,
    );
  });

  it("el día del resumen se cuenta en la zona del negocio", async () => {
    const e = await escenario();
    // 04:30 UTC: en Bogotá todavía es el 9 de marzo; en Madrid ya es el 10.
    await registrarVenta(e.cajero, e.venta({ origen: "sin_conexion", vendidaEn: "2026-03-10T04:30:00Z" }));
    expect((await resumenDelDia(e.dueno, "2026-03-09")).total.ventas).toBe("1");
    expect((await resumenDelDia(e.dueno, "2026-03-10")).total.ventas).toBe("0");
    await guardarConfiguracionVentas(e.dueno, { zonaHoraria: "Europe/Madrid" });
    const madrid = await resumenDelDia(e.dueno, "2026-03-10");
    expect(madrid).toMatchObject({ zona: "Europe/Madrid", total: { ventas: "1" } });
    expect((await resumenDelDia(e.dueno, "2026-03-09")).total.ventas).toBe("0");
  });

  it("las fechas se muestran en la zona pedida, no en la del servidor", () => {
    const instante = "2026-03-10T04:30:00Z";
    expect(formatearFechaHora(instante, "America/Bogota")).toMatch(/^9\/3\/2026/);
    expect(formatearFechaHora(instante, "Europe/Madrid")).toMatch(/^10\/3\/2026/);
    expect(hoyEn("America/Bogota", new Date(instante))).toBe("2026-03-09");
    expect(hoyEn("Asia/Tokyo", new Date(instante))).toBe("2026-03-10");
  });
});

describe("existencias en la caja", () => {
  it("los datos de caja traen la existencia y bajan con cada venta", async () => {
    const e = await escenario();
    const antes = await obtenerDatosCaja(e.cajero);
    expect(Number(antes.catalogo[0].existencia)).toBe(10);
    expect(antes.catalogo[0].controla_inventario).toBe(true);
    await registrarVenta(e.cajero, e.venta());
    expect(Number((await obtenerDatosCaja(e.cajero)).catalogo[0].existencia)).toBe(8);
  });
});

describe("restablecer contraseñas dentro del negocio", () => {
  const usuarioNuevo = async (e: Awaited<ReturnType<typeof escenario>>, rol: string) => {
    const email = `${rol}-${randomUUID().slice(0, 8)}@prueba.prueba`;
    const id = await crearUsuario(e.dueno, { nombre: rol, email, contrasena: CONTRASENA, rol });
    return { id, email };
  };

  it("obliga a cambiarla, cierra sus sesiones y no la deja en la auditoría", async () => {
    const e = await escenario();
    const u = await usuarioNuevo(e, "cajero");
    const { token } = await contextoDe(e.slug, u.email);
    const temporal = await restablecerContrasena(e.dueno, u.id);

    expect(await validarSesion(token)).toBeNull();
    expect(await iniciarSesion({ slug: e.slug, email: u.email, contrasena: CONTRASENA })).toBeNull();
    const sesion = await iniciarSesion({ slug: e.slug, email: u.email, contrasena: temporal });
    expect((await validarSesion(sesion!.token))!.usuario.debeCambiarContrasena).toBe(true);
    const { rows } = await conTenant(e.tenantId, (tx) => tx.query("select detalle::text from auditoria where entidad_id = $1", [u.id]));
    expect(JSON.stringify(rows)).not.toContain(temporal);
  });

  it("respeta la jerarquía y no aplica a la propia cuenta", async () => {
    const e = await escenario();
    const admin = await usuarioNuevo(e, "administrador");
    const otro = await usuarioNuevo(e, "administrador");
    const comoAdmin = actorDe(e.tenantId, admin.id, "administrador");
    await expect(restablecerContrasena(comoAdmin, e.duenoId)).rejects.toThrow(/permiso/);
    await expect(restablecerContrasena(comoAdmin, otro.id)).rejects.toThrow(/permiso/);
    await expect(restablecerContrasena(e.dueno, e.duenoId)).rejects.toThrow(/propia/);
    await expect(restablecerContrasena(actorDe(e.tenantId, admin.id, "cajero"), otro.id)).rejects.toThrow(/permiso/);
  });

  it("no alcanza a usuarios de otro negocio", async () => {
    const a = await escenario();
    const b = await escenario();
    await expect(restablecerContrasena(b.dueno, a.duenoId)).rejects.toThrow(/no encontrado/);
  });
});

describe("aislamiento e inmutabilidad", () => {
  it("un negocio no ve ni usa ventas, cajas, turnos o productos de otro", async () => {
    const a = await escenario();
    const b = await escenario();
    const entrada = a.venta();
    await registrarVenta(a.cajero, entrada);

    expect(await obtenerVenta(b.dueno, entrada.id)).toBeNull();
    expect((await listarVentas(b.dueno)).filas).toHaveLength(0);
    await expect(anularVenta(b.dueno, entrada.id, { operacionId: randomUUID(), motivo: "Ataque", medio: "efectivo" })).rejects.toThrow(/no encontrada/);
    await expect(registrarVenta(b.cajero, b.venta({ cajaId: a.cajaId }))).rejects.toThrow(/Caja no encontrada/);
    await expect(registrarVenta(b.cajero, b.venta({ turnoId: a.turnoId }))).rejects.toThrow(/Turno no encontrado/);
    await expect(
      registrarVenta(b.cajero, b.venta({ lineas: [{ varianteId: a.varianteId, cantidad: "1", precio: "1190", descuento: "0", tasa: "19" }] })),
    ).rejects.toThrow(/Producto no encontrado/);
    await expect(cerrarTurno(b.cajero, { turnoId: a.turnoId, contado: "0", tarjeta: "0", transferencia: "0", otro: "0" })).rejects.toThrow(/no encontrado/);
    await expect(pedirRango(b.cajero, { cajaId: a.cajaId, dispositivoId: randomUUID() })).rejects.toThrow(/no encontrada/);

    // El mismo identificador en otro negocio es otra venta: no revela ni toca la primera.
    const r = await registrarVenta(b.cajero, b.venta({ id: entrada.id }));
    expect(r.estado).toBe("aplicada");
    expect((await obtenerVenta(a.dueno, entrada.id))!.lineas[0].descripcion).toBe("Galletas");
  });

  it("la base de datos impide editar o borrar ventas, pagos y devoluciones", async () => {
    const e = await escenario();
    await registrarVenta(e.cajero, e.venta());
    for (const consulta of [
      "update ventas set total = 1",
      "delete from ventas",
      "update venta_lineas set precio = 1",
      "delete from venta_lineas",
      "update pagos_venta set valor = 1",
      "delete from pagos_venta",
      "update devoluciones set total = 1",
      "update movimientos_inventario set cantidad = 1",
    ]) {
      await expect(conTenant(e.tenantId, (tx) => tx.query(consulta))).rejects.toThrow(/permission denied/);
    }
  });
});

describe("redondeo de productos por peso", () => {
  const linea = (cantidad: string, precio: string, tasa = "0", descuento = "0") => ({ cantidad, precio, descuento, tasa });

  it("baja la línea fraccionada al múltiplo, a favor del cliente", () => {
    expect(calcularLinea(linea("0.333", "18900")).total).toBe("6293.70");
    expect(calcularLinea(linea("0.333", "18900"), 1).total).toBe("6293.00");
    expect(calcularLinea(linea("0.333", "18900"), 50).total).toBe("6250.00");
    expect(calcularLinea(linea("0.333", "18900"), 100).total).toBe("6200.00");
    expect(calcularLinea(linea("0.750", "18900"), 50).total).toBe("14150.00");
    expect(calcularLinea(linea("1.235", "4000"), 50).total).toBe("4900.00");
  });

  it("no toca las cantidades enteras ni un peso que quedaría en cero", () => {
    expect(esFraccionada("3")).toBe(false);
    expect(esFraccionada("3.000")).toBe(false);
    expect(esFraccionada("0.750")).toBe(true);
    expect(calcularLinea(linea("3", "2990"), 50).total).toBe("8970.00");
    expect(calcularLinea(linea("0.002", "18900"), 50).total).toBe("37.80");
  });

  it("separa el IVA del valor redondeado y descuenta después de redondear", () => {
    // 0,5 × 1.190 = 595 → 550; 550 / 1,19 = 462,18.
    expect(calcularLinea(linea("0.500", "1190", "19"), 50)).toMatchObject({ total: "550.00", base: "462.18", impuesto: "87.82" });
    expect(calcularLinea(linea("0.750", "18900", "0", "150"), 50)).toMatchObject({ bruto: "14150.00", total: "14000.00" });
    expect(calcularVenta([linea("0.333", "18900")], [{ medio: "efectivo", valor: "6300" }], undefined, 50)).toMatchObject({ total: "6250.00", cambio: "50.00" });
  });

  it("devuelve por partes en múltiplos y lo último completa exactamente lo vendido", () => {
    const vendida = { cantidad: "0.750", total: "14150.00", impuesto: "0.00" };
    const primera = calcularDevolucionLinea(vendida, { cantidad: "0", total: "0", impuesto: "0" }, "0.250", 50);
    expect(primera.total).toBe("4700.00"); // 14.150 / 3 = 4.716,67 → 4.700
    const segunda = calcularDevolucionLinea(vendida, { cantidad: "0.250", total: primera.total, impuesto: "0" }, "0.250", 50);
    expect(segunda.total).toBe("4750.00"); // acumulado 9.433,33 → 9.450
    const ultima = calcularDevolucionLinea(vendida, { cantidad: "0.500", total: "9450.00", impuesto: "0" }, "0.250", 50);
    expect(ultima.total).toBe("4700.00");
    expect(sumarDinero([primera.total, segunda.total, ultima.total])).toBe("14150.00");
    expect(calcularDevolucionLinea(vendida, { cantidad: "0", total: "0", impuesto: "0" }, "0.250").total).toBe("4716.67");
  });

  it("el dueño lo configura, viaja a la caja, queda en la auditoría y el cajero no puede cambiarlo", async () => {
    const e = await escenario();
    expect((await obtenerConfiguracionVentas(e.dueno)).redondeo_fraccion).toBe(50);
    expect((await obtenerDatosCaja(e.cajero)).ajustes.redondeoFraccion).toBe(50);
    await guardarConfiguracionVentas(e.dueno, { redondeoFraccion: "100" });
    expect((await obtenerDatosCaja(e.cajero)).ajustes.redondeoFraccion).toBe(100);
    await guardarConfiguracionVentas(e.dueno, { redondeoFraccion: "0" });
    expect((await obtenerConfiguracionVentas(e.dueno)).redondeo_fraccion).toBe(0);
    await expect(guardarConfiguracionVentas(e.dueno, { redondeoFraccion: "7" })).rejects.toThrow(/redondeo de la lista/);
    await expect(guardarConfiguracionVentas(e.cajero, { redondeoFraccion: "50" })).rejects.toThrow();
    await expect(conTenant(e.tenantId, (tx) => tx.query("update tenants set redondeo_fraccion = 7 where id = $1", [e.tenantId]))).rejects.toThrow(/check/);
    const { rows } = await conTenant(e.tenantId, (tx) =>
      tx.query("select detalle->>'redondeo_fraccion' as r from auditoria where accion = 'ventas.configuradas' order by creado_en"),
    );
    expect(rows.map((f) => f.r)).toEqual(["100", "0"]);
  });

  const fraccionada = (e: Awaited<ReturnType<typeof escenario>>, cambios: Record<string, unknown> = {}) =>
    e.venta({ lineas: [{ varianteId: e.varianteId, cantidad: "0.500", precio: "1190", descuento: "0", tasa: "19" }], ...cambios });

  it("en línea aplica el redondeo del negocio, $ 50 por defecto, y lo guarda en la venta", async () => {
    const e = await escenario();
    const entrada = fraccionada(e, { redondeo: 50, pagos: [{ medio: "efectivo", valor: "1000" }] });
    expect(await registrarVenta(e.cajero, entrada)).toMatchObject({ estado: "aplicada", revision: [] });
    const v = (await obtenerVenta(e.dueno, entrada.id))!;
    expect(v.total).toBe("550.00");
    const { rows } = await conTenant(e.tenantId, (tx) => tx.query("select redondeo_fraccion, cambio from ventas where id = $1", [entrada.id]));
    expect(rows[0]).toMatchObject({ redondeo_fraccion: 50, cambio: "450.00" });
  });

  it("en línea rechaza una caja con otro redondeo, pero solo si la venta tiene productos por peso", async () => {
    const e = await escenario();
    await expect(registrarVenta(e.cajero, fraccionada(e, { redondeo: 0 }))).rejects.toThrow(/redondeo cambió/);
    expect(await registrarVenta(e.cajero, e.venta({ redondeo: 0 }))).toMatchObject({ estado: "aplicada" });
  });

  it("sin conexión respeta el redondeo con que se cobró y deja la venta por revisar", async () => {
    const e = await escenario();
    const entrada = fraccionada(e, { origen: "sin_conexion", redondeo: 0 });
    const r = await registrarVenta(e.cajero, entrada);
    expect(r.revision.join(" ")).toMatch(/sin redondeo .* a \$ 50/);
    expect((await obtenerVenta(e.dueno, entrada.id))!.total).toBe("595.00");
  });

  it("la devolución usa el redondeo de la venta aunque el negocio lo cambie después, y no toca otro negocio", async () => {
    const e = await escenario();
    const otro = await escenario();
    const entrada = e.venta({ redondeo: 50, lineas: [{ varianteId: e.varianteId, cantidad: "0.750", precio: "1190", descuento: "0", tasa: "19" }] });
    await registrarVenta(e.cajero, entrada); // 0,75 × 1.190 = 892,50 → 850
    await conAdmin((tx) => tx.query("update tenants set redondeo_fraccion = 0 where id = $1", [e.tenantId]));
    const lineaId = (await obtenerVenta(e.dueno, entrada.id))!.lineas[0].id;
    const r = await devolverVenta(e.dueno, entrada.id, { operacionId: randomUUID(), motivo: "Prueba", medio: "efectivo", [`cantidad_${lineaId}`]: "0,250" });
    expect(r).toMatchObject({ estado: "aplicada", total: "300.00" }); // 850 / 3 = 283,33 → 300
    await conAdmin((tx) => tx.query("update tenants set permitir_cambios = true where id = $1", [e.tenantId]));
    expect((await datosCambio(e.dueno, entrada.id))!.redondeo).toBe(50);
    const { rows } = await conTenant(otro.tenantId, (tx) => tx.query("select redondeo_fraccion from tenants"));
    expect(rows).toEqual([{ redondeo_fraccion: 50 }]);
  });
});

