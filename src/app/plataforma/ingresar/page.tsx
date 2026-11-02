import { redirect } from "next/navigation";
import { obtenerAdministrador } from "@/server/plataforma/contexto";
import { FormularioIngresoPlataforma } from "./formulario";

export default async function IngresarPlataforma() {
  if (await obtenerAdministrador()) redirect("/plataforma");
  return (
    <main className="lienzo flex items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4">
        <h1 className="text-2xl font-bold">Administración de la plataforma</h1>
        <FormularioIngresoPlataforma />
      </div>
    </main>
  );
}
