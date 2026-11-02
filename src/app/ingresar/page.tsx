import { irANegocioAccion } from "@/app/acciones/sesion";
import { LimpiarSinConexion } from "@/app/limpiar-sin-conexion";

export default function Ingresar() {
  return (
    <main className="lienzo flex items-center justify-center p-4">
      <LimpiarSinConexion />
      <form action={irANegocioAccion} className="w-full max-w-sm space-y-4">
        <h1 className="text-2xl font-bold">Ingresar a tu negocio</h1>
        <label className="block font-medium">
          Código del negocio
          <input name="codigo" required autoFocus autoCapitalize="none" autoCorrect="off" className="campo" />
        </label>
        <button className="boton w-full">Continuar</button>
      </form>
    </main>
  );
}
