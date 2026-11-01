import { marcaSchema } from "@/lib/marca";
import { puede } from "@/lib/permisos";
import type { Actor } from "@/server/auth/sesiones";
import { registrarAuditoria } from "@/server/auditoria";
import { conTenant } from "@/server/db/pool";
import { ErrorNegocio, ErrorPermiso } from "@/server/errores";

export async function guardarMarca(actor: Actor, entrada: unknown) {
  if (!puede(actor.usuario.rol, "marca:editar")) throw new ErrorPermiso();
  const resultado = marcaSchema.safeParse(entrada);
  if (!resultado.success) throw new ErrorNegocio(resultado.error.issues[0].message);

  await conTenant(actor.tenantId, async (tx) => {
    await tx.query("update tenants set marca = $1 where id = $2", [resultado.data, actor.tenantId]);
    await registrarAuditoria(tx, {
      tenantId: actor.tenantId,
      usuarioId: actor.usuario.id,
      accion: "marca.actualizada",
      entidad: "tenant",
      entidadId: actor.tenantId,
    });
  });
  return resultado.data;
}
