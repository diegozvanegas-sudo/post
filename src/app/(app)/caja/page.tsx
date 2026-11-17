import Link from "next/link";
import { redirect } from "next/navigation";
import { funcionActiva } from "@/lib/funciones";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { datosCambio } from "@/server/negocio/ventas";
import { PuntoDeVenta } from "./punto-de-venta";

export default async function PaginaCaja({ searchParams }: { searchParams: Promise<{ cambio?: string }> }) {
  const contexto = await exigirContexto();
  const { tenantId, usuario, negocio } = contexto;
  if (!puede(usuario.rol, "ventas:registrar") || !funcionActiva(negocio.funciones, "venta_mostrador")) redirect("/panel");
  const { cambio: ventaId } = await searchParams;
  // Sin conexión, la página guardada no trae el cambio: se vende normal.
  const cambio = ventaId ? await datosCambio(contexto, ventaId) : null;
  return (
    <>
      {ventaId && !cambio && (
        <p role="alert" className="text-error">
          Esa venta no se puede cambiar: no existe, ya no tiene nada por devolver, está fuera de tu plazo o los cambios están desactivados.{" "}
          <Link href="/caja" className="underline">Vender normal</Link>
        </p>
      )}
      <PuntoDeVenta
        key={cambio?.ventaId ?? "venta"}
        tenantId={tenantId}
        usuarioId={usuario.id}
        cajero={usuario.nombre}
        puedeDescontar={puede(usuario.rol, "ventas:descontar")}
        marca={{ negocio: negocio.nombre, encabezado: negocio.marca.reciboEncabezado, pie: negocio.marca.reciboPie }}
        cambio={cambio}
      />
    </>
  );
}
