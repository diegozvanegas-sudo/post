import { cambiarProductos } from "@/server/negocio/ventas";
import { leerCuerpo, responder } from "../ayuda";

/** El cambio necesita conexión: no pasa por la cola sin internet. */
export async function POST(peticion: Request) {
  return responder(peticion, async (contexto) => cambiarProductos(contexto, await leerCuerpo(peticion)));
}
