import Link from "next/link";
import { redirect } from "next/navigation";
import { formatearCantidad } from "@/lib/decimal";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { listarImpuestos } from "@/server/negocio/catalogo";
import { BotonActivo, FormularioImpuesto } from "../formularios";

export default async function PaginaImpuestos() {
  const contexto = await exigirContexto();
  if (!puede(contexto.usuario.rol, "catalogo:editar")) redirect("/productos");
  const impuestos = await listarImpuestos(contexto);
  return (
    <>
      <Link href="/productos" className="underline">Volver a productos</Link>
      <h1 className="text-2xl font-bold">Impuestos</h1>
      <p className="text-suave">Confirma con tu contador qué tarifa corresponde a cada producto.</p>
      <ul className="max-w-md divide-y divide-linea">
        {impuestos.map((i) => (
          <li key={i.id} className="flex items-center justify-between gap-3 py-2">
            <span>{i.nombre} · {formatearCantidad(i.tasa)}%{!i.activo && " (inactivo)"}</span>
            <BotonActivo tipo="impuesto" id={i.id} nombre={i.nombre} activo={i.activo} />
          </li>
        ))}
      </ul>
      <section aria-labelledby="nuevo" className="space-y-3">
        <h2 id="nuevo" className="text-lg font-semibold">Agregar impuesto</h2>
        <FormularioImpuesto />
      </section>
    </>
  );
}
