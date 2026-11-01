import { redirect } from "next/navigation";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { FormularioMarca } from "./formulario";

export default async function PaginaMarca() {
  const { usuario, negocio } = await exigirContexto();
  if (!puede(usuario.rol, "marca:editar")) redirect("/panel");
  return (
    <>
      <h1 className="text-2xl font-bold">Marca del negocio</h1>
      <FormularioMarca marca={negocio.marca} />
    </>
  );
}
