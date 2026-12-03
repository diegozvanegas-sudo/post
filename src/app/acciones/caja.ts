"use server";

import { redirect } from "next/navigation";
import { funcionActiva } from "@/lib/funciones";
import { exigirContexto } from "@/server/auth/contexto";
import { abrirTurno, cerrarTurno, registrarMovimientoCaja } from "@/server/negocio/caja";
import { anularVenta, devolverVenta, guardarConfiguracionVentas, marcarRevisada } from "@/server/negocio/ventas";
import { ejecutar, type EstadoFormulario } from "./formulario";

const datos = (formulario: FormData) => Object.fromEntries(formulario) as Record<string, unknown>;

// Las pantallas ya lo exigen; aquí se repite porque una acción se puede invocar sin pasar por ellas.
const SIN_VENTA_MOSTRADOR: EstadoFormulario = { error: "Este negocio no tiene activa la venta en mostrador." };
const vendeEnMostrador = (contexto: Awaited<ReturnType<typeof exigirContexto>>) => funcionActiva(contexto.negocio.funciones, "venta_mostrador");

export async function abrirTurnoAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  if (!vendeEnMostrador(contexto)) return SIN_VENTA_MOSTRADOR;
  return ejecutar(() => abrirTurno(contexto, datos(formulario)), "Caja abierta.", formulario);
}

export async function movimientoCajaAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  if (!vendeEnMostrador(contexto)) return SIN_VENTA_MOSTRADOR;
  return ejecutar(() => registrarMovimientoCaja(contexto, datos(formulario)), "Movimiento registrado.", formulario);
}

export async function cerrarTurnoAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  if (!vendeEnMostrador(contexto)) return SIN_VENTA_MOSTRADOR;
  const estado = await ejecutar(() => cerrarTurno(contexto, datos(formulario)), "Caja cerrada.", formulario);
  if (estado.error) return estado;
  // Al cerrar, este formulario desaparece de la pantalla: el resultado se muestra en la página.
  redirect(`/caja/turno?cierre=${encodeURIComponent(String(formulario.get("turnoId")))}`);
}

export async function anularVentaAccion(ventaId: string, _previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  if (!vendeEnMostrador(contexto)) return SIN_VENTA_MOSTRADOR;
  return ejecutar(() => anularVenta(contexto, ventaId, datos(formulario)), "Venta anulada.", formulario);
}

export async function devolverVentaAccion(ventaId: string, _previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  if (!vendeEnMostrador(contexto)) return SIN_VENTA_MOSTRADOR;
  return ejecutar(() => devolverVenta(contexto, ventaId, datos(formulario)), "Devolución registrada.", formulario);
}

export async function marcarRevisadaAccion(ventaId: string): Promise<EstadoFormulario> {
  const contexto = await exigirContexto();
  if (!vendeEnMostrador(contexto)) return SIN_VENTA_MOSTRADOR;
  return ejecutar(() => marcarRevisada(contexto, ventaId), "Marcada como revisada.");
}

export async function configurarVentasAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  if (!vendeEnMostrador(contexto)) return SIN_VENTA_MOSTRADOR;
  // Una casilla sin marcar no viaja en el formulario: se envía cada ajuste explícito.
  const marcada = (campo: string) => formulario.get(campo) === "on";
  const entrada = {
    venderSinExistencias: marcada("venderSinExistencias"),
    notaPrecioLibreObligatoria: marcada("notaPrecioLibreObligatoria"),
    topePrecioLibre: String(formulario.get("topePrecioLibre") ?? ""),
    cajeroDevuelve: marcada("cajeroDevuelve"),
    plazoDevolucionCajeroDias: String(formulario.get("plazoDevolucionCajeroDias") ?? ""),
    topeDevolucionCajero: String(formulario.get("topeDevolucionCajero") ?? ""),
    revisarDevolucionesCajero: marcada("revisarDevolucionesCajero"),
    permitirCambios: marcada("permitirCambios"),
    cambioDevuelveDinero: marcada("cambioDevuelveDinero"),
    mediosPago: formulario.getAll("mediosPago").map(String),
    cierreACiegas: marcada("cierreACiegas"),
    cajeroDescuenta: marcada("cajeroDescuenta"),
    descuentoMaximoCajero: String(formulario.get("descuentoMaximoCajero") ?? ""),
    motivoDescuentoObligatorio: marcada("motivoDescuentoObligatorio"),
    zonaHoraria: String(formulario.get("zonaHoraria") ?? ""),
    redondeoFraccion: String(formulario.get("redondeoFraccion") ?? ""),
  };
  return ejecutar(() => guardarConfiguracionVentas(contexto, entrada), "Configuración guardada.", formulario);
}
