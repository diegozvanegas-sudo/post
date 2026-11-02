import Link from "next/link";
import { salirAccion } from "@/app/acciones/sesion";
import { funcionActiva } from "@/lib/funciones";
import { tokensDeMarca } from "@/lib/marca";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";

export default async function LayoutApp({ children }: { children: React.ReactNode }) {
  const { negocio, usuario } = await exigirContexto();
  const vendeEnMostrador = funcionActiva(negocio.funciones, "venta_mostrador");
  return (
    <div data-tema={negocio.marca.tema} style={tokensDeMarca(negocio.marca)} className="lienzo">
      <header className="no-imprimir bg-marca text-sobre-marca">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 p-4">
          {negocio.marca.logoUrl && (
            // eslint-disable-next-line @next/next/no-img-element -- cada negocio usa su propio dominio de imágenes
            <img src={negocio.marca.logoUrl} alt="" className="h-8 w-auto" />
          )}
          <Link href="/panel" className="font-bold">{negocio.nombre}</Link>
          <nav aria-label="Principal" className="flex flex-wrap gap-4">
            {vendeEnMostrador && puede(usuario.rol, "ventas:registrar") && <Link href="/caja">Caja</Link>}
            {vendeEnMostrador && puede(usuario.rol, "ventas:ver") && <Link href="/ventas">Ventas</Link>}
            {puede(usuario.rol, "catalogo:ver") && <Link href="/productos">Productos</Link>}
            {puede(usuario.rol, "inventario:ver") && <Link href="/inventario">Inventario</Link>}
            {puede(usuario.rol, "marca:editar") && <Link href="/configuracion/marca">Marca</Link>}
            {puede(usuario.rol, "usuarios:gestionar") && <Link href="/configuracion/usuarios">Usuarios</Link>}
          </nav>
          <form action={salirAccion} className="ms-auto flex items-center gap-3">
            <span>{usuario.nombre}</span>
            <button className="cursor-pointer underline">Salir</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 p-4">{children}</main>
    </div>
  );
}
