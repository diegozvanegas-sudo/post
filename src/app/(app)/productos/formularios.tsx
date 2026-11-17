"use client";

import { CampoDinero } from "@/app/(app)/campo-dinero";
import { useActionState } from "react";
import {
  actualizarProductoAccion,
  actualizarVarianteAccion,
  cambiarActivoCategoriaAccion,
  cambiarActivoImpuestoAccion,
  cambiarActivoProductoAccion,
  cambiarActivoVarianteAccion,
  crearCategoriaAccion,
  crearImpuestoAccion,
  crearProductoAccion,
  crearVarianteAccion,
  importarAccion,
} from "@/app/acciones/catalogo";
import { Aviso } from "@/app/(app)/configuracion/aviso";

type Opcion = { id: string; nombre: string };
export type DatosProducto = {
  nombre: string;
  categoria_id: string | null;
  impuesto_id: string;
  unidad: string;
  controla_inventario: boolean;
  precio_libre: boolean;
};
export type DatosVarianteForm = {
  nombre: string;
  sku: string;
  codigo_barras: string;
  precio: string;
  costo: string;
  stock_minimo: string;
};

const UNIDADES: Record<string, string> = {
  unidad: "Unidad",
  kg: "Kilogramo",
  g: "Gramo",
  litro: "Litro",
  ml: "Mililitro",
  metro: "Metro",
  caja: "Caja",
  paca: "Paca",
};

