import { obtenerDatosCaja } from "@/server/negocio/caja";
import { responder } from "../ayuda";

export async function GET(peticion: Request) {
  return responder(peticion, (contexto) => obtenerDatosCaja(contexto));
}
