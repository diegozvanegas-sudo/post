import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { formatearCantidad, formatearDinero, valorEditable } from "@/lib/decimal";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { listarCategorias, listarImpuestos, obtenerProducto } from "@/server/negocio/catalogo";
import { BotonActivo, FormularioProducto, FormularioVariante } from "../formularios";

export default async function PaginaProducto({ params }: { params: Promise<{ id: string }> }) {
  const contexto = await exigirContexto();
  const rol = contexto.usuario.rol;
  if (!puede(rol, "catalogo:ver")) redirect("/panel");
  const { id } = await params;
  const producto = await obtenerProducto(contexto, id);
  if (!producto) notFound();

  const editar = puede(rol, "catalogo:editar");
  const verCostos = puede(rol, "costos:ver");
  const [categorias, impuestos] = [await listarCategorias(contexto), await listarImpuestos(contexto)];
  // Conserva opciones inactivas ya asignadas, para no cambiarlas al guardar sin querer.
  const vigente = (o: { id: string; activo: boolean }, actual: string | null) => o.activo || o.id === actual;

  return (
    <>
      <Link href="/productos" className="underline">Volver a productos</Link>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{producto.nombre}{!producto.activo && " (inactivo)"}</h1>
        {editar && <BotonActivo tipo="producto" id={producto.id} nombre={producto.nombre} activo={producto.activo} />}
      </div>

      {editar && (
        <FormularioProducto
          id={producto.id}
          producto={producto}
          categorias={categorias.filter((c) => vigente(c, producto.categoria_id))}
          impuestos={impuestos.filter((i) => vigente(i, producto.impuesto_id))}
        />
      )}

      <section aria-labelledby="variantes" className="space-y-4">
        <h2 id="variantes" className="text-lg font-semibold">Variantes</h2>
        {producto.variantes.map((v) => (
          <article key={v.id} className="space-y-3 rounded-lg bg-superficie p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-semibold">{v.nombre}{!v.activo && " (inactiva)"}</h3>
              <p className="tabular-nums">
                {formatearDinero(v.precio)}
                {producto.controla_inventario && ` · Existencia: ${formatearCantidad(v.existencia)}`}
              </p>
              {editar && <BotonActivo tipo="variante" id={v.id} nombre={`la variante ${v.nombre}`} activo={v.activo} />}
            </div>
            {editar && (
              <FormularioVariante
                varianteId={v.id}
                verCostos={verCostos}
                variante={{
                  nombre: v.nombre,
                  sku: v.sku ?? "",
                  codigo_barras: v.codigo_barras ?? "",
                  precio: valorEditable(v.precio),
                  costo: valorEditable(v.costo),
                  stock_minimo: valorEditable(v.stock_minimo),
                }}
              />
            )}
          </article>
        ))}
      </section>

      {editar && (
        <section aria-labelledby="nueva" className="space-y-3">
          <h2 id="nueva" className="text-lg font-semibold">Agregar variante</h2>
          <FormularioVariante productoId={producto.id} verCostos={verCostos} />
        </section>
      )}
    </>
  );
}
