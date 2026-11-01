import type { EstadoFormulario } from "@/app/acciones/formulario";

export function Aviso({ estado }: { estado: EstadoFormulario }) {
  if (estado.error) return <p role="alert" className="text-error">{estado.error}</p>;
  if (estado.exito) return <p role="status">{estado.exito}</p>;
  return null;
}
