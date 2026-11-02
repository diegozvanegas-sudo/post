import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { esPositivo, formatearDinero } from "@/lib/decimal";
import { funcionActiva } from "@/lib/funciones";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { listarCajas, listarTurnos, obtenerCierre } from "@/server/negocio/caja";
import { FormularioAbrir, FormularioCerrar, FormularioMovimiento } from "./formularios";

export default async function PaginaTurno({ searchParams }: { searchParams: Promise<{ cierre?: string }> }) {
  const contexto = await exigirContexto();
  const { usuario, negocio, tenantId } = contexto;
  if (!puede(usuario.rol, "caja:operar") || !funcionActiva(negocio.funciones, "venta_mostrador")) redirect("/panel");
  const { cierre: cierreId } = await searchParams;
  const cierre = cierreId ? await obtenerCierre(contexto, cierreId) : null;
  const cajas = await listarCajas(contexto);
  const historial = puede(usuario.rol, "caja:ver_historial") ? await listarTurnos(contexto) : null;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Abrir o cerrar caja</h1>
        <Link href="/caja" className="boton-secundario">Ir a vender</Link>
      </div>

      {cierre && (
        <section role="status" aria-label="Resultado del cierre" className="rounded-lg border border-linea p-4">
          <h2 className="text-lg font-semibold">{cierre.caja} cerrada</h2>
          <dl className="mt-2 grid max-w-xs grid-cols-2 gap-x-2 tabular-nums">
            <dt>Esperado</dt>
            <dd className="text-right">{formatearDinero(cierre.esperado)}</dd>
            <dt>Contado</dt>
            <dd className="text-right">{formatearDinero(cierre.contado)}</dd>
            <dt className="font-semibold">Diferencia</dt>
            <dd className={`text-right font-semibold ${esPositivo(cierre.diferencia) ? "text-error" : ""}`}>{formatearDinero(cierre.diferencia)}</dd>
          </dl>
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {cajas.map((caja) => (
          <section key={caja.id} aria-label={caja.nombre} className="space-y-4 rounded-lg bg-superficie p-4">
            <h2 className="text-lg font-semibold">{caja.nombre}</h2>
            {caja.turno_id ? (
              <>
                <p>Abierta por {caja.abierto_por} el {caja.abierto_en!.toLocaleString("es-CO")}.</p>
                <FormularioCerrar turnoId={caja.turno_id} nombre={caja.nombre} tenantId={tenantId} usuarioId={usuario.id} />
                <h3 className="font-semibold">Retiros e ingresos de efectivo</h3>
                <FormularioMovimiento turnoId={caja.turno_id} operacionId={randomUUID()} nombre={caja.nombre} />
              </>
            ) : (
              <FormularioAbrir cajaId={caja.id} nombre={caja.nombre} />
            )}
          </section>
        ))}
      </div>

      {historial && (
        <section aria-labelledby="titulo-historial" className="space-y-3">
          <h2 id="titulo-historial" className="text-lg font-semibold">Últimos cierres</h2>
          {historial.length === 0 ? (
            <p>Aún no hay cierres.</p>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full text-left">
                <thead>
                  <tr className="border-b border-linea">
                    <th scope="col" className="p-2">Caja</th>
                    <th scope="col" className="p-2">Cierre</th>
                    <th scope="col" className="p-2">Cerró</th>
                    <th scope="col" className="p-2 text-right">Esperado</th>
                    <th scope="col" className="p-2 text-right">Contado</th>
                    <th scope="col" className="p-2 text-right">Diferencia</th>
                  </tr>
                </thead>
                <tbody>
                  {historial.map((t) => (
                    <tr key={t.id} className="border-b border-linea">
                      <td className="p-2">{t.caja}</td>
                      <td className="p-2">{t.cerrado_en.toLocaleString("es-CO")}</td>
                      <td className="p-2">{t.cerrado_por}</td>
                      <td className="p-2 text-right tabular-nums">{formatearDinero(t.esperado)}</td>
                      <td className="p-2 text-right tabular-nums">{formatearDinero(t.contado)}</td>
                      <td className={`p-2 text-right tabular-nums ${esPositivo(t.diferencia) ? "font-semibold text-error" : ""}`}>
                        {formatearDinero(t.diferencia)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </>
  );
}
