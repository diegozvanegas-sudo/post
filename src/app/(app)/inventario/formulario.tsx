"use client";

import { useActionState } from "react";
import { registrarAjusteAccion } from "@/app/acciones/catalogo";
import { Aviso } from "@/app/(app)/configuracion/aviso";

export function FormularioAjuste({
  operacionId,
  varianteId,
  bodegas,
}: {
  operacionId: string;
  varianteId: string;
  bodegas: { id: string; nombre: string }[];
}) {
  const [estado, accion, enviando] = useActionState(registrarAjusteAccion, {});
  const v = estado.valores;
  // El identificador evita aplicar dos veces un envío repetido. Cambia con cada ajuste exitoso.
  return (
    <form key={`${operacionId}${JSON.stringify(v)}`} action={accion} className="space-y-4">
      <input type="hidden" name="operacionId" value={v?.operacionId ?? operacionId} />
      <input type="hidden" name="varianteId" value={varianteId} />
      <div className="grid grid-cols-2 gap-4">
        <label className="block font-medium">
          Tipo
          <select name="direccion" defaultValue={v?.direccion ?? "entrada"} className="campo">
            <option value="entrada">Entrada</option>
            <option value="salida">Salida</option>
          </select>
        </label>
        <label className="block font-medium">
          Cantidad
          <input name="cantidad" required inputMode="decimal" defaultValue={v?.cantidad} className="campo" />
        </label>
      </div>
      <label className="block font-medium">
        Bodega
        <select name="bodegaId" defaultValue={v?.bodegaId} className="campo">
          {bodegas.map((b) => <option key={b.id} value={b.id}>{b.nombre}</option>)}
        </select>
      </label>
      <label className="block font-medium">
        Motivo
        <input name="motivo" required minLength={3} maxLength={300} defaultValue={v?.motivo} className="campo" />
      </label>
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>{enviando ? "Registrando…" : "Registrar movimiento"}</button>
    </form>
  );
}
