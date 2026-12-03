"use client";

import { useActionState } from "react";
import { cambiarActivoCajaAccion, crearCajaAccion, renombrarCajaAccion } from "@/app/acciones/cajas";
import { Aviso } from "../aviso";

export function FormularioCaja({ sucursales }: { sucursales: { id: string; nombre: string }[] }) {
  const [estado, accion, enviando] = useActionState(crearCajaAccion, {});
  const valores = estado.valores;
  return (
    <form key={JSON.stringify(valores)} action={accion} className="max-w-lg space-y-4">
      <label className="block font-medium">
        Nombre de la caja
        <input name="nombre" defaultValue={valores?.nombre} required maxLength={60} autoComplete="off" className="campo" />
      </label>
      {sucursales.length > 0 && (
        <label className="block font-medium">
          Sucursal
          <select name="sucursalId" defaultValue={valores?.sucursalId ?? sucursales[0].id} className="campo">
            {sucursales.map((s) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
          </select>
        </label>
      )}
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>{enviando ? "Agregando…" : "Agregar caja"}</button>
    </form>
  );
}

export function RenombrarCaja({ cajaId, nombre }: { cajaId: string; nombre: string }) {
  const [estado, accion, enviando] = useActionState(renombrarCajaAccion.bind(null, cajaId), {});
  return (
    <form key={nombre + JSON.stringify(estado.valores)} action={accion} className="flex flex-wrap items-end gap-2">
      <label className="block min-w-0 flex-1 font-medium">
        Nombre
        <input name="nombre" defaultValue={estado.valores?.nombre ?? nombre} required maxLength={60} autoComplete="off" aria-label={`Nombre de ${nombre}`} className="campo" />
      </label>
      <button className="boton-secundario" disabled={enviando} aria-label={`Guardar el nombre de ${nombre}`}>
        {enviando ? "Guardando…" : "Guardar"}
      </button>
      <div className="w-full"><Aviso estado={estado} /></div>
    </form>
  );
}

export function BotonEstadoCaja({ cajaId, nombre, activo }: { cajaId: string; nombre: string; activo: boolean }) {
  const [estado, accion, enviando] = useActionState(cambiarActivoCajaAccion.bind(null, cajaId, !activo), {});
  return (
    <form action={accion} className="space-y-2">
      <button className="boton-secundario" disabled={enviando} aria-label={`${activo ? "Desactivar" : "Activar"} ${nombre}`}>
        {activo ? "Desactivar" : "Activar"}
      </button>
      {estado.error && <Aviso estado={estado} />}
    </form>
  );
}
