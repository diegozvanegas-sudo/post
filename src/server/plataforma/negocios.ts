import { z } from "zod";
import { generarContrasena, hashContrasena } from "@/server/auth/contrasena";
import { conPlataforma } from "@/server/db/pool";
import { ErrorNegocio } from "@/server/errores";
import { crearNegocioEn } from "./crear-negocio";
import { auditarPlataforma, type Administrador } from "./sesiones";

export const NEGOCIOS_POR_PAGINA = 50;

export type FilaNegocio = {
  id: string;
  slug: string;
  nombre: string;
  perfil: "tienda" | "distribuidora" | "personalizado";
  activo: boolean;
  creado_en: Date;
};

export async function listarNegocios(_admin: Administrador, opciones: { busqueda?: string; pagina?: number } = {}) {
  const busqueda = (opciones.busqueda ?? "").trim();
  const pagina = Math.max(1, opciones.pagina ?? 1);
  const comodin = `%${busqueda.replace(/[\\%_]/g, "\\$&")}%`;
  const { rows } = await conPlataforma((tx) =>
    tx.query<FilaNegocio>(
      `select id, slug, nombre, perfil, activo, creado_en from tenants
       where $1 = '' or nombre ilike $2 or slug ilike $2
       order by activo desc, creado_en desc
       limit $3 offset $4`,
      [busqueda, comodin, NEGOCIOS_POR_PAGINA + 1, (pagina - 1) * NEGOCIOS_POR_PAGINA],
    ),
  );
  return { filas: rows.slice(0, NEGOCIOS_POR_PAGINA), hayMas: rows.length > NEGOCIOS_POR_PAGINA, pagina };
}

/** Devuelve la contraseña temporal una sola vez. No se guarda en texto plano ni se registra. */
export async function crearNegocioDesdePlataforma(
  admin: Administrador,
  entrada: { nombre: string; codigo: string; perfil: string; duenoNombre: string; duenoEmail: string },
) {
  const contrasenaTemporal = generarContrasena();
  const { tenantId } = await conPlataforma(async (tx) => {
    const creado = await crearNegocioEn(tx, {
      nombre: entrada.nombre,
      slug: entrada.codigo.trim().toLowerCase(),
      perfil: entrada.perfil as "tienda",
      dueno: { nombre: entrada.duenoNombre, email: entrada.duenoEmail, contrasena: contrasenaTemporal },
    });
    await auditarPlataforma(tx, {
      administradorId: admin.id,
      accion: "negocio.creado",
      entidad: "tenant",
      entidadId: creado.tenantId,
      detalle: { perfil: entrada.perfil },
    });
    return creado;
  });
  return { tenantId, contrasenaTemporal };
}

/** Devuelve la contraseña temporal una sola vez. La plataforma nunca ve la lista de usuarios del negocio. */
export async function restablecerContrasenaDueno(admin: Administrador, id: string) {
  if (!z.uuid().safeParse(id).success) throw new ErrorNegocio("Negocio no encontrado.");
  const contrasena = generarContrasena();
  const hash = await hashContrasena(contrasena);
  return conPlataforma(async (tx) => {
    const { rows } = await tx.query<{ correo: string | null }>("select restablecer_contrasena_dueno($1, $2) as correo", [id, hash]);
    if (!rows[0].correo) throw new ErrorNegocio("Ese negocio no existe o no tiene un dueño activo.");
    await auditarPlataforma(tx, {
      administradorId: admin.id,
      accion: "dueno.contrasena_restablecida",
      entidad: "tenant",
      entidadId: id,
    });
    return { correo: rows[0].correo, contrasena };
  });
}

export async function cambiarActivoNegocio(admin: Administrador, id: string, activo: boolean) {
  if (!z.uuid().safeParse(id).success) throw new ErrorNegocio("Negocio no encontrado.");
  await conPlataforma(async (tx) => {
    const { rowCount } = await tx.query("update tenants set activo = $1 where id = $2", [activo, id]);
    if (!rowCount) throw new ErrorNegocio("Negocio no encontrado.");
    await auditarPlataforma(tx, {
      administradorId: admin.id,
      accion: activo ? "negocio.activado" : "negocio.desactivado",
      entidad: "tenant",
      entidadId: id,
    });
  });
}
