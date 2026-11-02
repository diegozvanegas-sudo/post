import Link from "next/link";
import { LimpiarSinConexion } from "@/app/limpiar-sin-conexion";
import { tokensDeMarca } from "@/lib/marca";
import { buscarNegocioPublico } from "@/server/auth/sesiones";
import { FormularioIngreso } from "./formulario";

export default async function IngresarNegocio({ params }: PageProps<"/ingresar/[negocio]">) {
  const { negocio: slug } = await params;
  const negocio = await buscarNegocioPublico(decodeURIComponent(slug));

  if (!negocio) {
    return (
      <main className="lienzo flex items-center justify-center p-4">
        <div className="w-full max-w-sm space-y-4">
          <h1 className="text-2xl font-bold">No encontramos ese negocio</h1>
          <p>Revisa el código e inténtalo de nuevo.</p>
          <Link href="/ingresar" className="underline">Volver</Link>
        </div>
      </main>
    );
  }

  return (
    <main data-tema={negocio.marca.tema} style={tokensDeMarca(negocio.marca)} className="lienzo flex items-center justify-center p-4">
      <LimpiarSinConexion />
      <div className="w-full max-w-sm space-y-4">
        {negocio.marca.logoUrl && (
          // eslint-disable-next-line @next/next/no-img-element -- cada negocio usa su propio dominio de imágenes
          <img src={negocio.marca.logoUrl} alt="" className="h-16 w-auto" />
        )}
        <h1 className="text-2xl font-bold">{negocio.nombre}</h1>
        <FormularioIngreso slug={negocio.slug} />
      </div>
    </main>
  );
}
