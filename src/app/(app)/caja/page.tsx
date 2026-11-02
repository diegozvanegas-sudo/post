import { redirect } from "next/navigation";
import { funcionActiva } from "@/lib/funciones";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { PuntoDeVenta } from "./punto-de-venta";

export default async function PaginaCaja() {
  const { tenantId, usuario, negocio } = await exigirContexto();
  if (!puede(usuario.rol, "ventas:registrar") || !funcionActiva(negocio.funciones, "venta_mostrador")) redirect("/panel");
  return (
    <PuntoDeVenta
      tenantId={tenantId}
      usuarioId={usuario.id}
      cajero={usuario.nombre}
      puedeDescontar={puede(usuario.rol, "ventas:descontar")}
      marca={{ negocio: negocio.nombre, encabezado: negocio.marca.reciboEncabezado, pie: negocio.marca.reciboPie }}
    />
  );
}
