"use server";

import { exigirContexto } from "@/server/auth/contexto";
import { guardarMarca } from "@/server/negocio/marca";
import { cambiarActivoUsuario, crearUsuario } from "@/server/negocio/usuarios";
import { ejecutar, type EstadoFormulario } from "./formulario";

export async function guardarMarcaAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => guardarMarca(contexto, Object.fromEntries(formulario)), "Marca guardada.", formulario);
}

export async function crearUsuarioAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => crearUsuario(contexto, Object.fromEntries(formulario)), "Usuario creado.", formulario);
}

export async function cambiarActivoAccion(usuarioId: string, activo: boolean): Promise<EstadoFormulario> {
  const contexto = await exigirContexto();
  return ejecutar(
    () => cambiarActivoUsuario(contexto, usuarioId, activo),
    activo ? "Usuario activado." : "Usuario desactivado.",
  );
}
