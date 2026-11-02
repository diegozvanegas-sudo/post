import { NextResponse } from "next/server";
import { funcionActiva } from "@/lib/funciones";
import { obtenerContexto } from "@/server/auth/contexto";
import type { Contexto } from "@/server/auth/sesiones";
import { ErrorNegocio, ErrorPermiso } from "@/server/errores";

export const CABECERA_USUARIO = "x-pos-usuario";

/**
 * Estas rutas responden JSON en vez de redirigir: la cola sin conexión necesita distinguir
 * una sesión vencida (se reintenta después) de una venta rechazada (no se reintenta).
 */
export async function responder(peticion: Request, accion: (contexto: Contexto) => Promise<unknown>) {
  // La cookie permite navegación desde otros sitios, así que se exige que la petición nazca aquí.
  const origen = peticion.headers.get("origin");
  if (origen && (!URL.canParse(origen) || new URL(origen).host !== peticion.headers.get("host"))) {
    return NextResponse.json({ error: "Origen no permitido." }, { status: 403 });
  }
  const contexto = await obtenerContexto();
  if (!contexto || contexto.usuario.debeCambiarContrasena) {
    return NextResponse.json({ error: "Vuelve a ingresar." }, { status: 401 });
  }
  // Una pestaña vieja de otra persona u otro negocio no puede subir su cola con la sesión actual.
  if (peticion.headers.get(CABECERA_USUARIO) !== contexto.usuario.id) {
    return NextResponse.json({ error: "Vuelve a ingresar." }, { status: 401 });
  }
  if (!funcionActiva(contexto.negocio.funciones, "venta_mostrador")) {
    return NextResponse.json({ error: "Este negocio no tiene activa la venta en mostrador." }, { status: 403 });
  }
  try {
    return NextResponse.json(await accion(contexto));
  } catch (error) {
    if (error instanceof ErrorPermiso) return NextResponse.json({ error: error.message }, { status: 403 });
    if (error instanceof ErrorNegocio) return NextResponse.json({ error: error.message }, { status: 422 });
    throw error;
  }
}

export async function leerCuerpo(peticion: Request) {
  return peticion.json().catch(() => {
    throw new ErrorNegocio("La petición no es válida.");
  });
}
