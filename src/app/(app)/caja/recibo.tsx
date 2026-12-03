import type { DatosRecibo } from "@/lib/almacen-local";
import { NOMBRE_MEDIO } from "@/lib/calculo-venta";
import { esPositivo, formatearCantidad, formatearDinero } from "@/lib/decimal";
import { formatearFechaHora } from "@/lib/fechas";

type Marca = { negocio: string; encabezado: string; pie: string };

/** Se dibuja igual con o sin conexión, porque no consulta nada al servidor. */
/** `zona` es la del negocio: en el servidor, la hora local sería la del servidor. */
export function Recibo({ datos, marca, zona }: { datos: DatosRecibo; marca: Marca; zona: string }) {
  return (
    <article aria-label="Recibo" className="recibo mx-auto max-w-sm space-y-3 rounded-lg border border-linea p-4">
      <header className="text-center">
        <p className="text-lg font-bold">{marca.negocio}</p>
        {marca.encabezado && <p className="whitespace-pre-line">{marca.encabezado}</p>}
      </header>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3">
        <dt>Recibo</dt>
        <dd className="text-right font-semibold">{datos.numero ? `${datos.serie}-${datos.numero}` : "Número pendiente"}</dd>
        <dt>Fecha</dt>
        <dd className="text-right whitespace-nowrap">{formatearFechaHora(datos.vendidaEn, zona)}</dd>
        <dt>Atendió</dt>
        <dd className="text-right">{datos.cajero}</dd>
        {datos.cambioDe && (
          <>
            <dt>Cambio de</dt>
            <dd className="text-right">{datos.cambioDe}</dd>
          </>
        )}
      </dl>
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-linea">
            <th scope="col">Producto</th>
            <th scope="col" className="text-right">Valor</th>
          </tr>
        </thead>
        <tbody>
          {datos.lineas.map((l, i) => (
            <tr key={i} className="border-b border-linea align-top">
              <td>
                {l.descripcion}
                <br />
                <span className="text-suave">
                  {/* "0,75 kg × $ 18.900/kg": la unidad se escribe cuando no es por unidad. */}
                  {l.unidad && l.unidad !== "unidad"
                    ? `${formatearCantidad(l.cantidad)} ${l.unidad} × ${formatearDinero(l.precio)}/${l.unidad}`
                    : `${formatearCantidad(l.cantidad)} × ${formatearDinero(l.precio)}`}
                  {esPositivo(l.descuento) && ` − ${formatearDinero(l.descuento)}`}
                </span>
              </td>
              <td className="text-right tabular-nums">{formatearDinero(l.total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="grid grid-cols-2 gap-x-2 tabular-nums">
        <dt>Base</dt>
        <dd className="text-right">{formatearDinero(datos.base)}</dd>
        <dt>Impuesto</dt>
        <dd className="text-right">{formatearDinero(datos.impuesto)}</dd>
        {esPositivo(datos.descuento) && (
          <>
            <dt>Descuento incluido</dt>
            <dd className="text-right">{formatearDinero(datos.descuento)}</dd>
          </>
        )}
        <dt className="text-lg font-bold">Total</dt>
        <dd className="text-right text-lg font-bold">{formatearDinero(datos.total)}</dd>
        {datos.pagos.map((p, i) => (
          <div key={i} className="contents">
            <dt>{NOMBRE_MEDIO[p.medio]}</dt>
            <dd className="text-right">{formatearDinero(p.valor)}</dd>
          </div>
        ))}
        <dt>Cambio</dt>
        <dd className="text-right">{formatearDinero(datos.cambio)}</dd>
      </dl>
      {marca.pie && <p className="whitespace-pre-line text-center">{marca.pie}</p>}
    </article>
  );
}
