import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { salirPlataformaAccion } from "@/app/acciones/plataforma";
import { COOKIE_PLATAFORMA, obtenerAdministrador } from "@/server/plataforma/contexto";
import { prepararDobleFactor, sesionPendiente } from "@/server/plataforma/doble-factor";
import { FormularioCodigo } from "./formulario";

export default async function VerificarPlataforma() {
  if (await obtenerAdministrador()) redirect("/plataforma");
  const token = (await cookies()).get(COOKIE_PLATAFORMA)?.value;
  const pendiente = token ? await sesionPendiente(token) : null;
  if (!token || !pendiente) redirect("/plataforma/ingresar");
  const activacion = pendiente.totpActivo ? null : await prepararDobleFactor(token);

  return (
    <main className="lienzo flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-4">
        <h1 className="text-2xl font-bold">{activacion ? "Activa el doble factor" : "Código de verificación"}</h1>
        {activacion ? (
          <>
            <p>
              Esta cuenta controla el acceso de todos los negocios, así que además de la contraseña pide un código de tu celular.
            </p>
            <ol className="list-decimal space-y-2 ps-5">
              <li>Instala una app de códigos, como Google Authenticator o Microsoft Authenticator.</li>
              <li>
                En la app, elige agregar una cuenta con una clave de configuración y escribe esta clave. Es por tiempo.
                <code aria-label="Clave para la app" className="mt-1 block break-words rounded bg-superficie p-2 font-mono text-lg tracking-wider">
                  {activacion.clave.match(/.{1,4}/g)?.join(" ")}
                </code>
              </li>
              <li>
                Si abres esta página en el mismo celular, puedes usar{" "}
                <a href={activacion.uri} className="underline">este enlace</a> en lugar de escribirla.
              </li>
              <li>Escribe abajo el código de 6 dígitos que muestra la app.</li>
            </ol>
          </>
        ) : (
          <p>Escribe el código de 6 dígitos de tu app, o uno de tus códigos de respaldo.</p>
        )}
        <FormularioCodigo activacion={Boolean(activacion)} />
        <form action={salirPlataformaAccion}>
          <button className="cursor-pointer underline">Volver a ingresar</button>
        </form>
      </div>
    </main>
  );
}
