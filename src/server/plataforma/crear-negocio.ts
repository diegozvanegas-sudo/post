import { z } from "zod";
import { funcionesDePerfil } from "@/lib/funciones";
import { MARCA_POR_DEFECTO } from "@/lib/marca";
import { hashContrasena, LARGO_MINIMO_CONTRASENA } from "@/server/auth/contrasena";
import { registrarAuditoria } from "@/server/auditoria";
import { conAdmin } from "@/server/db/pool";
import { ErrorNegocio } from "@/server/errores";

const negocioSchema = z.object({
  nombre: z.string().trim().min(1, "Falta el nombre del negocio").max(120),
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "El código solo admite minúsculas, números y guiones").max(50),
  perfil: z.enum(["tienda", "distribuidora", "personalizado"], "El perfil debe ser tienda, distribuidora o personalizado"),
  dueno: z.object({
    nombre: z.string().trim().min(1, "Falta el nombre del dueño").max(120),
    email: z.string().trim().toLowerCase().pipe(z.email("El correo del dueño no es válido")),
    contrasena: z.string().min(LARGO_MINIMO_CONTRASENA, `La contraseña debe tener al menos ${LARGO_MINIMO_CONTRASENA} caracteres`),
  }),
});

/** Crea el negocio con su dueño y una sucursal, bodega y caja, para que pueda operar desde el primer momento. */
export async function crearNegocio(entrada: z.input<typeof negocioSchema>) {
  const resultado = negocioSchema.safeParse(entrada);
  if (!resultado.success) throw new ErrorNegocio(resultado.error.issues[0].message);
  const datos = resultado.data;
  const contrasenaHash = await hashContrasena(datos.dueno.contrasena);

  return conAdmin(async (tx) => {
    const existente = await tx.query("select 1 from tenants where slug = $1", [datos.slug]);
    if (existente.rowCount) throw new ErrorNegocio(`Ya existe un negocio con el código ${datos.slug}.`);

    const tenant = await tx.query<{ id: string }>(
      "insert into tenants (slug, nombre, perfil, funciones, marca) values ($1, $2, $3, $4, $5) returning id",
      [datos.slug, datos.nombre, datos.perfil, funcionesDePerfil(datos.perfil), MARCA_POR_DEFECTO],
    );
    const tenantId = tenant.rows[0].id;
    const usuario = await tx.query<{ id: string }>(
      "insert into usuarios (tenant_id, email, nombre, contrasena_hash, rol) values ($1, $2, $3, $4, 'dueno') returning id",
      [tenantId, datos.dueno.email, datos.dueno.nombre, contrasenaHash],
    );
    const sucursal = await tx.query<{ id: string }>(
      "insert into sucursales (tenant_id, nombre) values ($1, 'Principal') returning id",
      [tenantId],
    );
    await tx.query("insert into bodegas (tenant_id, sucursal_id, nombre) values ($1, $2, 'Bodega principal')", [
      tenantId,
      sucursal.rows[0].id,
    ]);
    await tx.query("insert into cajas (tenant_id, sucursal_id, nombre) values ($1, $2, 'Caja 1')", [
      tenantId,
      sucursal.rows[0].id,
    ]);
    await tx.query("select crear_impuestos_base($1)", [tenantId]);
    await registrarAuditoria(tx, {
      tenantId,
      usuarioId: null,
      accion: "negocio.creado",
      entidad: "tenant",
      entidadId: tenantId,
      detalle: { perfil: datos.perfil },
    });
    return { tenantId, duenoId: usuario.rows[0].id };
  });
}
