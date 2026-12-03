"use server";

import { exigirContexto } from "@/server/auth/contexto";
import { cambiarActivoCaja, crearCaja, renombrarCaja } from "@/server/negocio/cajas";
import { ejecutar, type EstadoFormulario } from "./formulario";

export async function crearCajaAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => crearCaja(contexto, Object.fromEntries(formulario)), "Caja creada.", formulario);
}

export async function renombrarCajaAccion(cajaId: string, _previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => renombrarCaja(contexto, cajaId, Object.fromEntries(formulario)), "Nombre guardado.", formulario);
}

export async function cambiarActivoCajaAccion(cajaId: string, activo: boolean): Promise<EstadoFormulario> {
  const contexto = await exigirContexto();
  return ejecutar(() => cambiarActivoCaja(contexto, cajaId, activo), activo ? "Caja activada." : "Caja desactivada.");
}
