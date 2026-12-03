import Link from "next/link";
import { redirect } from "next/navigation";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { obtenerConfiguracionVentas } from "@/server/negocio/ventas";
import { FormularioVentas } from "./formulario";

export default async function PaginaConfiguracionVentas() {
  const contexto = await exigirContexto();
  if (!puede(contexto.usuario.rol, "ventas:configurar")) redirect("/panel");
  const configuracion = await obtenerConfiguracionVentas(contexto);
  return (
    <>
      <h1 className="text-2xl font-bold">Configurar ventas</h1>
      <p>
        <Link href="/configuracion/cajas" className="underline">Administrar cajas</Link>
      </p>
      <FormularioVentas configuracion={configuracion} />
    </>
  );
}
