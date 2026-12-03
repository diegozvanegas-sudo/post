import { randomUUID } from "node:crypto";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatearCantidad } from "@/lib/decimal";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { listarCatalogo, obtenerVarianteInventario } from "@/server/negocio/catalogo";
import { obtenerEstructura } from "@/server/negocio/estructura";
import { FormularioAjuste } from "./formulario";

type Props = { searchParams: Promise<{ q?: string; pagina?: string; bajos?: string; variante?: string }> };

export default async function PaginaInventario({ searchParams }: Props) {
  const contexto = await exigirContexto();
  const rol = contexto.usuario.rol;
  if (!puede(rol, "inventario:ver")) redirect("/panel");
  const { q = "", pagina, bajos, variante } = await searchParams;
  const soloBajos = bajos === "1";
  const { filas, hayMas, pagina: actual } = await listarCatalogo(contexto, { busqueda: q, pagina: Number(pagina) || 1, soloBajos, soloInventario: true });
  const inventariables = filas;
  const { bodegas } = await obtenerEstructura(contexto);
  const enlace = (n: number) => `/inventario?q=${encodeURIComponent(q)}&pagina=${n}${soloBajos ? "&bajos=1" : ""}`;
  // Si un ajuste saca la variante del filtro, el formulario y su mensaje siguen a la vista.
  const elegida =
    inventariables.find((f) => f.variante_id === variante) ?? (variante ? await obtenerVarianteInventario(contexto, variante) : null);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Inventario</h1>
        <Link href="/inventario/movimientos" className="boton-secundario">Ver movimientos</Link>
      </div>
      <form role="search" className="flex max-w-xl flex-wrap items-end gap-3">
        <label className="block grow font-medium">
          Buscar por nombre, SKU o código de barras
          <input name="q" type="search" defaultValue={q} className="campo" />
        </label>
        <label className="flex min-h-11 items-center gap-2">
          <input name="bajos" value="1" type="checkbox" defaultChecked={soloBajos} className="size-5" />
          Solo existencias bajas
        </label>
        <button className="boton-secundario">Filtrar</button>
      </form>

      {inventariables.length === 0 ? (
        <p>No hay productos con inventario para mostrar.</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-linea">
                <th scope="col" className="p-2">Producto</th>
                <th scope="col" className="p-2 text-right">Existencia</th>
                <th scope="col" className="p-2 text-right">Mínimo</th>
                <th scope="col" className="p-2">Estado</th>
                {puede(rol, "inventario:ajustar") && <th scope="col" className="p-2"><span className="sr-only">Acciones</span></th>}
              </tr>
            </thead>
            <tbody>
              {inventariables.map((f) => {
                const nombre = `${f.producto}${f.variante !== "Única" ? ` · ${f.variante}` : ""}`;
                return (
                  <tr key={f.variante_id} className="border-b border-linea">
                    <td className="p-2">{nombre}</td>
                    <td className="p-2 text-right tabular-nums">{formatearCantidad(f.existencia)}</td>
                    <td className="p-2 text-right tabular-nums">{formatearCantidad(f.stock_minimo)}</td>
                    <td className={`p-2 ${f.bajo ? "font-semibold text-error" : ""}`}>{f.bajo ? "Bajo" : "Normal"}</td>
                    {puede(rol, "inventario:ajustar") && (
                      <td className="p-2 whitespace-nowrap">
                        <Link
                          href={`${enlace(actual)}&variante=${f.variante_id}#ajuste`}
                          className="underline"
                          aria-label={`Ajustar ${nombre}`}
                        >
                          Ajustar
                        </Link>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <nav aria-label="Páginas" className="flex gap-4">
        {actual > 1 && <Link href={enlace(actual - 1)} className="underline">Anterior</Link>}
        {hayMas && <Link href={enlace(actual + 1)} className="underline">Siguiente</Link>}
      </nav>

      {elegida && puede(rol, "inventario:ajustar") && (
        <section id="ajuste" aria-labelledby="titulo-ajuste" className="max-w-lg space-y-3 rounded-lg bg-superficie p-4">
          <h2 id="titulo-ajuste" className="text-lg font-semibold">
            Ajustar {elegida.producto}{elegida.variante !== "Única" && ` · ${elegida.variante}`}
          </h2>
          <FormularioAjuste operacionId={randomUUID()} varianteId={elegida.variante_id} bodegas={bodegas} />
        </section>
      )}
    </>
  );
}
