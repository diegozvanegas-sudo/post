import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE_PLATAFORMA, obtenerAdministrador } from "@/server/plataforma/contexto";
import { sesionPendiente } from "@/server/plataforma/doble-factor";
import { FormularioIngresoPlataforma } from "./formulario";

export default async function IngresarPlataforma() {
  if (await obtenerAdministrador()) redirect("/plataforma");
  const token = (await cookies()).get(COOKIE_PLATAFORMA)?.value;
  if (token && (await sesionPendiente(token))) redirect("/plataforma/verificar");
  return (
    <main className="lienzo flex items-center justify-center p-4">
      <div className="w-full max-w-sm space-y-4">
        <h1 className="text-2xl font-bold">Administración de la plataforma</h1>
        <FormularioIngresoPlataforma />
      </div>
    </main>
  );
}
