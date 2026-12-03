"use client";

import { useActionState } from "react";
import { CampoDinero } from "@/app/(app)/campo-dinero";
import { Aviso } from "@/app/(app)/configuracion/aviso";
import { configurarVentasAccion } from "@/app/acciones/caja";
import { MEDIOS_PAGO, NOMBRE_MEDIO, textoPorcentaje } from "@/lib/calculo-venta";
import { zonasDisponibles } from "@/lib/fechas";
import type { ConfiguracionVentas } from "@/server/negocio/ventas";

export function FormularioVentas({ configuracion }: { configuracion: ConfiguracionVentas }) {
  const [estado, accion, enviando] = useActionState(configurarVentasAccion, {});
  const v = estado.error ? estado.valores : undefined;
  const marcada = (campo: string, guardada: boolean) => (v ? v[campo] === "on" : guardada);
  return (
    <form key={JSON.stringify(v ?? configuracion)} action={accion} className="max-w-2xl space-y-8">
      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">Medios de pago y cierre</legend>
        <p className="text-suave">El efectivo siempre está. Al cerrar la caja se cuenta cada medio que recibes.</p>
        <div className="flex flex-wrap gap-x-6">
          {MEDIOS_PAGO.map((m) => (
            <label key={m} className="flex min-h-11 items-center gap-2 font-medium">
              <input
                name="mediosPago"
                value={m}
                type="checkbox"
                disabled={m === "efectivo"}
                defaultChecked={m === "efectivo" || configuracion.medios_pago.includes(m)}
                className="size-5"
              />
              {NOMBRE_MEDIO[m]}
            </label>
          ))}
        </div>
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input name="cierreACiegas" type="checkbox" defaultChecked={marcada("cierreACiegas", configuracion.cierre_a_ciegas)} className="size-5" />
          Cierre a ciegas: quien cierra no ve lo esperado antes de contar
        </label>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">Descuentos</legend>
        <p className="text-suave">El dueño y el administrador siempre pueden descontar, sin tope.</p>
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input name="cajeroDescuenta" type="checkbox" defaultChecked={marcada("cajeroDescuenta", configuracion.cajero_descuenta)} className="size-5" />
          El cajero puede dar descuentos
        </label>
        <div>
          <label className="block max-w-xs font-medium">
            Descuento máximo del cajero, en porcentaje
            <input
              name="descuentoMaximoCajero"
              inputMode="decimal"
              defaultValue={v ? v.descuentoMaximoCajero : (configuracion.descuento_maximo_cajero ? textoPorcentaje(configuracion.descuento_maximo_cajero) : "")}
              aria-describedby="ayuda-descuento"
              className="campo"
            />
          </label>
          <p id="ayuda-descuento" className="text-suave">Sobre el valor de la venta antes de descuentos. Vacío, sin tope.</p>
        </div>
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input
            name="motivoDescuentoObligatorio"
            type="checkbox"
            defaultChecked={marcada("motivoDescuentoObligatorio", configuracion.motivo_descuento_obligatorio)}
            className="size-5"
          />
          Exigir el motivo de cada descuento
        </label>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">Existencias</legend>
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input name="venderSinExistencias" type="checkbox" defaultChecked={marcada("venderSinExistencias", configuracion.vender_sin_existencias)} className="size-5" />
          Permitir vender sin existencias
        </label>
        <p className="text-suave">
          Si lo permites, la venta se registra y queda marcada para revisión. Si no, la caja la rechaza cuando hay conexión.
          Una venta hecha sin conexión siempre se acepta, porque ya se cobró.
        </p>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">Productos con precio libre, como Varios</legend>
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input
            name="notaPrecioLibreObligatoria"
            type="checkbox"
            defaultChecked={marcada("notaPrecioLibreObligatoria", configuracion.precio_libre_nota_obligatoria)}
            className="size-5"
          />
          Exigir que el cajero escriba qué vendió
        </label>
        <div>
          <label className="block font-medium">
            Revisar las ventas de precio libre por encima de
            <CampoDinero name="topePrecioLibre" defaultValue={v ? v.topePrecioLibre : (configuracion.precio_libre_tope ?? "")} aria-describedby="ayuda-tope" />
          </label>
          <p id="ayuda-tope" className="text-suave">
            La venta se registra igual y queda por revisar. Déjalo vacío para no revisarlas.
          </p>
        </div>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">Devoluciones y cambios cuando no estás</legend>
        <p className="text-suave">El dueño y el administrador siempre pueden devolver y anular. Anular sigue siendo solo de ellos.</p>
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input name="cajeroDevuelve" type="checkbox" defaultChecked={marcada("cajeroDevuelve", configuracion.cajero_devuelve)} className="size-5" />
          El cajero puede devolver productos
        </label>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block font-medium">
              Plazo en días
              <input
                name="plazoDevolucionCajeroDias"
                inputMode="numeric"
                required
                defaultValue={v ? v.plazoDevolucionCajeroDias : String(configuracion.plazo_devolucion_cajero_dias)}
                aria-describedby="ayuda-plazo"
                className="campo"
              />
            </label>
            <p id="ayuda-plazo" className="text-suave">0 permite solo las ventas de hoy.</p>
          </div>
          <div>
            <label className="block font-medium">
              Valor máximo por devolución
              <CampoDinero
                name="topeDevolucionCajero"
                defaultValue={v ? v.topeDevolucionCajero : (configuracion.tope_devolucion_cajero ?? "")}
                aria-describedby="ayuda-tope-devolucion"
              />
            </label>
            <p id="ayuda-tope-devolucion" className="text-suave">Vacío, sin límite.</p>
          </div>
        </div>
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input
            name="revisarDevolucionesCajero"
            type="checkbox"
            defaultChecked={marcada("revisarDevolucionesCajero", configuracion.revisar_devoluciones_cajero)}
            className="size-5"
          />
          Dejar por revisar cada devolución del cajero
        </label>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">Cambios de producto</legend>
        <p className="text-suave">
          Desde una venta, <strong>Cambiar productos</strong> devuelve lo que el cliente trae y cobra la diferencia con lo nuevo, en un solo paso.
          Puede hacerlo quien puede devolver, con sus mismos límites.
        </p>
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input name="permitirCambios" type="checkbox" defaultChecked={marcada("permitirCambios", configuracion.permitir_cambios)} className="size-5" />
          Permitir cambios de producto
        </label>
        <label className="flex min-h-11 items-center gap-2 font-medium">
          <input
            name="cambioDevuelveDinero"
            type="checkbox"
            defaultChecked={marcada("cambioDevuelveDinero", configuracion.cambio_devuelve_dinero)}
            className="size-5"
          />
          Si lo nuevo vale menos, entregar la diferencia en efectivo
        </label>
        <p className="text-suave">Si lo desmarcas, lo nuevo debe valer al menos lo que devuelve el cliente.</p>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">Productos por peso</legend>
        <label className="block max-w-sm font-medium">
          Redondeo de productos por peso
          <select
            name="redondeoFraccion"
            defaultValue={v ? v.redondeoFraccion : String(configuracion.redondeo_fraccion)}
            aria-describedby="ayuda-redondeo"
            className="campo"
          >
            <option value="50">Hacia abajo, a $ 50</option>
            <option value="100">Hacia abajo, a $ 100</option>
            <option value="1">Hacia abajo, al peso</option>
            <option value="0">Sin redondeo (cobra centavos)</option>
          </select>
        </label>
        <p id="ayuda-redondeo" className="text-suave">
          Con cantidades como 0,333 kg el valor puede quedar con centavos, que no se pueden dar de cambio. Se redondea a favor del
          cliente: 0,333 kg a $ 18.900 son $ 6.293,70 y se cobran $ 6.250. Las cantidades enteras no cambian.
        </p>
      </fieldset>

      <fieldset className="space-y-3">
        <legend className="text-lg font-semibold">Zona horaria</legend>
        <label className="block max-w-sm font-medium">
          Zona horaria del negocio
          <select name="zonaHoraria" defaultValue={v ? v.zonaHoraria : configuracion.zona_horaria} aria-describedby="ayuda-zona" className="campo">
            {zonasDisponibles().map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
        </label>
        <p id="ayuda-zona" className="text-suave">Define qué es &quot;hoy&quot; en el resumen y en el plazo de devoluciones, y la hora de recibos y listados.</p>
      </fieldset>

      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : "Guardar"}</button>
    </form>
  );
}
