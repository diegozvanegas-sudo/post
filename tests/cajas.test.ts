import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { cerrarPool, conTenant } from "@/server/db/pool";
import { ErrorNegocio, ErrorPermiso } from "@/server/errores";
import { abrirTurno, cerrarTurno, listarCajas, obtenerDatosCaja, pedirRango } from "@/server/negocio/caja";
import { cambiarActivoCaja, crearCaja, listarCajasGestion, renombrarCaja } from "@/server/negocio/cajas";
import { crearProducto, listarImpuestos } from "@/server/negocio/catalogo";
import { registrarVenta } from "@/server/negocio/ventas";
import { actorDe, negocioDePrueba } from "./ayudas";

afterAll(cerrarPool);

async function escenario() {
  const n = await negocioDePrueba();
  const dueno = actorDe(n.tenantId, n.duenoId, "dueno");
  const administrador = actorDe(n.tenantId, n.duenoId, "administrador");
  const cajero = actorDe(n.tenantId, n.duenoId, "cajero");
  return { ...n, dueno, administrador, cajero };
}

const auditorias = (tenantId: string, accion: string) =>
  conTenant(tenantId, async (tx) => (await tx.query("select detalle from auditoria where accion = $1", [accion])).rows);

describe("cajas", () => {
  it("crea cajas con series consecutivas y las registra en la auditoría", async () => {
    const e = await escenario();
    const c2 = await crearCaja(e.dueno, { nombre: "Caja 2" });
    const c3 = await crearCaja(e.administrador, { nombre: "  Mostrador  " });
    expect([c2.serie, c3.serie]).toEqual(["C2", "C3"]);
    const { cajas } = await listarCajasGestion(e.dueno);
    expect(cajas.map((c) => c.nombre)).toEqual(["Caja 1", "Caja 2", "Mostrador"]);
    expect((await obtenerDatosCaja(e.cajero)).cajas).toHaveLength(3);
    expect(await auditorias(e.tenantId, "caja.creada")).toHaveLength(2);
  });

  it("dos cajas creadas al mismo tiempo reciben series distintas", async () => {
    const e = await escenario();
    const series = await Promise.all(["A", "B", "C", "D"].map((nombre) => crearCaja(e.dueno, { nombre }).then((c) => c.serie)));
    expect(new Set(series).size).toBe(4);
    expect(series.sort()).toEqual(["C2", "C3", "C4", "C5"]);
  });

  it("rechaza nombres vacíos, largos o repetidos sin distinguir mayúsculas", async () => {
    const e = await escenario();
    await expect(crearCaja(e.dueno, { nombre: "   " })).rejects.toThrow("Escribe el nombre");
    await expect(crearCaja(e.dueno, { nombre: "x".repeat(61) })).rejects.toThrow("60 caracteres");
    await expect(crearCaja(e.dueno, { nombre: "caja 1" })).rejects.toThrow("Ya hay una caja con ese nombre.");
    const c2 = await crearCaja(e.dueno, { nombre: "Caja 2" });
    await expect(renombrarCaja(e.dueno, c2.id, { nombre: "CAJA 1" })).rejects.toThrow("Ya hay una caja con ese nombre.");
  });

  it("renombrar no cambia la serie", async () => {
    const e = await escenario();
    const c2 = await crearCaja(e.dueno, { nombre: "Caja 2" });
    await renombrarCaja(e.dueno, c2.id, { nombre: "Caja del fondo" });
    const caja = (await listarCajasGestion(e.dueno)).cajas.find((c) => c.id === c2.id)!;
    expect(caja).toMatchObject({ nombre: "Caja del fondo", serie: "C2" });
    expect(await auditorias(e.tenantId, "caja.renombrada")).toEqual([{ detalle: { antes: "Caja 2", despues: "Caja del fondo" } }]);
  });

  it("el cajero no puede listar, crear, renombrar ni desactivar cajas", async () => {
    const e = await escenario();
    const caja1 = (await listarCajas(e.cajero))[0];
    await expect(listarCajasGestion(e.cajero)).rejects.toThrow(ErrorPermiso);
    await expect(crearCaja(e.cajero, { nombre: "Caja 2" })).rejects.toThrow(ErrorPermiso);
    await expect(renombrarCaja(e.cajero, caja1.id, { nombre: "Otra" })).rejects.toThrow(ErrorPermiso);
    await expect(cambiarActivoCaja(e.cajero, caja1.id, false)).rejects.toThrow(ErrorPermiso);
  });

  it("un negocio no ve ni modifica las cajas de otro", async () => {
    const a = await escenario();
    const b = await escenario();
    const cajaA = await crearCaja(a.dueno, { nombre: "Caja 2" });
    const sucursalA = (await listarCajasGestion(a.dueno)).sucursales[0];
    expect((await listarCajasGestion(b.dueno)).cajas.map((c) => c.id)).not.toContain(cajaA.id);
    await expect(renombrarCaja(b.dueno, cajaA.id, { nombre: "Robada" })).rejects.toThrow("Caja no encontrada.");
    await expect(cambiarActivoCaja(b.dueno, cajaA.id, false)).rejects.toThrow("Caja no encontrada.");
    await expect(crearCaja(b.dueno, { nombre: "Caja 2", sucursalId: sucursalA.id })).rejects.toThrow("Elige una sucursal.");
    expect((await listarCajasGestion(a.dueno)).cajas.find((c) => c.id === cajaA.id)!.nombre).toBe("Caja 2");
  });

  it("no desactiva una caja con turno abierto ni la última activa", async () => {
    const e = await escenario();
    const caja1 = (await listarCajas(e.cajero))[0];
    await expect(cambiarActivoCaja(e.dueno, caja1.id, false)).rejects.toThrow("Debe quedar al menos una caja activa.");
    const c2 = await crearCaja(e.dueno, { nombre: "Caja 2" });
    const turnoId = await abrirTurno(e.cajero, { cajaId: c2.id, base: "0" });
    await expect(cambiarActivoCaja(e.dueno, c2.id, false)).rejects.toThrow("Cierra el turno de esa caja antes de desactivarla.");
    await cerrarTurno(e.cajero, { turnoId, contado: "0", tarjeta: "0", transferencia: "0", otro: "0" });
    await cambiarActivoCaja(e.dueno, c2.id, false);
    await expect(cambiarActivoCaja(e.dueno, caja1.id, false)).rejects.toThrow(ErrorNegocio);
    expect(await auditorias(e.tenantId, "caja.desactivada")).toHaveLength(1);
  });

  it("una caja desactivada sale de la caja y no abre turno, pero sus ventas sin conexión se aceptan", async () => {
    const e = await escenario();
    const iva = (await listarImpuestos(e.dueno)).find((i) => i.nombre === "IVA 19%")!;
    const producto = await crearProducto(e.dueno, {
      nombre: "Galletas", categoriaId: "", impuestoId: iva.id, unidad: "unidad", nombreVariante: "", sku: "", codigoBarras: "", precio: "1190", costo: "", stockMinimo: "",
    });
    const c2 = await crearCaja(e.dueno, { nombre: "Caja 2" });
    const turnoId = await abrirTurno(e.cajero, { cajaId: c2.id, base: "0" });
    const dispositivoId = randomUUID();
    const rango = await pedirRango(e.cajero, { cajaId: c2.id, dispositivoId });
    await cerrarTurno(e.cajero, { turnoId, contado: "0", tarjeta: "0", transferencia: "0", otro: "0" });
    await cambiarActivoCaja(e.dueno, c2.id, false);

    expect((await obtenerDatosCaja(e.cajero)).cajas.map((c) => c.id)).not.toContain(c2.id);
    await expect(abrirTurno(e.cajero, { cajaId: c2.id, base: "0" })).rejects.toThrow("Caja no encontrada.");

    const r = await registrarVenta(e.cajero, {
      id: randomUUID(), dispositivoId, cajaId: c2.id, turnoId, numero: rango.siguiente, origen: "sin_conexion",
      vendidaEn: new Date().toISOString(), motivoDescuento: "",
      lineas: [{ varianteId: producto!.varianteId, cantidad: "1", precio: "1190", descuento: "0", tasa: "19" }],
      pagos: [{ medio: "efectivo", valor: "1190" }],
    });
    expect(r.estado).toBe("aplicada");
    expect(r.revision.length).toBeGreaterThan(0);

    await cambiarActivoCaja(e.dueno, c2.id, true);
    expect((await obtenerDatosCaja(e.cajero)).cajas.map((c) => c.id)).toContain(c2.id);
    expect(await auditorias(e.tenantId, "caja.activada")).toHaveLength(1);
  });
});
