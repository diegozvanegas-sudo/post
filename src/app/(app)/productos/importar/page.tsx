import Link from "next/link";
import { redirect } from "next/navigation";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { FormularioImportar } from "../formularios";

export default async function PaginaImportar() {
  const { usuario } = await exigirContexto();
  if (!puede(usuario.rol, "catalogo:editar")) redirect("/productos");
  return (
    <>
      <Link href="/productos" className="underline">Volver a productos</Link>
      <h1 className="text-2xl font-bold">Importar productos</h1>
      <ol className="max-w-2xl list-decimal space-y-1 ps-6">
        <li><a href="/plantilla-productos.csv" download className="underline">Descarga la plantilla</a> y llénala en Excel.</li>
        <li>Escribe los valores sin separador de miles, por ejemplo 1500 o 1500,50.</li>
        <li>Para varias variantes de un producto, repite su nombre en varias filas.</li>
        <li>Guárdala como CSV y usa <strong>Revisar archivo</strong> antes de importar.</li>
      </ol>
      <p>Si una fila tiene un error no se guarda nada, así que puedes corregir el archivo y volver a subirlo.</p>
      <FormularioImportar />
    </>
  );
}
