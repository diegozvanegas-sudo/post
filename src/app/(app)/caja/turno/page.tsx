import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { esPositivo, formatearDinero } from "@/lib/decimal";
import { formatearFechaHora } from "@/lib/fechas";
import { funcionActiva } from "@/lib/funciones";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { NOMBRE_MEDIO } from "@/lib/calculo-venta";
import { esperadoDelTurno, listarCajas, listarTurnos, obtenerAjustesCaja, obtenerCierre } from "@/server/negocio/caja";
import { FormularioAbrir, FormularioCerrar, FormularioMovimiento } from "./formularios";
import { TablaConteos } from "./tabla-conteos";

export default async function PaginaTurno({ searchParams }: { searchParams: Promise<{ cierre?: string }> }) {
  const contexto = await exigirContexto();
  const { usuario, negocio, tenantId } = contexto;
  if (!puede(usuario.rol, "caja:operar") || !funcionActiva(negocio.funciones, "venta_mostrador")) redirect("/panel");
  const { cierre: cierreId } = await searchParams;
  const cierre = cierreId ? await obtenerCierre(contexto, cierreId) : null;
  const cajas = await listarCajas(contexto);
  const ajustes = await obtenerAjustesCaja(contexto);
  // Sin cierre a ciegas, quien cierra ve lo esperado de cada caja abierta.
  const esperados = new Map(
    await Promise.all(cajas.filter((c) => c.turno_id).map(async (c) => [c.turno_id!, await esperadoDelTurno(contexto, c.turno_id!)] as const)),
  );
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
          <TablaConteos
            titulo={`Cierre de ${cierre.caja}`}
            conteos={cierre.conteos.length ? cierre.conteos : [{ medio: "efectivo", esperado: cierre.esperado, contado: cierre.contado, diferencia: cierre.diferencia }]}
          />
        </section>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {cajas.map((caja) => (
          <section key={caja.id} aria-label={caja.nombre} className="space-y-4 rounded-lg bg-superficie p-4">
            <h2 className="text-lg font-semibold">{caja.nombre}</h2>
            {caja.turno_id ? (
              <>
                <p>Abierta por {caja.abierto_por} el {formatearFechaHora(caja.abierto_en!, negocio.zonaHoraria)}.</p>
                {esperados.get(caja.turno_id) && (
                  <div className="space-y-1">
                    <h3 className="font-semibold">Lo esperado ahora</h3>
                    <dl className="grid max-w-xs grid-cols-2 gap-x-2 tabular-nums">
                      {esperados.get(caja.turno_id)!.map((e) => (
                        <div key={e.medio} className="contents">
                          <dt>{NOMBRE_MEDIO[e.medio]}</dt>
                          <dd className="text-right">{formatearDinero(e.esperado)}</dd>
                        </div>
                      ))}
                    </dl>
                  </div>
                )}
                <FormularioCerrar turnoId={caja.turno_id} nombre={caja.nombre} tenantId={tenantId} usuarioId={usuario.id} medios={ajustes.medios} />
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
                    <th scope="col" className="p-2 text-right">Efectivo esperado</th>
                    <th scope="col" className="p-2 text-right">Efectivo contado</th>
                    <th scope="col" className="p-2 text-right">Diferencia efectivo</th>
                    <th scope="col" className="p-2 text-right">Otros medios</th>
                  </tr>
                </thead>
                <tbody>
                  {historial.map((t) => (
                    <tr key={t.id} className="border-b border-linea">
                      <td className="p-2">{t.caja}</td>
                      <td className="p-2">{formatearFechaHora(t.cerrado_en, negocio.zonaHoraria)}</td>
                      <td className="p-2">{t.cerrado_por}</td>
                      <td className="p-2 text-right tabular-nums">{formatearDinero(t.esperado)}</td>
                      <td className="p-2 text-right tabular-nums">{formatearDinero(t.contado)}</td>
                      <td className={`p-2 text-right tabular-nums ${esPositivo(t.diferencia) ? "font-semibold text-error" : ""}`}>
                        {formatearDinero(t.diferencia)}
                      </td>
                      <td className="p-2 text-right tabular-nums">
                        {t.otras.length === 0
                          ? "No se contaron"
                          : t.otras.map((o) => (
                              <span key={o.medio} className={`block ${esPositivo(o.diferencia) ? "font-semibold text-error" : ""}`}>
                                {NOMBRE_MEDIO[o.medio]}: {formatearDinero(o.diferencia)}
                              </span>
                            ))}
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
