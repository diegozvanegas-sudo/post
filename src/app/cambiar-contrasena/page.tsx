import { redirect } from "next/navigation";
import { salirAccion } from "@/app/acciones/sesion";
import { tokensDeMarca } from "@/lib/marca";
import { obtenerContexto } from "@/server/auth/contexto";
import { FormularioCambioContrasena } from "./formulario";

export default async function CambiarContrasena() {
  const contexto = await obtenerContexto();
  if (!contexto) redirect("/ingresar");
  const { negocio, usuario } = contexto;
  return (
    <main data-tema={negocio.marca.tema} style={tokensDeMarca(negocio.marca)} className="lienzo flex items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4">
        <h1 className="text-2xl font-bold">Cambia tu contraseña</h1>
        {usuario.debeCambiarContrasena && (
          <p>Por seguridad, reemplaza la contraseña temporal antes de continuar en {negocio.nombre}.</p>
        )}
        <FormularioCambioContrasena />
        <form action={salirAccion}>
          <button className="cursor-pointer underline">Salir</button>
        </form>
      </div>
    </main>
  );
}
