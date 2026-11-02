import { z } from "zod";
import { funcionesDePerfil } from "@/lib/funciones";
import { MARCA_POR_DEFECTO } from "@/lib/marca";
import { hashContrasena, LARGO_MINIMO_CONTRASENA } from "@/server/auth/contrasena";
import { conAdmin, type Tx } from "@/server/db/pool";
import { ErrorNegocio } from "@/server/errores";

export const CODIGO_NEGOCIO = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const negocioSchema = z.object({
  nombre: z.string("Falta el nombre del negocio").trim().min(1, "Falta el nombre del negocio").max(120),
  slug: z.string("Falta el código").regex(CODIGO_NEGOCIO, "El código solo admite minúsculas, números y guiones").max(50),
  perfil: z.enum(["tienda", "distribuidora", "personalizado"], "El perfil debe ser tienda, distribuidora o personalizado"),
  dueno: z.object({
    nombre: z.string("Falta el nombre del dueño").trim().min(1, "Falta el nombre del dueño").max(120),
    email: z.string("El correo del dueño no es válido").trim().toLowerCase().pipe(z.email("El correo del dueño no es válido")),
    contrasena: z.string().min(LARGO_MINIMO_CONTRASENA, `La contraseña debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres`),
  }),
});

type EntradaNegocio = z.input<typeof negocioSchema> & { debeCambiarContrasena?: boolean };

/** Crea el negocio con su dueño y una sucursal, bodega y caja, para que pueda operar desde el primer momento. */
export async function crearNegocioEn(tx: Tx, entrada: EntradaNegocio) {
  const resultado = negocioSchema.safeParse(entrada);
  if (!resultado.success) throw new ErrorNegocio(resultado.error.issues[0].message);
  const datos = resultado.data;
  const contrasenaHash = await hashContrasena(datos.dueno.contrasena);

  try {
    const { rows } = await tx.query<{ nuevo_tenant_id: string; nuevo_dueno_id: string }>(
      "select * from crear_negocio($1, $2, $3, $4, $5, $6, $7, $8, $9)",
      [
        datos.slug,
        datos.nombre,
        datos.perfil,
        funcionesDePerfil(datos.perfil),
        MARCA_POR_DEFECTO,
        datos.dueno.nombre,
        datos.dueno.email,
        contrasenaHash,
        entrada.debeCambiarContrasena ?? true,
      ],
    );
    return { tenantId: rows[0].nuevo_tenant_id, duenoId: rows[0].nuevo_dueno_id };
  } catch (error) {
    if ((error as { constraint?: string }).constraint === "tenants_slug_key") {
      throw new ErrorNegocio(`Ya existe un negocio con el código ${datos.slug}.`);
    }
    throw error;
  }
}

/** Para la terminal. La web usa crearNegocioDesdePlataforma, que no requiere la conexión de administrador. */
export async function crearNegocio(entrada: EntradaNegocio) {
  return conAdmin((tx) => crearNegocioEn(tx, entrada));
}
