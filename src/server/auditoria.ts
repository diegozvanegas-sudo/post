import type { Tx } from "@/server/db/pool";

export async function registrarAuditoria(
  tx: Tx,
  evento: {
    tenantId: string;
    usuarioId: string | null;
    accion: string;
    entidad: string;
    entidadId?: string;
    detalle?: Record<string, unknown>;
  },
) {
  await tx.query(
    "insert into auditoria (tenant_id, usuario_id, accion, entidad, entidad_id, detalle) values ($1, $2, $3, $4, $5, $6)",
    [evento.tenantId, evento.usuarioId, evento.accion, evento.entidad, evento.entidadId ?? null, evento.detalle ?? {}],
  );
}
