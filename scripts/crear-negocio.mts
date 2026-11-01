import { parseArgs } from "node:util";
import { generarContrasena } from "@/server/auth/contrasena";
import { ErrorNegocio } from "@/server/errores";
import { crearNegocio } from "@/server/plataforma/crear-negocio";

const { values } = parseArgs({
  options: {
    nombre: { type: "string", default: "" },
    codigo: { type: "string", default: "" },
    perfil: { type: "string", default: "tienda" },
    "dueno-nombre": { type: "string", default: "" },
    "dueno-email": { type: "string", default: "" },
  },
});

const contrasena = generarContrasena();
try {
  await crearNegocio({
    nombre: values.nombre,
    slug: values.codigo,
    perfil: values.perfil as "tienda",
    dueno: { nombre: values["dueno-nombre"], email: values["dueno-email"], contrasena },
  });
} catch (error) {
  if (!(error instanceof ErrorNegocio)) throw error;
  console.error(error.message);
  process.exit(1);
}

console.log(`Negocio creado.
  Entrada:    /ingresar/${values.codigo}
  Correo:     ${values["dueno-email"]}
  Contraseña: ${contrasena}
Guárdala ahora: no se vuelve a mostrar.`);
process.exit(0);
