import Link from "next/link";
import { redirect } from "next/navigation";
import { formatearCantidad } from "@/lib/decimal";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { listarMovimientos } from "@/server/negocio/inventario";

const TIPOS: Record<string, string> = { inicial: "Inicial", ajuste: "Ajuste" };

export default async function PaginaMovimientos({ searchParams }: { searchParams: Promise<{ pagina?: string }> }) {
  const contexto = await exigirContexto();
  if (!puede(contexto.usuario.rol, "inventario:ver")) redirect("/panel");
  const { pagina } = await searchParams;
  const { filas, hayMas, pagina: actual } = await listarMovimientos(contexto, { pagina: Number(pagina) || 1 });
  const fecha = new Intl.DateTimeFormat("es-CO", { dateStyle: "short", timeStyle: "short", timeZone: contexto.negocio.zonaHoraria });

  return (
    <>
      <Link href="/inventario" className="underline">Volver a inventario</Link>
      <h1 className="text-2xl font-bold">Movimientos de inventario</h1>
      {filas.length === 0 ? (
        <p>Aún no hay movimientos.</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-linea">
                <th scope="col" className="p-2">Fecha</th>
                <th scope="col" className="p-2">Producto</th>
                <th scope="col" className="p-2">Bodega</th>
                <th scope="col" className="p-2">Tipo</th>
                <th scope="col" className="p-2 text-right">Cantidad</th>
                <th scope="col" className="p-2">Motivo</th>
                <th scope="col" className="p-2">Usuario</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((m) => (
                <tr key={m.id} className="border-b border-linea">
                  <td className="p-2 whitespace-nowrap">{fecha.format(m.creado_en)}</td>
                  <td className="p-2">{m.producto}{m.variante !== "Única" && ` · ${m.variante}`}</td>
                  <td className="p-2">{m.bodega}</td>
                  <td className="p-2">{TIPOS[m.tipo] ?? m.tipo}</td>
                  <td className="p-2 text-right tabular-nums">
                    {m.cantidad.startsWith("-") ? "" : "+"}{formatearCantidad(m.cantidad)}
                  </td>
                  <td className="p-2">{m.motivo}</td>
                  <td className="p-2">{m.usuario}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <nav aria-label="Páginas" className="flex gap-4">
        {actual > 1 && <Link href={`/inventario/movimientos?pagina=${actual - 1}`} className="underline">Anterior</Link>}
        {hayMas && <Link href={`/inventario/movimientos?pagina=${actual + 1}`} className="underline">Siguiente</Link>}
      </nav>
    </>
  );
}
