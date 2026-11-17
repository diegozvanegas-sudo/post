"use server";

import { redirect } from "next/navigation";
import { exigirContexto } from "@/server/auth/contexto";
import { abrirTurno, cerrarTurno, registrarMovimientoCaja } from "@/server/negocio/caja";
import { anularVenta, devolverVenta, guardarConfiguracionVentas, marcarRevisada } from "@/server/negocio/ventas";
import { ejecutar, type EstadoFormulario } from "./formulario";

const datos = (formulario: FormData) => Object.fromEntries(formulario) as Record<string, unknown>;

export async function abrirTurnoAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => abrirTurno(contexto, datos(formulario)), "Caja abierta.", formulario);
}

export async function movimientoCajaAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => registrarMovimientoCaja(contexto, datos(formulario)), "Movimiento registrado.", formulario);
}

export async function cerrarTurnoAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  const estado = await ejecutar(() => cerrarTurno(contexto, datos(formulario)), "Caja cerrada.", formulario);
  if (estado.error) return estado;
  // Al cerrar, este formulario desaparece de la pantalla: el resultado se muestra en la página.
  redirect(`/caja/turno?cierre=${encodeURIComponent(String(formulario.get("turnoId")))}`);
}

export async function anularVentaAccion(ventaId: string, _previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => anularVenta(contexto, ventaId, datos(formulario)), "Venta anulada.", formulario);
}

export async function devolverVentaAccion(ventaId: string, _previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => devolverVenta(contexto, ventaId, datos(formulario)), "Devolución registrada.", formulario);
}

export async function marcarRevisadaAccion(ventaId: string): Promise<EstadoFormulario> {
  const contexto = await exigirContexto();
  return ejecutar(() => marcarRevisada(contexto, ventaId), "Marcada como revisada.");
}

export async function configurarVentasAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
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
  };
  return ejecutar(() => guardarConfiguracionVentas(contexto, entrada), "Configuración guardada.", formulario);
}
