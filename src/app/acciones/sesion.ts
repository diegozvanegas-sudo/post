"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_SESION, obtenerContexto } from "@/server/auth/contexto";
import { ipDeCabeceras } from "@/server/auth/limite-ip";
import { cambiarContrasena, cerrarSesion, iniciarSesion } from "@/server/auth/sesiones";
import { ErrorNegocio } from "@/server/errores";

export type EstadoIngreso = { error?: string };

function texto(formulario: FormData, campo: string) {
  const valor = formulario.get(campo);
  return typeof valor === "string" ? valor : "";
}

export async function irANegocioAccion(formulario: FormData) {
  const codigo = texto(formulario, "codigo").trim().toLowerCase();
  redirect(`/ingresar/${encodeURIComponent(codigo)}`);
}

export async function ingresarAccion(slug: string, _previo: EstadoIngreso, formulario: FormData): Promise<EstadoIngreso> {
  const sesion = await iniciarSesion({
    slug,
    email: texto(formulario, "email"),
    contrasena: texto(formulario, "contrasena"),
    ip: ipDeCabeceras(await headers()),
  });
  if (!sesion) {
    return { error: "No pudimos iniciar sesión. Revisa tus datos; tras varios intentos fallidos la cuenta se bloquea 15 minutos." };
  }

  (await cookies()).set(COOKIE_SESION, sesion.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    expires: sesion.expiraEn,
  });
  redirect("/panel");
}

export async function cambiarContrasenaAccion(_previo: EstadoIngreso, formulario: FormData): Promise<EstadoIngreso> {
  const contexto = await obtenerContexto();
  const token = (await cookies()).get(COOKIE_SESION)?.value;
  if (!contexto || !token) redirect("/ingresar");
  try {
    await cambiarContrasena(contexto, token, Object.fromEntries(formulario));
  } catch (error) {
    if (error instanceof ErrorNegocio) return { error: error.message };
    throw error;
  }
  redirect("/panel");
}

export async function salirAccion() {
  const almacen = await cookies();
  const token = almacen.get(COOKIE_SESION)?.value;
  if (token) await cerrarSesion(token);
  almacen.delete(COOKIE_SESION);
  redirect("/ingresar");
}
