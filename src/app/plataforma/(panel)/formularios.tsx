"use client";

import { useActionState } from "react";
import { cambiarActivoNegocioAccion, crearNegocioAccion, restablecerDuenoAccion } from "@/app/acciones/plataforma";
import { Aviso } from "@/app/(app)/configuracion/aviso";
import { BotonRestablecer } from "@/app/(app)/configuracion/usuarios/restablecer";

export function RestablecerDueno({ id, nombre }: { id: string; nombre: string }) {
  return <BotonRestablecer nombre={`el dueño de ${nombre}`} restablecer={() => restablecerDuenoAccion(id)} />;
}

export function FormularioNegocio() {
  const [estado, accion, enviando] = useActionState(crearNegocioAccion, {});
  const v = estado.valores;
  return (
    <div className="space-y-4">
      {estado.creado && (
        <div role="status" className="max-w-lg space-y-2 rounded-lg border-s-4 border-marca2 bg-superficie p-4">
          <h3 className="font-semibold">{estado.creado.nombre} quedó creado</h3>
          <p><strong>Guarda esta contraseña ahora: no se vuelve a mostrar.</strong> El dueño deberá cambiarla al entrar.</p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
            <dt>Entrada</dt>
            <dd className="break-all">/ingresar/{estado.creado.codigo}</dd>
            <dt>Correo</dt>
            <dd className="break-all">{estado.creado.correo}</dd>
            <dt>Contraseña</dt>
            <dd className="break-all font-mono">{estado.creado.contrasena}</dd>
          </dl>
        </div>
      )}
      <form key={JSON.stringify(v)} action={accion} className="max-w-lg space-y-4">
        <label className="block font-medium">
          Nombre del negocio
          <input name="nombre" required maxLength={120} defaultValue={v?.nombre} autoComplete="off" className="campo" />
        </label>
        <label className="block font-medium">
          Código de entrada (minúsculas, números y guiones)
          <input name="codigo" required maxLength={50} pattern="[a-z0-9]+(-[a-z0-9]+)*" defaultValue={v?.codigo} autoCapitalize="none" autoComplete="off" className="campo" />
        </label>
        <label className="block font-medium">
          Perfil
          <select name="perfil" defaultValue={v?.perfil ?? "tienda"} className="campo">
            <option value="tienda">Tienda</option>
            <option value="distribuidora">Distribuidora</option>
            <option value="personalizado">Personalizado</option>
          </select>
        </label>
        <label className="block font-medium">
          Nombre del dueño
          <input name="duenoNombre" required maxLength={120} defaultValue={v?.duenoNombre} autoComplete="off" className="campo" />
        </label>
        <label className="block font-medium">
          Correo del dueño
          <input name="duenoEmail" type="email" required defaultValue={v?.duenoEmail} autoComplete="off" className="campo" />
        </label>
        {estado.error && <p role="alert" className="text-error">{estado.error}</p>}
        <button className="boton" disabled={enviando}>{enviando ? "Creando…" : "Crear negocio"}</button>
      </form>
    </div>
  );
}

export function BotonEstadoNegocio({ id, nombre, activo }: { id: string; nombre: string; activo: boolean }) {
  const [estado, accion, enviando] = useActionState(cambiarActivoNegocioAccion.bind(null, id, !activo), {});
  return (
    <form action={accion}>
      <button className="boton-secundario" disabled={enviando} aria-label={`${activo ? "Desactivar" : "Activar"} ${nombre}`}>
        {activo ? "Desactivar" : "Activar"}
      </button>
      {estado.error && <Aviso estado={estado} />}
    </form>
  );
}
