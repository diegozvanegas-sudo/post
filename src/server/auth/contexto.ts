import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { validarSesion } from "./sesiones";

export const COOKIE_SESION = "pos_sesion";

export const obtenerContexto = cache(async () => {
  const token = (await cookies()).get(COOKIE_SESION)?.value;
  return token ? validarSesion(token) : null;
});

export async function exigirContexto() {
  const contexto = await obtenerContexto();
  if (!contexto) redirect("/ingresar");
  return contexto;
}
