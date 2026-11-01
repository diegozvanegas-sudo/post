"use client";

import { useActionState } from "react";
import { ingresarAccion } from "@/app/acciones/sesion";

export function FormularioIngreso({ slug }: { slug: string }) {
  const [estado, accion, enviando] = useActionState(ingresarAccion.bind(null, slug), {});
  return (
    <form action={accion} className="space-y-4">
      <label className="block font-medium">
        Correo
        <input name="email" type="email" required autoComplete="username" autoFocus className="campo" />
      </label>
      <label className="block font-medium">
        Contraseña
        <input name="contrasena" type="password" required autoComplete="current-password" className="campo" />
      </label>
      {estado.error && <p role="alert" className="text-error">{estado.error}</p>}
      <button className="boton w-full" disabled={enviando}>{enviando ? "Ingresando…" : "Ingresar"}</button>
    </form>
  );
}
