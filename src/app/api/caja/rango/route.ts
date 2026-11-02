import { pedirRango } from "@/server/negocio/caja";
import { leerCuerpo, responder } from "../ayuda";

export async function POST(peticion: Request) {
  return responder(peticion, async (contexto) => pedirRango(contexto, await leerCuerpo(peticion)));
}
