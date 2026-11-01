"use client";

import { useActionState } from "react";
import { guardarMarcaAccion } from "@/app/acciones/configuracion";
import { TIPOGRAFIAS, type Marca } from "@/lib/marca";
import { Aviso } from "../aviso";

export function FormularioMarca({ marca }: { marca: Marca }) {
  const [estado, accion, enviando] = useActionState(guardarMarcaAccion, {});
  const valores = { ...marca, ...estado.valores };
  return (
    <form key={JSON.stringify(valores)} action={accion} className="max-w-lg space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <label className="block font-medium">
          Color principal
          <input name="colorPrimario" type="color" defaultValue={valores.colorPrimario} className="campo" />
        </label>
        <label className="block font-medium">
          Color secundario
          <input name="colorSecundario" type="color" defaultValue={valores.colorSecundario} className="campo" />
        </label>
        <label className="block font-medium">
          Tema
          <select name="tema" defaultValue={valores.tema} className="campo">
            <option value="claro">Claro</option>
            <option value="oscuro">Oscuro</option>
          </select>
        </label>
        <label className="block font-medium">
          Tipografía
          <select name="tipografia" defaultValue={valores.tipografia} className="campo">
            {Object.entries(TIPOGRAFIAS).map(([valor, { etiqueta }]) => (
              <option key={valor} value={valor}>{etiqueta}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="block font-medium">
        Dirección del logo (https)
        <input name="logoUrl" type="url" defaultValue={valores.logoUrl} className="campo" />
      </label>
      <label className="block font-medium">
        Encabezado del recibo
        <textarea name="reciboEncabezado" rows={2} maxLength={300} defaultValue={valores.reciboEncabezado} className="campo" />
      </label>
      <label className="block font-medium">
        Pie del recibo
        <textarea name="reciboPie" rows={2} maxLength={300} defaultValue={valores.reciboPie} className="campo" />
      </label>
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : "Guardar marca"}</button>
    </form>
  );
}
