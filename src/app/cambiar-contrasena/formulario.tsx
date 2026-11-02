"use client";

import { useActionState } from "react";
import { cambiarContrasenaAccion } from "@/app/acciones/sesion";

export function FormularioCambioContrasena() {
  const [estado, accion, enviando] = useActionState(cambiarContrasenaAccion, {});
  return (
    <form action={accion} className="space-y-4">
      <label className="block font-medium">
        Contraseña actual
        <input name="actual" type="password" required autoComplete="current-password" autoFocus className="campo" />
      </label>
      <label className="block font-medium">
        Contraseña nueva (mínimo 10 caracteres)
        <input name="nueva" type="password" required minLength={10} autoComplete="new-password" className="campo" />
      </label>
      <label className="block font-medium">
        Repite la contraseña nueva
        <input name="confirmacion" type="password" required minLength={10} autoComplete="new-password" className="campo" />
      </label>
      {estado.error && <p role="alert" className="text-error">{estado.error}</p>}
      <button className="boton w-full" disabled={enviando}>{enviando ? "Guardando…" : "Cambiar contraseña"}</button>
    </form>
  );
}
