import Link from "next/link";
import { redirect } from "next/navigation";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { listarCajasGestion } from "@/server/negocio/cajas";
import { BotonEstadoCaja, FormularioCaja, RenombrarCaja } from "./formularios";

export default async function PaginaCajas() {
  const contexto = await exigirContexto();
  if (!puede(contexto.usuario.rol, "ventas:configurar")) redirect("/panel");
  const { cajas, sucursales } = await listarCajasGestion(contexto);
  const variasSucursales = sucursales.length > 1;

  return (
    <>
      <h1 className="text-2xl font-bold">Cajas</h1>
      <p className="text-suave">La serie (C1, C2…) numera los recibos de cada caja y no cambia. Una caja no se borra: se desactiva y sus ventas se conservan.</p>
      <ul className="grid gap-3 md:grid-cols-2">
        {cajas.map((caja) => (
          <li key={caja.id} className="space-y-3 rounded-lg border border-linea bg-superficie p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold break-words">{caja.nombre}</h2>
              <span className="text-suave">Serie {caja.serie}</span>
            </div>
            <p className="text-suave">
              {caja.activo ? (caja.abierta ? "Activa · turno abierto" : "Activa · cerrada") : "Inactiva"}
              {variasSucursales && ` · ${caja.sucursal}`}
            </p>
            <RenombrarCaja cajaId={caja.id} nombre={caja.nombre} />
            <BotonEstadoCaja cajaId={caja.id} nombre={caja.nombre} activo={caja.activo} />
          </li>
        ))}
      </ul>
      <section aria-labelledby="nueva-caja" className="space-y-3">
        <h2 id="nueva-caja" className="text-lg font-semibold">Agregar caja</h2>
        <FormularioCaja sucursales={variasSucursales ? sucursales : []} />
      </section>
      <p>
        <Link href="/configuracion/ventas" className="underline">Configurar ventas</Link>
      </p>
    </>
  );
}
