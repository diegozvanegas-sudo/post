import Link from "next/link";
import { redirect } from "next/navigation";
import { formatearDinero } from "@/lib/decimal";
import { formatearFechaHora } from "@/lib/fechas";
import { funcionActiva } from "@/lib/funciones";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { listarVentas } from "@/server/negocio/ventas";

type Props = { searchParams: Promise<{ numero?: string; pagina?: string; revisar?: string }> };

export default async function PaginaVentas({ searchParams }: Props) {
  const contexto = await exigirContexto();
  const { usuario, negocio } = contexto;
  if (!puede(usuario.rol, "ventas:ver") || !funcionActiva(negocio.funciones, "venta_mostrador")) redirect("/panel");
  const { numero = "", pagina, revisar } = await searchParams;
  const porRevisar = revisar === "1";
  const { filas, hayMas, pagina: actual } = await listarVentas(contexto, { numero, pagina: Number(pagina) || 1, porRevisar });
  const enlace = (n: number) => `/ventas?numero=${encodeURIComponent(numero)}&pagina=${n}${porRevisar ? "&revisar=1" : ""}`;

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Ventas</h1>
        <div className="flex flex-wrap gap-3">
          {puede(usuario.rol, "reportes:ver_dia") && <Link href="/ventas/resumen" className="boton-secundario">Resumen del día</Link>}
          {puede(usuario.rol, "ventas:configurar") && (
            <Link href="/configuracion/ventas" className="boton-secundario">Configurar ventas</Link>
          )}
        </div>
      </div>
      <form role="search" className="flex max-w-xl flex-wrap items-end gap-3">
        <label className="block grow font-medium">
          Buscar por número de recibo
          <input name="numero" type="search" inputMode="numeric" defaultValue={numero} className="campo" />
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input name="revisar" value="1" type="checkbox" defaultChecked={porRevisar} className="size-5" />
          Solo por revisar
        </label>
        <button className="boton-secundario">Filtrar</button>
      </form>

      {filas.length === 0 ? (
        <p>No hay ventas para mostrar.</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-linea">
                <th scope="col" className="p-2">Recibo</th>
                <th scope="col" className="p-2">Fecha</th>
                <th scope="col" className="p-2">Atendió</th>
                <th scope="col" className="p-2 text-right">Total</th>
                <th scope="col" className="p-2">Estado</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((v) => (
                <tr key={v.id} className="border-b border-linea">
                  <td className="p-2"><Link href={`/ventas/${v.id}`} className="underline">{v.serie}-{v.numero}</Link></td>
                  <td className="p-2">{formatearFechaHora(v.vendida_en, negocio.zonaHoraria)}</td>
                  <td className="p-2">{v.usuario}</td>
                  <td className="p-2 text-right tabular-nums">{formatearDinero(v.total)}</td>
                  <td className="p-2">
                    {v.anulada ? "Anulada" : /[1-9]/.test(v.devuelto) ? `Devuelto ${formatearDinero(v.devuelto)}` : "Confirmada"}
                    {v.por_revisar && <span className="font-semibold text-error"> · Por revisar</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <nav aria-label="Páginas" className="flex gap-4">
        {actual > 1 && <Link href={enlace(actual - 1)} className="underline">Anterior</Link>}
        {hayMas && <Link href={enlace(actual + 1)} className="underline">Siguiente</Link>}
      </nav>
    </>
  );
}