function CamposProducto({
  categorias,
  impuestos,
  valores,
}: {
  categorias: Opcion[];
  impuestos: Opcion[];
  valores: { nombre?: string; categoriaId?: string; impuestoId?: string; unidad?: string; controla: boolean; precioLibre: boolean };
}) {
  return (
    <>
      <label className="block font-medium">
        Nombre del producto
        <input name="nombre" required maxLength={160} defaultValue={valores.nombre} className="campo" />
      </label>
      <div className="grid gap-4 sm:grid-cols-3">
        <label className="block font-medium">
          Categoría
          <select name="categoriaId" defaultValue={valores.categoriaId ?? ""} className="campo">
            <option value="">Sin categoría</option>
            {categorias.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
          </select>
        </label>
        <label className="block font-medium">
          Impuesto
          <select name="impuestoId" required defaultValue={valores.impuestoId} className="campo">
            {impuestos.map((i) => <option key={i.id} value={i.id}>{i.nombre}</option>)}
          </select>
        </label>
        <label className="block font-medium">
          Unidad
          <select name="unidad" defaultValue={valores.unidad ?? "unidad"} className="campo">
            {Object.entries(UNIDADES).map(([valor, nombre]) => <option key={valor} value={valor}>{nombre}</option>)}
          </select>
        </label>
      </div>
      <label className="flex items-center gap-2 font-medium">
        <input name="controlaInventario" type="checkbox" defaultChecked={valores.controla} className="size-5" />
        Controlar inventario
      </label>
      <div>
        <label className="flex items-center gap-2 font-medium">
          <input name="precioLibre" type="checkbox" defaultChecked={valores.precioLibre} aria-describedby="ayuda-precio-libre" className="size-5" />
          Precio libre en la caja
        </label>
        <p id="ayuda-precio-libre" className="text-suave">
          El cajero escribe el precio y qué vendió, como en Varios. El precio del catálogo no se usa.
        </p>
      </div>
    </>
  );
}

function CamposVariante({
  valores,
  verCostos,
  mostrarNombre,
}: {
  valores: Partial<DatosVarianteForm>;
  verCostos: boolean;
  mostrarNombre: boolean;
}) {
  return (
    <div className="grid gap-4 sm:grid-cols-3">
      {mostrarNombre && (
        <label className="block font-medium">
          Variante (talla, color…)
          <input name="nombreVariante" required maxLength={120} defaultValue={valores.nombre} className="campo" />
        </label>
      )}
      <label className="block font-medium">
        Precio con impuesto
        <CampoDinero name="precio" required defaultValue={valores.precio} />
      </label>
      {verCostos && (
        <label className="block font-medium">
          Costo
          <CampoDinero name="costo" defaultValue={valores.costo} />
        </label>
      )}
      <label className="block font-medium">
        Código de barras
        <input name="codigoBarras" maxLength={100} defaultValue={valores.codigo_barras} className="campo" />
      </label>
      <label className="block font-medium">
        SKU
        <input name="sku" maxLength={100} defaultValue={valores.sku} className="campo" />
      </label>
      <label className="block font-medium">
        Stock mínimo
        <input name="stockMinimo" inputMode="decimal" defaultValue={valores.stock_minimo} className="campo" />
      </label>
    </div>
  );
}

export function FormularioProductoNuevo({ categorias, impuestos }: { categorias: Opcion[]; impuestos: Opcion[] }) {
  const [estado, accion, enviando] = useActionState(crearProductoAccion, {});
  const v = estado.valores;
  return (
    <form key={JSON.stringify(v)} action={accion} className="max-w-3xl space-y-4">
      <CamposProducto
        categorias={categorias}
        impuestos={impuestos}
        valores={{
          nombre: v?.nombre,
          categoriaId: v?.categoriaId,
          impuestoId: v?.impuestoId,
          unidad: v?.unidad,
          controla: v ? v.controlaInventario === "on" : true,
          precioLibre: v ? v.precioLibre === "on" : false,
        }}
      />
      <CamposVariante
        verCostos
        mostrarNombre={false}
        valores={{
          precio: v?.precio,
          costo: v?.costo,
          codigo_barras: v?.codigoBarras,
          sku: v?.sku,
          stock_minimo: v?.stockMinimo,
        }}
      />
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>{enviando ? "Creando…" : "Crear producto"}</button>
    </form>
  );
}

export function FormularioProducto({
  id,
  producto,
  categorias,
  impuestos,
}: {
  id: string;
  producto: DatosProducto;
  categorias: Opcion[];
  impuestos: Opcion[];
}) {
  const [estado, accion, enviando] = useActionState(actualizarProductoAccion.bind(null, id), {});
  const v = estado.valores;
  return (
    <form key={JSON.stringify(v ?? producto)} action={accion} className="max-w-3xl space-y-4">
      <CamposProducto
        categorias={categorias}
        impuestos={impuestos}
        valores={{
          nombre: v?.nombre ?? producto.nombre,
          categoriaId: v?.categoriaId ?? producto.categoria_id ?? "",
          impuestoId: v?.impuestoId ?? producto.impuesto_id,
          unidad: v?.unidad ?? producto.unidad,
          controla: v ? v.controlaInventario === "on" : producto.controla_inventario,
          precioLibre: v ? v.precioLibre === "on" : producto.precio_libre,
        }}
      />
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>{enviando ? "Guardando…" : "Guardar producto"}</button>
    </form>
  );
}

export function FormularioVariante({
  productoId,
  varianteId,
  variante,
  verCostos,
}: {
  productoId?: string;
  varianteId?: string;
  variante?: DatosVarianteForm;
  verCostos: boolean;
}) {
  const accionBase = varianteId
    ? actualizarVarianteAccion.bind(null, varianteId)
    : crearVarianteAccion.bind(null, productoId ?? "");
  const [estado, accion, enviando] = useActionState(accionBase, {});
  const v = estado.valores;
  const valores: Partial<DatosVarianteForm> = v
    ? { nombre: v.nombreVariante, sku: v.sku, codigo_barras: v.codigoBarras, precio: v.precio, costo: v.costo, stock_minimo: v.stockMinimo }
    : (variante ?? {});
  return (
    <form key={JSON.stringify(valores)} action={accion} className="space-y-4">
      <CamposVariante valores={valores} verCostos={verCostos} mostrarNombre />
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>
        {enviando ? "Guardando…" : varianteId ? "Guardar variante" : "Agregar variante"}
      </button>
    </form>
  );
}

const ACCIONES_ESTADO = {
  producto: cambiarActivoProductoAccion,
  variante: cambiarActivoVarianteAccion,
  categoria: cambiarActivoCategoriaAccion,
  impuesto: cambiarActivoImpuestoAccion,
};

export function BotonActivo({
  tipo,
  id,
  nombre,
  activo,
}: {
  tipo: keyof typeof ACCIONES_ESTADO;
  id: string;
  nombre: string;
  activo: boolean;
}) {
  const [estado, accion, enviando] = useActionState(ACCIONES_ESTADO[tipo].bind(null, id, !activo), {});
  return (
    <form action={accion}>
      <button className="boton-secundario" disabled={enviando} aria-label={`${activo ? "Desactivar" : "Activar"} ${nombre}`}>
        {activo ? "Desactivar" : "Activar"}
      </button>
      {estado.error && <Aviso estado={estado} />}
    </form>
  );
}

export function FormularioCategoria() {
  const [estado, accion, enviando] = useActionState(crearCategoriaAccion, {});
  return (
    <form key={JSON.stringify(estado.valores)} action={accion} className="max-w-md space-y-4">
      <label className="block font-medium">
        Nombre
        <input name="nombre" required maxLength={160} defaultValue={estado.valores?.nombre} className="campo" />
      </label>
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>Agregar categoría</button>
    </form>
  );
}

export function FormularioImpuesto() {
  const [estado, accion, enviando] = useActionState(crearImpuestoAccion, {});
  return (
    <form key={JSON.stringify(estado.valores)} action={accion} className="max-w-md space-y-4">
      <label className="block font-medium">
        Nombre
        <input name="nombre" required maxLength={160} defaultValue={estado.valores?.nombre} className="campo" />
      </label>
      <label className="block font-medium">
        Tasa (%)
        <input name="tasa" required inputMode="decimal" defaultValue={estado.valores?.tasa} className="campo" />
      </label>
      <Aviso estado={estado} />
      <button className="boton" disabled={enviando}>Agregar impuesto</button>
    </form>
  );
}

export function FormularioImportar() {
  const [estado, accion, enviando] = useActionState(importarAccion, null);
  return (
    <div className="space-y-4">
      <form action={accion} className="max-w-md space-y-4">
        <label className="block font-medium">
          Archivo CSV (máximo 1 MB)
          <input name="archivo" type="file" accept=".csv,text/csv" required className="campo" />
        </label>
        <div className="flex flex-wrap gap-3">
          <button name="modo" value="revisar" className="boton-secundario" disabled={enviando}>Revisar archivo</button>
          <button name="modo" value="importar" className="boton" disabled={enviando}>Importar</button>
        </div>
      </form>
      {enviando && <p role="status">Procesando el archivo…</p>}
      {estado && "fallo" in estado && <p role="alert" className="text-error">{estado.fallo}</p>}
      {estado && "errores" in estado && (
        <div className="space-y-2">
          {estado.errores.length > 0 ? (
            <>
              <p role="alert" className="text-error">
                No se guardó nada. Corrige estos {estado.errores.length} errores y vuelve a intentarlo:
              </p>
              <ul className="list-disc ps-6">
                {estado.errores.slice(0, 100).map((e, i) => <li key={i}>Línea {e.linea}: {e.mensaje}</li>)}
              </ul>
              {estado.errores.length > 100 && <p>Y {estado.errores.length - 100} errores más.</p>}
            </>
          ) : (
            <p role="status">
              {estado.aplicado ? "Importación completa" : "Archivo sin errores; aún no se ha guardado"}:{" "}
              {estado.productos} productos, {estado.variantes} variantes y {estado.conExistencia} con existencia inicial.
            </p>
          )}
        </div>
      )}
    </div>
  );
}
