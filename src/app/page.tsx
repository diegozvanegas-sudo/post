import { redirect } from "next/navigation";
import { obtenerContexto } from "@/server/auth/contexto";

export default async function Inicio() {
  redirect((await obtenerContexto()) ? "/panel" : "/ingresar");
}
