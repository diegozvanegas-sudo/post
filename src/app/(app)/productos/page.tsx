import Link from "next/link";
import { redirect } from "next/navigation";
import { formatearCantidad, formatearDinero } from "@/lib/decimal";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { listarCatalogo } from "@/server/negocio/catalogo";

type Props = { searchParams: Promise<{ q?: string; pagina?: string }> };

export default async function PaginaProductos({ searchParams }: Props) {
  const contexto = await exigirContexto();
  const rol = contexto.usuario.rol;
  if (!puede(rol, "catalogo:ver")) redirect("/panel");
  const { q = "", pagina } = await searchParams;
  const { filas, hayMas, pagina: actual } = await listarCatalogo(contexto, { busqueda: q, pagina: Number(pagina) || 1 });
  const enlace = (n: number) => `/productos?q=${encodeURIComponent(q)}&pagina=${n}`;
  const editar = puede(rol, "catalogo:editar");
  const verCostos = puede(rol, "costos:ver");

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Productos</h1>
        {editar && (
          <nav aria-label="Catálogo" className="flex flex-wrap gap-3">
            <Link href="/productos/categorias" className="boton-secundario">Categorías</Link>
            <Link href="/productos/impuestos" className="boton-secundario">Impuestos</Link>
            <Link href="/productos/importar" className="boton-secundario">Importar</Link>
            <Link href="/productos/nuevo" className="boton">Nuevo producto</Link>
          </nav>
        )}
      </div>
      <form role="search" className="flex max-w-lg items-end gap-2">
        <label className="block grow font-medium">
          Buscar por nombre, SKU o código de barras
          <input name="q" type="search" defaultValue={q} className="campo" />
        </label>
        <button className="boton-secundario">Buscar</button>
      </form>

      {filas.length === 0 ? (
        <p>{q ? "No encontramos productos con esa búsqueda." : "Aún no hay productos. Crea el primero o importa un archivo."}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-linea">
                <th scope="col" className="p-2">Producto</th>
                <th scope="col" className="p-2">Categoría</th>
                <th scope="col" className="p-2">Código</th>
                <th scope="col" className="p-2 text-right">Precio</th>
                {verCostos && <th scope="col" className="p-2 text-right">Costo</th>}
                <th scope="col" className="p-2 text-right">Existencia</th>
              </tr>
            </thead>
            <tbody>
              {filas.map((f) => (
                <tr key={f.variante_id} className={`border-b border-linea ${f.activo ? "" : "text-suave"}`}>
                  <td className="p-2">
                    <Link href={`/productos/${f.producto_id}`} className="underline">
                      {f.producto}{f.variante !== "Única" && ` · ${f.variante}`}
                    </Link>
                    {!f.activo && " (inactivo)"}
                  </td>
                  <td className="p-2">{f.categoria ?? "—"}</td>
                  <td className="p-2">{f.codigo_barras ?? f.sku ?? "—"}</td>
                  <td className="p-2 text-right tabular-nums">{formatearDinero(f.precio)}</td>
                  {verCostos && <td className="p-2 text-right tabular-nums">{f.costo ? formatearDinero(f.costo) : "—"}</td>}
                  <td className="p-2 text-right tabular-nums">
                    {f.controla_inventario ? formatearCantidad(f.existencia) : "No aplica"}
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
