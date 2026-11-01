"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { decodificarTexto } from "@/lib/csv";
import { exigirContexto } from "@/server/auth/contexto";
import { ErrorNegocio } from "@/server/errores";
import {
  actualizarProducto,
  actualizarVariante,
  cambiarActivoCategoria,
  cambiarActivoImpuesto,
  cambiarActivoProducto,
  cambiarActivoVariante,
  crearCategoria,
  crearImpuesto,
  crearProducto,
  crearVariante,
} from "@/server/negocio/catalogo";
import { importarCatalogo, type ResultadoImportacion } from "@/server/negocio/importacion";
import { registrarAjuste } from "@/server/negocio/inventario";
import { ejecutar, type EstadoFormulario } from "./formulario";

const datos = (formulario: FormData) => Object.fromEntries(formulario);

export async function crearProductoAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  let productoId: string | undefined;
  const estado = await ejecutar(
    async () => {
      productoId = (await crearProducto(contexto, datos(formulario)))?.productoId;
    },
    "Producto creado.",
    formulario,
  );
  if (estado.error || !productoId) return estado;
  redirect(`/productos/${productoId}`);
}

export async function actualizarProductoAccion(id: string, _previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => actualizarProducto(contexto, id, datos(formulario)), "Producto guardado.", formulario);
}

export async function cambiarActivoProductoAccion(id: string, activo: boolean): Promise<EstadoFormulario> {
  const contexto = await exigirContexto();
  return ejecutar(() => cambiarActivoProducto(contexto, id, activo), "Listo.");
}

export async function crearVarianteAccion(productoId: string, _previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => crearVariante(contexto, productoId, datos(formulario)), "Variante agregada.", formulario);
}

export async function actualizarVarianteAccion(id: string, _previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => actualizarVariante(contexto, id, datos(formulario)), "Variante guardada.", formulario);
}

export async function cambiarActivoVarianteAccion(id: string, activo: boolean): Promise<EstadoFormulario> {
  const contexto = await exigirContexto();
  return ejecutar(() => cambiarActivoVariante(contexto, id, activo), "Listo.");
}

export async function crearCategoriaAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => crearCategoria(contexto, datos(formulario)), "Categoría creada.", formulario);
}

export async function cambiarActivoCategoriaAccion(id: string, activo: boolean): Promise<EstadoFormulario> {
  const contexto = await exigirContexto();
  return ejecutar(() => cambiarActivoCategoria(contexto, id, activo), "Listo.");
}

export async function crearImpuestoAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => crearImpuesto(contexto, datos(formulario)), "Impuesto creado.", formulario);
}

export async function cambiarActivoImpuestoAccion(id: string, activo: boolean): Promise<EstadoFormulario> {
  const contexto = await exigirContexto();
  return ejecutar(() => cambiarActivoImpuesto(contexto, id, activo), "Listo.");
}

export async function registrarAjusteAccion(_previo: EstadoFormulario, formulario: FormData) {
  const contexto = await exigirContexto();
  return ejecutar(() => registrarAjuste(contexto, datos(formulario)), "Movimiento registrado.", formulario);
}

export type EstadoImportacion = (ResultadoImportacion & { simulado: boolean }) | { fallo: string } | null;

export async function importarAccion(_previo: EstadoImportacion, formulario: FormData): Promise<EstadoImportacion> {
  const contexto = await exigirContexto();
  const archivo = formulario.get("archivo");
  if (!(archivo instanceof File) || archivo.size === 0) return { fallo: "Elige un archivo CSV." };
  const simular = formulario.get("modo") !== "importar";
  try {
    const contenido = decodificarTexto(new Uint8Array(await archivo.arrayBuffer()));
    const resultado = await importarCatalogo(contexto, contenido, simular);
    if (resultado.aplicado) revalidatePath("/", "layout");
    return { ...resultado, simulado: simular };
  } catch (error) {
    if (error instanceof ErrorNegocio) return { fallo: error.message };
    throw error;
  }
}
