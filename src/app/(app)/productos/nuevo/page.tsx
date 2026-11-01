import { redirect } from "next/navigation";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { listarCategorias, listarImpuestos } from "@/server/negocio/catalogo";
import { FormularioProductoNuevo } from "../formularios";

export default async function PaginaNuevoProducto() {
  const contexto = await exigirContexto();
  if (!puede(contexto.usuario.rol, "catalogo:editar")) redirect("/productos");
  const [categorias, impuestos] = [await listarCategorias(contexto), await listarImpuestos(contexto)];
  return (
    <>
      <h1 className="text-2xl font-bold">Nuevo producto</h1>
      <FormularioProductoNuevo
        categorias={categorias.filter((c) => c.activo)}
        impuestos={impuestos.filter((i) => i.activo)}
      />
    </>
  );
}
