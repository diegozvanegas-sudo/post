import type { Actor } from "@/server/auth/sesiones";
import { conTenant } from "@/server/db/pool";

export async function obtenerEstructura(actor: Pick<Actor, "tenantId">) {
  return conTenant(actor.tenantId, async (tx) => {
    const listar = async (consulta: string) => (await tx.query<{ id: string; nombre: string }>(consulta)).rows;
    return {
      sucursales: await listar("select id, nombre from sucursales where activo order by creado_en"),
      bodegas: await listar("select id, nombre from bodegas where activo order by creado_en"),
      cajas: await listar("select id, nombre from cajas where activo order by creado_en"),
    };
  });
}
