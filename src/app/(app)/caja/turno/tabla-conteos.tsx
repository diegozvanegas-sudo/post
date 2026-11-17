import { NOMBRE_MEDIO, type MedioPago } from "@/lib/calculo-venta";
import { esPositivo, formatearDinero } from "@/lib/decimal";

type Conteo = { medio: string; esperado: string; contado: string; diferencia: string };

/** Esperado, contado y diferencia de cada medio. Lo que no cuadra se marca, no solo con color. */
export function TablaConteos({ conteos, titulo }: { conteos: Conteo[]; titulo: string }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full max-w-lg text-left tabular-nums">
        <caption className="sr-only">{titulo}</caption>
        <thead>
          <tr className="border-b border-linea">
            <th scope="col" className="p-2">Medio</th>
            <th scope="col" className="p-2 text-right">Esperado</th>
            <th scope="col" className="p-2 text-right">Contado</th>
            <th scope="col" className="p-2 text-right">Diferencia</th>
          </tr>
        </thead>
        <tbody>
          {conteos.map((c) => {
            const descuadre = esPositivo(c.diferencia);
            return (
              <tr key={c.medio} className="border-b border-linea">
                <th scope="row" className="p-2 font-medium">{NOMBRE_MEDIO[c.medio as MedioPago] ?? c.medio}</th>
                <td className="p-2 text-right">{formatearDinero(c.esperado)}</td>
                <td className="p-2 text-right">{formatearDinero(c.contado)}</td>
                <td className={`p-2 text-right ${descuadre ? "font-semibold text-error" : ""}`}>
                  {formatearDinero(c.diferencia)}
                  {descuadre ? " (no cuadra)" : ""}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
