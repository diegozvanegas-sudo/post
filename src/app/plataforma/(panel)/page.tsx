import Link from "next/link";
import { exigirAdministrador } from "@/server/plataforma/contexto";
import { listarNegocios } from "@/server/plataforma/negocios";
import { BotonEstadoNegocio, FormularioNegocio, RestablecerDueno } from "./formularios";

const NOMBRE_PERFIL = { tienda: "Tienda", distribuidora: "Distribuidora", personalizado: "Personalizado" };
const FECHA = new Intl.DateTimeFormat("es-CO", { dateStyle: "medium", timeZone: "America/Bogota" });

type Props = { searchParams: Promise<{ q?: string; pagina?: string }> };

export default async function PaginaPlataforma({ searchParams }: Props) {
  const admin = await exigirAdministrador();
  const { q = "", pagina } = await searchParams;
  const { filas, hayMas, pagina: actual } = await listarNegocios(admin, { busqueda: q, pagina: Number(pagina) || 1 });
  const enlace = (n: number) => `/plataforma?q=${encodeURIComponent(q)}&pagina=${n}`;

  return (
    <>
      <h1 className="text-2xl font-bold">Negocios</h1>
      <form role="search" className="flex max-w-lg items-end gap-2">
        <label className="block grow font-medium">
          Buscar por nombre o código
          <input name="q" type="search" defaultValue={q} className="campo" />
        </label>
        <button className="boton-secundario">Buscar</button>
      </form>

      {filas.length === 0 ? (
        <p>{q ? "No encontramos negocios con esa búsqueda." : "Aún no hay negocios. Crea el primero."}</p>
      ) : (
        <div className="relative overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="border-b border-linea">
                <th scope="col" className="p-2">Negocio</th>
                <th scope="col" className="p-2">Código</th>
                <th scope="col" className="p-2">Perfil</th>
                <th scope="col" className="p-2">Creado</th>
                <th scope="col" className="p-2">Estado</th>
                <th scope="col" className="p-2"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((n) => (
                <tr key={n.id} className="border-b border-linea">
                  <td className="p-2">{n.nombre}</td>
                  <td className="p-2">{n.slug}</td>
                  <td className="p-2">{NOMBRE_PERFIL[n.perfil]}</td>
                  <td className="p-2 whitespace-nowrap">{FECHA.format(n.creado_en)}</td>
                  <td className="p-2">{n.activo ? "Activo" : "Inactivo"}</td>
                  <td className="space-y-2 p-2">
                    <BotonEstadoNegocio id={n.id} nombre={n.nombre} activo={n.activo} />
                    <RestablecerDueno id={n.id} nombre={n.nombre} />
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

      <section aria-labelledby="nuevo" className="space-y-3">
        <h2 id="nuevo" className="text-lg font-semibold">Crear negocio</h2>
        <FormularioNegocio />
      </section>
    </>
  );
}
