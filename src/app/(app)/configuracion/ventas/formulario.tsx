"use client";

import { useActionState } from "react";
import { Aviso } from "@/app/(app)/configuracion/aviso";
import { configurarVentasAccion } from "@/app/acciones/caja";

export function FormularioVentas({ venderSinExistencias }: { venderSinExistencias: boolean }) {
  const [estado, accion, enviando] = useActionState(configurarVentasAccion, {});
  return (
    <form action={accion} className="max-w-lg space-y-4">
      <label className="flex min-h-11 items-center gap-2 font-medium">
        <input name="venderSinExistencias" type="checkbox" defaultChecked={venderSinExistencias} className="size-5" />
        Permitir vender sin existencias
      </label>
      <p className="text-suave">
        Si lo permites, la venta se registra y queda marcada para revisión. Si no, la caja la rechaza cuando hay conexión.
        Una venta hecha sin conexión siempre se acepta, porque ya se cobró.
      </p>
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : "Guardar"}</button>
    </form>
  );
}
