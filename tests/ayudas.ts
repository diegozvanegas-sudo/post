import { randomUUID } from "node:crypto";
import type { Perfil } from "@/lib/funciones";
import type { Rol } from "@/lib/permisos";
import { iniciarSesion, validarSesion } from "@/server/auth/sesiones";
import { crearNegocio } from "@/server/plataforma/crear-negocio";

export const CONTRASENA = "clave-de-prueba-123";

export async function negocioDePrueba(perfil: Perfil = "tienda") {
  const slug = `prueba-${randomUUID().slice(0, 8)}`;
  const email = `dueno@${slug}.prueba`;
  const { tenantId, duenoId } = await crearNegocio({
    nombre: `[PRUEBA] ${slug}`,
    slug,
    perfil,
    dueno: { nombre: "Dueño", email, contrasena: CONTRASENA },
    debeCambiarContrasena: false,
  });
  return { tenantId, duenoId, slug, email };
}

export function actorDe(tenantId: string, id: string, rol: Rol) {
  return { tenantId, usuario: { id, rol } };
}

export async function contextoDe(slug: string, email: string) {
  const sesion = await iniciarSesion({ slug, email, contrasena: CONTRASENA });
  if (!sesion) throw new Error("No se pudo iniciar sesión en la prueba");
  const contexto = await validarSesion(sesion.token);
  if (!contexto) throw new Error("La sesión de prueba no es válida");
  return { ...contexto, token: sesion.token };
}
