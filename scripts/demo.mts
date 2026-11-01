import { appendFileSync } from "node:fs";
import { generarContrasena } from "@/server/auth/contrasena";
import { validarSesion, iniciarSesion } from "@/server/auth/sesiones";
import { cerrarPool } from "@/server/db/pool";
import { ErrorNegocio } from "@/server/errores";
import { guardarMarca } from "@/server/negocio/marca";
import { crearNegocio } from "@/server/plataforma/crear-negocio";
import { MARCA_POR_DEFECTO } from "@/lib/marca";

// Datos de prueba, identificados como tales. Nunca se ejecuta en producción.
if (process.env.NODE_ENV === "production") {
  console.error("Este script no se ejecuta en producción.");
  process.exit(1);
}

const NEGOCIOS = [
  {
    nombre: "[PRUEBA] Tienda La Esquina",
    slug: "prueba-tienda",
    perfil: "tienda",
    email: "dueno@tienda.prueba",
    marca: { colorPrimario: "#b91c1c", colorSecundario: "#92400e", tema: "claro", tipografia: "clasica" },
  },
  {
    nombre: "[PRUEBA] Distribuidora Norte",
    slug: "prueba-distribuidora",
    perfil: "distribuidora",
    email: "dueno@distribuidora.prueba",
    marca: { colorPrimario: "#34d399", colorSecundario: "#60a5fa", tema: "oscuro", tipografia: "humanista" },
  },
] as const;

for (const n of NEGOCIOS) {
  const contrasena = generarContrasena();
  try {
    await crearNegocio({
      nombre: n.nombre,
      slug: n.slug,
      perfil: n.perfil,
      dueno: { nombre: "Dueño de prueba", email: n.email, contrasena },
    });
  } catch (error) {
    if (!(error instanceof ErrorNegocio)) throw error;
    console.log(`${n.slug}: ya existía, no se cambió.`);
    continue;
  }
  const sesion = await iniciarSesion({ slug: n.slug, email: n.email, contrasena });
  const contexto = sesion && (await validarSesion(sesion.token));
  if (contexto) await guardarMarca(contexto, { ...MARCA_POR_DEFECTO, ...n.marca });
  appendFileSync(
    ".demo-credenciales.txt",
    `${n.nombre}\n  Código:     ${n.slug}\n  Correo:     ${n.email}\n  Contraseña: ${contrasena}\n\n`,
  );
  console.log(`${n.nombre}: accesos guardados en .demo-credenciales.txt`);
}

await cerrarPool();
