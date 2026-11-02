import { registrarVenta } from "@/server/negocio/ventas";
import { leerCuerpo, responder } from "../ayuda";

export async function POST(peticion: Request) {
  return responder(peticion, async (contexto) => registrarVenta(contexto, await leerCuerpo(peticion)));
}
