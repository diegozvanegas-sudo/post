"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { ipDeCabeceras } from "@/server/auth/limite-ip";
import { ErrorNegocio } from "@/server/errores";
import { COOKIE_PLATAFORMA, exigirAdministrador } from "@/server/plataforma/contexto";
import { cambiarActivoNegocio, crearNegocioDesdePlataforma, restablecerContrasenaDueno } from "@/server/plataforma/negocios";
import { verificarCodigoPlataforma } from "@/server/plataforma/doble-factor";
import { cerrarSesionPlataforma, iniciarSesionPlataforma } from "@/server/plataforma/sesiones";
import { ejecutar, type EstadoFormulario } from "./formulario";

function texto(formulario: FormData, campo: string) {
  const valor = formulario.get(campo);
  return typeof valor === "string" ? valor : "";
}

export async function ingresarPlataformaAccion(_previo: { error?: string }, formulario: FormData): Promise<{ error?: string }> {
  const sesion = await iniciarSesionPlataforma({
    email: texto(formulario, "email"),
    contrasena: texto(formulario, "contrasena"),
    ip: ipDeCabeceras(await headers()),
  });
  if (!sesion) {
    return { error: "No pudimos iniciar sesión. Revisa tus datos; tras varios intentos fallidos la cuenta se bloquea 15 minutos." };
  }
  (await cookies()).set(COOKIE_PLATAFORMA, sesion.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/plataforma",
    expires: sesion.expiraEn,
  });
  redirect("/plataforma/verificar");
}

export type EstadoCodigo = { error?: string; codigosRespaldo?: string[] };

export async function verificarCodigoAccion(_previo: EstadoCodigo, formulario: FormData): Promise<EstadoCodigo> {
  const token = (await cookies()).get(COOKIE_PLATAFORMA)?.value;
  if (!token) redirect("/plataforma/ingresar");
  const resultado = await verificarCodigoPlataforma(token, texto(formulario, "codigo"), ipDeCabeceras(await headers()));
  if (resultado.ok) {
    if (resultado.codigosRespaldo) return { codigosRespaldo: resultado.codigosRespaldo };
    redirect("/plataforma");
  }
  if (resultado.bloqueado) {
    return { error: "Demasiados intentos o la verificación venció. Vuelve a ingresar; tras varios códigos incorrectos la cuenta se bloquea 15 minutos." };
  }
  return { error: "El código no es correcto. Revisa que sea el actual de tu app, o usa un código de respaldo." };
}

export async function salirPlataformaAccion() {
  const almacen = await cookies();
  const token = almacen.get(COOKIE_PLATAFORMA)?.value;
  if (token) await cerrarSesionPlataforma(token);
  almacen.set(COOKIE_PLATAFORMA, "", { path: "/plataforma", maxAge: 0 });
  redirect("/plataforma/ingresar");
}

export type EstadoNuevoNegocio = {
  error?: string;
  valores?: Record<string, string>;
  creado?: { nombre: string; codigo: string; correo: string; contrasena: string };
};

export async function crearNegocioAccion(_previo: EstadoNuevoNegocio, formulario: FormData): Promise<EstadoNuevoNegocio> {
  const admin = await exigirAdministrador();
  const entrada = {
    nombre: texto(formulario, "nombre"),
    codigo: texto(formulario, "codigo"),
    perfil: texto(formulario, "perfil"),
    duenoNombre: texto(formulario, "duenoNombre"),
    duenoEmail: texto(formulario, "duenoEmail"),
  };
  try {
    const { contrasenaTemporal } = await crearNegocioDesdePlataforma(admin, entrada);
    revalidatePath("/plataforma");
    return {
      creado: {
        nombre: entrada.nombre.trim(),
        codigo: entrada.codigo.trim().toLowerCase(),
        correo: entrada.duenoEmail.trim().toLowerCase(),
        contrasena: contrasenaTemporal,
      },
    };
  } catch (error) {
    if (error instanceof ErrorNegocio) return { error: error.message, valores: entrada };
    throw error;
  }
}

export async function restablecerDuenoAccion(id: string): Promise<{ error?: string; contrasena?: string }> {
  const admin = await exigirAdministrador();
  try {
    const { correo, contrasena } = await restablecerContrasenaDueno(admin, id);
    return { contrasena: `${correo}: ${contrasena}` };
  } catch (error) {
    if (error instanceof ErrorNegocio) return { error: error.message };
    throw error;
  }
}

export async function cambiarActivoNegocioAccion(id: string, activo: boolean): Promise<EstadoFormulario> {
  const admin = await exigirAdministrador();
  return ejecutar(() => cambiarActivoNegocio(admin, id, activo), "Listo.");
}
