import { parseArgs } from "node:util";
import { generarContrasena, hashContrasena } from "@/server/auth/contrasena";
import { conAdmin } from "@/server/db/pool";

// Solo por terminal: nadie puede registrarse como administrador desde internet.
const { values } = parseArgs({
  options: {
    nombre: { type: "string", default: "" },
    email: { type: "string", default: "" },
  },
});

const nombre = values.nombre.trim();
const email = values.email.trim().toLowerCase();
if (!nombre || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error('Uso: npm run plataforma:crear-admin -- --nombre "Tu Nombre" --email tu@correo.com');
  process.exit(1);
}

const contrasena = generarContrasena();
const hash = await hashContrasena(contrasena);
const creado = await conAdmin(async (tx) => {
  const { rowCount } = await tx.query(
    `insert into administradores_plataforma (email, nombre, contrasena_hash) values ($1, $2, $3)
     on conflict (email) do nothing`,
    [email, nombre, hash],
  );
  return rowCount === 1;
});

if (!creado) {
  console.error("Ya existe un administrador con ese correo. No se cambió nada.");
  process.exit(1);
}

console.log(`Administrador creado.
  Entrada:    /plataforma
  Correo:     ${email}
  Contraseña: ${contrasena}
Guárdala ahora: no se vuelve a mostrar.`);
