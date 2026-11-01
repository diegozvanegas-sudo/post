import { revalidatePath } from "next/cache";
import { ErrorNegocio } from "@/server/errores";

export type EstadoFormulario = { error?: string; exito?: string; valores?: Record<string, string> };

// React vacía el formulario al enviarlo; ante un error se devuelve lo escrito para no perderlo. Nunca incluye contraseñas.
function valoresDe(formulario: FormData) {
  return Object.fromEntries(
    [...formulario].filter(
      ([campo, valor]) => typeof valor === "string" && campo !== "contrasena" && !campo.startsWith("$ACTION"),
    ),
  ) as Record<string, string>;
}

export async function ejecutar(
  accion: () => Promise<unknown>,
  exito: string,
  formulario?: FormData,
): Promise<EstadoFormulario> {
  try {
    await accion();
  } catch (error) {
    if (error instanceof ErrorNegocio) return { error: error.message, valores: formulario && valoresDe(formulario) };
    throw error;
  }
  revalidatePath("/", "layout");
  return { exito };
}
