import Link from "next/link";
import { NOMBRE_ROL, puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { obtenerEstructura } from "@/server/negocio/estructura";

const NOMBRE_PERFIL = { tienda: "Tienda", distribuidora: "Distribuidora", personalizado: "Personalizado" };

export default async function Panel() {
  const contexto = await exigirContexto();
  const estructura = await obtenerEstructura(contexto);
  const grupos = [
    { titulo: "Sucursales", filas: estructura.sucursales },
    { titulo: "Bodegas", filas: estructura.bodegas },
    { titulo: "Cajas", filas: estructura.cajas },
  ];

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold">Hola, {contexto.usuario.nombre}</h1>
        <p className="text-suave">
          {NOMBRE_ROL[contexto.usuario.rol]} · Perfil: {NOMBRE_PERFIL[contexto.negocio.perfil]}
        </p>
      </div>
      <section aria-labelledby="estructura" className="space-y-3">
        <h2 id="estructura" className="text-lg font-semibold">Tu negocio</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {grupos.map((grupo) => (
            <div key={grupo.titulo} className="rounded-lg border-t-4 border-marca2 bg-superficie p-4">
              <h3 className="font-semibold">{grupo.titulo}</h3>
              <ul className="mt-2 text-suave">
                {grupo.filas.map((fila) => <li key={fila.id}>{fila.nombre}</li>)}
              </ul>
            </div>
          ))}
        </div>
        {puede(contexto.usuario.rol, "ventas:configurar") && (
          <p>
            <Link href="/configuracion/cajas" className="underline">Administrar cajas</Link>
          </p>
        )}
      </section>
    </>
  );
}
