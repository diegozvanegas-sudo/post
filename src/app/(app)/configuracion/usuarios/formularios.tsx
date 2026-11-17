"use client";

import { useActionState } from "react";
import { ajustesUsuariosAccion, cambiarActivoAccion, crearUsuarioAccion, restablecerContrasenaAccion } from "@/app/acciones/configuracion";
import { Aviso } from "../aviso";
import { BotonRestablecer } from "./restablecer";

export function RestablecerUsuario({ usuarioId, nombre }: { usuarioId: string; nombre: string }) {
  return <BotonRestablecer nombre={nombre} restablecer={() => restablecerContrasenaAccion(usuarioId)} />;
}

export function FormularioUsuario({ roles }: { roles: { valor: string; nombre: string }[] }) {
  const [estado, accion, enviando] = useActionState(crearUsuarioAccion, {});
  const valores = estado.valores;
  return (
    <form key={JSON.stringify(valores)} action={accion} className="max-w-lg space-y-4">
      <label className="block font-medium">
        Nombre
        <input name="nombre" defaultValue={valores?.nombre} required maxLength={120} autoComplete="off" className="campo" />
      </label>
      <label className="block font-medium">
        Correo
        <input name="email" type="email" defaultValue={valores?.email} required autoComplete="off" className="campo" />
      </label>
      <label className="block font-medium">
        Contraseña inicial (mínimo 10 caracteres)
        <input name="contrasena" type="password" required minLength={10} autoComplete="new-password" className="campo" />
      </label>
      <label className="block font-medium">
        Rol
        <select name="rol" defaultValue={valores?.rol ?? "cajero"} className="campo">
          {roles.map((rol) => <option key={rol.valor} value={rol.valor}>{rol.nombre}</option>)}
        </select>
      </label>
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>{enviando ? "Agregando…" : "Agregar usuario"}</button>
    </form>
  );
}

export function BotonEstado({ usuarioId, nombre, activo }: { usuarioId: string; nombre: string; activo: boolean }) {
  const [estado, accion, enviando] = useActionState(cambiarActivoAccion.bind(null, usuarioId, !activo), {});
  return (
    <form action={accion}>
      <button className="boton-secundario" disabled={enviando} aria-label={`${activo ? "Desactivar" : "Activar"} a ${nombre}`}>
        {activo ? "Desactivar" : "Activar"}
      </button>
      {estado.error && <Aviso estado={estado} />}
    </form>
  );
}

export function FormularioAjustesUsuarios({ cambiarContrasenaInicial }: { cambiarContrasenaInicial: boolean }) {
  const [estado, accion, enviando] = useActionState(ajustesUsuariosAccion, {});
  return (
    <form action={accion} className="max-w-lg space-y-3">
      <label className="flex min-h-11 items-center gap-2 font-medium">
        <input name="cambiarContrasenaInicial" type="checkbox" defaultChecked={cambiarContrasenaInicial} aria-describedby="ayuda-contrasena-inicial" className="size-5" />
        Pedir a cada usuario nuevo que cambie su contraseña al primer ingreso
      </label>
      <p id="ayuda-contrasena-inicial" className="text-suave">
        Recomendado: así solo esa persona conoce su contraseña. Aplica a los usuarios que se creen desde ahora.
      </p>
      <Aviso estado={estado} />
      <button className="boton-secundario" disabled={enviando}>{enviando ? "Guardando…" : "Guardar ajustes"}</button>
    </form>
  );
}
