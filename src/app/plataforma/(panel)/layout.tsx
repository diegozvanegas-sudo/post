import Link from "next/link";
import { salirPlataformaAccion } from "@/app/acciones/plataforma";
import { exigirAdministrador } from "@/server/plataforma/contexto";

export default async function LayoutPlataforma({ children }: { children: React.ReactNode }) {
  const admin = await exigirAdministrador();
  return (
    <div className="lienzo">
      <header className="bg-marca text-sobre-marca">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 p-4">
          <Link href="/plataforma" className="font-bold">Administración de la plataforma</Link>
          <form action={salirPlataformaAccion} className="ms-auto flex items-center gap-3">
            <span>{admin.nombre}</span>
            <button className="cursor-pointer underline">Salir</button>
          </form>
        </div>
      </header>
      <main className="mx-auto max-w-5xl space-y-6 p-4">{children}</main>
    </div>
  );
}
