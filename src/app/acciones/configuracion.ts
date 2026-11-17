"use server";

import { exigirContexto } from "@/server/auth/contexto";
import { ErrorNegocio } from "@/server/errores";
import { guardarMarca } from "@/server/negocio/marca";
import { cambiarActivoUsuario, crearUsuario, guardarAjustesUsuarios, restablecerContrasena } from "@/server/negocio/usuarios";
import { ejecutar, type EstadoFormulario } from "./formulario";

export async function guardarMarcaAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => guardarMarca(contexto, Object.fromEntries(formulario)), "Marca guardada.", formulario);
}

export async function crearUsuarioAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => crearUsuario(contexto, Object.fromEntries(formulario)), "Usuario creado.", formulario);
}

export type EstadoRestablecer = { error?: string; contrasena?: string };

export async function restablecerContrasenaAccion(usuarioId: string): Promise<EstadoRestablecer> {
  const contexto = await exigirContexto();
  try {
    return { contrasena: await restablecerContrasena(contexto, usuarioId) };
  } catch (error) {
    if (error instanceof ErrorNegocio) return { error: error.message };
    throw error;
  }
}

export async function cambiarActivoAccion(usuarioId: string, activo: boolean): Promise<EstadoFormulario> {
  const contexto = await exigirContexto();
  return ejecutar(
    () => cambiarActivoUsuario(contexto, usuarioId, activo),
    activo ? "Usuario activado." : "Usuario desactivado.",
  );
}

export async function ajustesUsuariosAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(
    () => guardarAjustesUsuarios(contexto, { cambiarContrasenaInicial: formulario.get("cambiarContrasenaInicial") === "on" }),
    "Ajustes guardados.",
  );
}
