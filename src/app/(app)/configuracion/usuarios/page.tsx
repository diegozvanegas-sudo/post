import { redirect } from "next/navigation";
import { NOMBRE_ROL, puede, puedeGestionarRol, ROLES } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { listarUsuarios } from "@/server/negocio/usuarios";
import { BotonEstado, FormularioUsuario, RestablecerUsuario } from "./formularios";

export default async function PaginaUsuarios() {
  const contexto = await exigirContexto();
  const { usuario } = contexto;
  if (!puede(usuario.rol, "usuarios:gestionar")) redirect("/panel");
  const usuarios = await listarUsuarios(contexto);
  const rolesPermitidos = ROLES.filter((rol) => puedeGestionarRol(usuario.rol, rol));

  return (
    <>
      <h1 className="text-2xl font-bold">Usuarios</h1>
      <div className="relative overflow-x-auto">
        <table className="w-full text-left">
          <thead>
            <tr className="border-b border-linea">
              <th scope="col" className="p-2">Nombre</th>
              <th scope="col" className="p-2">Correo</th>
              <th scope="col" className="p-2">Rol</th>
              <th scope="col" className="p-2">Estado</th>
              <th scope="col" className="p-2"><span className="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            {usuarios.map((fila) => (
              <tr key={fila.id} className="border-b border-linea">
                <td className="p-2">{fila.nombre}</td>
                <td className="p-2">{fila.email}</td>
                <td className="p-2">{NOMBRE_ROL[fila.rol]}</td>
                <td className="p-2">{fila.activo ? "Activo" : "Inactivo"}</td>
                <td className="p-2">
                  {fila.id !== usuario.id && puedeGestionarRol(usuario.rol, fila.rol) && (
                    <div className="space-y-2">
                      <BotonEstado usuarioId={fila.id} nombre={fila.nombre} activo={fila.activo} />
                      <RestablecerUsuario usuarioId={fila.id} nombre={fila.nombre} />
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section aria-labelledby="nuevo" className="space-y-3">
        <h2 id="nuevo" className="text-lg font-semibold">Agregar usuario</h2>
        <FormularioUsuario roles={rolesPermitidos.map((rol) => ({ valor: rol, nombre: NOMBRE_ROL[rol] }))} />
      </section>
    </>
  );
}
