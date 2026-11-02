"use client";

import { useActionState, useEffect, useState } from "react";
import { Aviso } from "@/app/(app)/configuracion/aviso";
import { abrirTurnoAccion, cerrarTurnoAccion, movimientoCajaAccion } from "@/app/acciones/caja";
import { AlmacenLocal } from "@/lib/almacen-local";

export function FormularioAbrir({ cajaId, nombre }: { cajaId: string; nombre: string }) {
  const [estado, accion, enviando] = useActionState(abrirTurnoAccion, {});
  return (
    <form key={JSON.stringify(estado.valores)} action={accion} className="space-y-3">
      <input type="hidden" name="cajaId" value={cajaId} />
      <label className="block font-medium">
        Dinero inicial en {nombre}
        <input name="base" required inputMode="decimal" defaultValue={estado.valores?.base} className="campo" />
      </label>
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>{enviando ? "Abriendo…" : `Abrir ${nombre}`}</button>
    </form>
  );
}

export function FormularioMovimiento({ turnoId, operacionId, nombre }: { turnoId: string; operacionId: string; nombre: string }) {
  const [estado, accion, enviando] = useActionState(movimientoCajaAccion, {});
  const v = estado.valores;
  return (
    <form key={`${operacionId}${JSON.stringify(v)}`} action={accion} className="space-y-3">
      <input type="hidden" name="turnoId" value={turnoId} />
      <input type="hidden" name="operacionId" value={v?.operacionId ?? operacionId} />
      <div className="grid grid-cols-2 gap-3">
        <label className="block font-medium">
          Tipo
          <select name="tipo" defaultValue={v?.tipo ?? "retiro"} className="campo">
            <option value="retiro">Retiro</option>
            <option value="ingreso">Ingreso</option>
          </select>
        </label>
        <label className="block font-medium">
          Valor
          <input name="valor" required inputMode="decimal" defaultValue={v?.valor} className="campo" />
        </label>
      </div>
      <label className="block font-medium">
        Motivo
        <input name="motivo" required minLength={3} maxLength={300} defaultValue={v?.motivo} className="campo" />
      </label>
      <Aviso estado={estado} />
      <button className="boton-secundario" disabled={enviando}>{`Registrar en ${nombre}`}</button>
    </form>
  );
}

export function FormularioCerrar(props: { turnoId: string; nombre: string; tenantId: string; usuarioId: string }) {
  const [estado, accion, enviando] = useActionState(cerrarTurnoAccion, {});
  const [pendientes, setPendientes] = useState(0);
  const { tenantId, usuarioId } = props;

  // Cerrar con ventas sin subir dejaría por fuera del arqueo dinero que ya está en la caja.
  useEffect(() => {
    new AlmacenLocal(tenantId, usuarioId)
      .listarCola()
      .then((cola) => setPendientes(cola.filter((f) => !f.rechazo).length))
      .catch(() => undefined);
  }, [tenantId, usuarioId]);

  return (
    <form key={JSON.stringify(estado.valores)} action={accion} className="space-y-3">
      <input type="hidden" name="turnoId" value={props.turnoId} />
      <label className="block font-medium">
        Dinero contado en {props.nombre}
        <input name="contado" required inputMode="decimal" defaultValue={estado.valores?.contado} className="campo" />
      </label>
      <label className="block font-medium">
        Notas (opcional)
        <input name="notas" maxLength={300} defaultValue={estado.valores?.notas} className="campo" />
      </label>
      {pendientes > 0 && (
        <p role="alert" className="text-error">
          Este dispositivo tiene {pendientes} ventas por sincronizar. Abre la caja con conexión y espera a que suban antes de cerrar.
        </p>
      )}
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando || pendientes > 0}>{enviando ? "Cerrando…" : `Cerrar ${props.nombre}`}</button>
    </form>
  );
}
