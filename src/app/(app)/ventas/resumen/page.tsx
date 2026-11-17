import Link from "next/link";
import { redirect } from "next/navigation";
import { TablaConteos } from "@/app/(app)/caja/turno/tabla-conteos";
import { NOMBRE_MEDIO, type MedioPago } from "@/lib/calculo-venta";
import { esPositivo, formatearDinero } from "@/lib/decimal";
import { funcionActiva } from "@/lib/funciones";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { esFechaValida, hoyEnColombia, resumenDelDia, ZONA_HORARIA, type FilaResumen } from "@/server/negocio/reportes";

const HORA = new Intl.DateTimeFormat("es-CO", { timeStyle: "short", timeZone: ZONA_HORARIA });
const DIA = new Intl.DateTimeFormat("es-CO", { dateStyle: "full", timeZone: "UTC" });

export default async function PaginaResumen({ searchParams }: { searchParams: Promise<{ fecha?: string }> }) {
  const contexto = await exigirContexto();
  const { usuario, negocio } = contexto;
  if (!puede(usuario.rol, "reportes:ver_dia") || !funcionActiva(negocio.funciones, "venta_mostrador")) redirect("/panel");
  const { fecha: pedida } = await searchParams;
  const fecha = esFechaValida(pedida) ? pedida : hoyEnColombia();
  const r = await resumenDelDia(contexto, fecha);
  const sinMovimientos = r.total.ventas === "0" && r.total.anulaciones === "0" && r.total.devoluciones === "0";

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Resumen del día</h1>
        <Link href="/ventas" className="boton-secundario">Ver ventas</Link>
      </div>
      <form className="flex flex-wrap items-end gap-3">
        <label className="block font-medium">
          Día
          <input name="fecha" type="date" defaultValue={fecha} max={hoyEnColombia()} className="campo" />
        </label>
        <button className="boton-secundario">Ver</button>
      </form>
      <p className="first-letter:uppercase">{DIA.format(new Date(`${fecha}T00:00:00Z`))}, hora de Colombia.</p>

      {sinMovimientos ? (
        <p>No hubo ventas ni devoluciones este día.</p>
      ) : (
        <>
          <section aria-labelledby="titulo-totales" className="space-y-3">
            <h2 id="titulo-totales" className="text-lg font-semibold">Ventas</h2>
            <TablaVentas filas={r.cajas.length > 1 ? [...r.cajas, r.total] : [r.total]} />
            {esPositivo(r.precioLibre) && (
              <p>
                De lo neto, {formatearDinero(r.precioLibre)} se vendió con precio libre, como Varios.{" "}
                <Link href="/ventas" className="underline">Revisa esas ventas</Link> si no lo esperabas.
              </p>
            )}
          </section>

          <section aria-labelledby="titulo-medios" className="space-y-3">
            <h2 id="titulo-medios" className="text-lg font-semibold">Dinero que entró por medio de pago</h2>
            <p className="text-sm">Lo cobrado, menos el cambio entregado y lo reembolsado.</p>
            <dl className="grid max-w-sm grid-cols-2 gap-x-2 gap-y-1 tabular-nums">
              {r.medios.map((m) => (
                <div key={m.medio} className="contents">
                  <dt>{NOMBRE_MEDIO[m.medio as MedioPago] ?? m.medio}</dt>
                  <dd className="text-right">{formatearDinero(m.valor)}</dd>
                </div>
              ))}
            </dl>
          </section>

          {r.ganancia && (
            <section aria-labelledby="titulo-ganancia" className="space-y-3">
              <h2 id="titulo-ganancia" className="text-lg font-semibold">Ganancia</h2>
              <dl className="grid max-w-sm grid-cols-2 gap-x-2 gap-y-1 tabular-nums">
                <dt>Ventas sin IVA</dt>
                <dd className="text-right">{formatearDinero(r.ganancia.ventasSinIva)}</dd>
                <dt>Costo</dt>
                <dd className="text-right">{formatearDinero(r.ganancia.costo)}</dd>
                <dt className="font-semibold">Ganancia</dt>
                <dd className="text-right font-semibold">{formatearDinero(r.ganancia.ganancia)}</dd>
              </dl>
              <p className="text-sm">Ya descuenta lo devuelto. El costo es el que tenía el producto al venderlo.</p>
              {r.ganancia.lineasSinCosto !== "0" && (
                <p role="note" className="text-error">
                  {r.ganancia.lineasSinCosto === "1" ? "1 producto vendido no tiene" : `${r.ganancia.lineasSinCosto} productos vendidos no tienen`} costo,
                  por {formatearDinero(r.ganancia.ventasSinCosto)} sin IVA. No se cuentan en la ganancia. Agrega el costo en Productos.
                </p>
              )}
            </section>
          )}
        </>
      )}

      <section aria-labelledby="titulo-cierres" className="space-y-3">
        <h2 id="titulo-cierres" className="text-lg font-semibold">Cierres de caja</h2>
        {r.cierres.length === 0 ? (
          <p>Ninguna caja se cerró este día.</p>
        ) : (
          r.cierres.map((c) => (
            <div key={c.id} className="space-y-2">
              <h3 className="font-semibold">
                {c.caja}, cerrada a las {HORA.format(c.cerrado_en)} por {c.cerrado_por}
              </h3>
              <TablaConteos titulo={`Cierre de ${c.caja}`} conteos={c.conteos} />
            </div>
          ))
        )}
      </section>
    </>
  );
}

function TablaVentas({ filas }: { filas: FilaResumen[] }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-left tabular-nums">
        <thead>
          <tr className="border-b border-linea">
            <th scope="col" className="p-2">Caja</th>
            <th scope="col" className="p-2 text-right">Ventas</th>
            <th scope="col" className="p-2 text-right">Vendido</th>
            <th scope="col" className="p-2 text-right">Descuentos</th>
            <th scope="col" className="p-2 text-right">Anulaciones y devoluciones</th>
            <th scope="col" className="p-2 text-right">Devuelto</th>
            <th scope="col" className="p-2 text-right">Neto</th>
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.caja ?? "total"} className={`border-b border-linea ${f.caja === null ? "font-semibold" : ""}`}>
              <th scope="row" className="p-2 font-[inherit]">{f.caja ?? "Total"}</th>
              <td className="p-2 text-right">{f.ventas}</td>
              <td className="p-2 text-right">{formatearDinero(f.vendido)}</td>
              <td className="p-2 text-right">{formatearDinero(f.descuentos)}</td>
              <td className="p-2 text-right">{Number(f.anulaciones) + Number(f.devoluciones)}</td>
              <td className="p-2 text-right">{formatearDinero(f.devuelto)}</td>
              <td className="p-2 text-right">{formatearDinero(f.neto)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
