import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { validarSesionPlataforma } from "./sesiones";

export const COOKIE_PLATAFORMA = "pos_plataforma_sesion";

export const obtenerAdministrador = cache(async () => {
  const token = (await cookies()).get(COOKIE_PLATAFORMA)?.value;
  return token ? validarSesionPlataforma(token) : null;
});

export async function exigirAdministrador() {
  const admin = await obtenerAdministrador();
  if (!admin) redirect("/plataforma/ingresar");
  return admin;
}
