import Link from "next/link";
import { redirect } from "next/navigation";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { listarCategorias } from "@/server/negocio/catalogo";
import { BotonActivo, FormularioCategoria } from "../formularios";

export default async function PaginaCategorias() {
  const contexto = await exigirContexto();
  if (!puede(contexto.usuario.rol, "catalogo:editar")) redirect("/productos");
  const categorias = await listarCategorias(contexto);
  return (
    <>
      <Link href="/productos" className="underline">Volver a productos</Link>
      <h1 className="text-2xl font-bold">Categorías</h1>
      {categorias.length === 0 && <p>Aún no hay categorías.</p>}
      <ul className="max-w-md divide-y divide-linea">
        {categorias.map((c) => (
          <li key={c.id} className="flex items-center justify-between gap-3 py-2">
            <span>{c.nombre}{!c.activo && " (inactiva)"}</span>
            <BotonActivo tipo="categoria" id={c.id} nombre={c.nombre} activo={c.activo} />
          </li>
        ))}
      </ul>
      <section aria-labelledby="nueva" className="space-y-3">
        <h2 id="nueva" className="text-lg font-semibold">Agregar categoría</h2>
        <FormularioCategoria />
      </section>
    </>
  );
}
