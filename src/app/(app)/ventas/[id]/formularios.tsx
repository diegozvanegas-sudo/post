"use client";

import { useActionState, useTransition, useState } from "react";
import { Aviso } from "@/app/(app)/configuracion/aviso";
import { anularVentaAccion, devolverVentaAccion, marcarRevisadaAccion } from "@/app/acciones/caja";
import type { EstadoFormulario } from "@/app/acciones/formulario";
import { MEDIOS_PAGO, NOMBRE_MEDIO } from "@/lib/calculo-venta";
import { formatearCantidad } from "@/lib/decimal";

type Medio = (typeof MEDIOS_PAGO)[number];

function CamposComunes({ v, medios }: { v?: Record<string, string>; medios: Medio[] }) {
  return (
    <>
      <label className="block font-medium">
        Motivo
        <input name="motivo" required minLength={3} maxLength={300} defaultValue={v?.motivo} className="campo" />
      </label>
      <label className="block font-medium">
        Cómo se devuelve el dinero
        <select name="medio" defaultValue={v?.medio ?? "efectivo"} className="campo">
          {medios.map((m) => <option key={m} value={m}>{NOMBRE_MEDIO[m]}</option>)}
        </select>
      </label>
    </>
  );
}

export function FormularioAnular({ ventaId, operacionId, medios }: { ventaId: string; operacionId: string; medios: Medio[] }) {
  const [estado, accion, enviando] = useActionState(anularVentaAccion.bind(null, ventaId), {} as EstadoFormulario);
  const v = estado.valores;
  return (
    <form key={`${operacionId}${JSON.stringify(v)}`} action={accion} className="space-y-3">
      <input type="hidden" name="operacionId" value={v?.operacionId ?? operacionId} />
      <p>Devuelve lo que falte, regresa los productos al inventario y conserva la venta original.</p>
      <CamposComunes v={v} medios={medios} />
      <Aviso estado={estado} />
      <button className="boton-secundario" disabled={enviando}>{enviando ? "Anulando…" : "Anular venta"}</button>
    </form>
  );
}

export function FormularioDevolver({
  ventaId,
  operacionId,
  lineas,
  medios,
}: {
  ventaId: string;
  operacionId: string;
  lineas: { id: string; descripcion: string; pendiente: string }[];
  medios: Medio[];
}) {
  const [estado, accion, enviando] = useActionState(devolverVentaAccion.bind(null, ventaId), {} as EstadoFormulario);
  const v = estado.valores;
  return (
    <form key={`${operacionId}${JSON.stringify(v)}`} action={accion} className="space-y-3">
      <input type="hidden" name="operacionId" value={v?.operacionId ?? operacionId} />
      {lineas.map((l) => (
        <label key={l.id} className="block font-medium">
          {l.descripcion}: cantidad a devolver (quedan {formatearCantidad(l.pendiente)})
          <input name={`cantidad_${l.id}`} inputMode="decimal" defaultValue={v?.[`cantidad_${l.id}`]} className="campo" />
        </label>
      ))}
      <CamposComunes v={v} medios={medios} />
      <label className="flex min-h-11 items-center gap-2">
        <input name="reingresa" type="checkbox" defaultChecked={v ? v.reingresa === "on" : true} className="size-5" />
        Los productos vuelven al inventario
      </label>
      <Aviso estado={estado} />
      <button className="boton-secundario" disabled={enviando}>{enviando ? "Registrando…" : "Registrar devolución"}</button>
    </form>
  );
}

export function BotonRevisada({ ventaId }: { ventaId: string }) {
  const [enviando, iniciar] = useTransition();
  const [estado, setEstado] = useState<EstadoFormulario>({});
  return (
    <div className="space-y-2">
      <button
        className="boton-secundario"
        disabled={enviando}
        onClick={() => iniciar(async () => setEstado(await marcarRevisadaAccion(ventaId)))}
      >
        Marcar como revisada
      </button>
      <Aviso estado={estado} />
    </div>
  );
}

export function BotonImprimir() {
  return <button className="boton-secundario no-imprimir" onClick={() => window.print()}>Imprimir recibo</button>;
}
