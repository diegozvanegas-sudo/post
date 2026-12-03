import { conAdmin } from "@/server/db/pool";
import { restablecerDobleFactor } from "@/server/plataforma/doble-factor";

// Solo por terminal: para un administrador de plataforma que perdió el celular y sus códigos de respaldo.
// Cierra sus sesiones; al volver a entrar debe activar el doble factor de nuevo.
const email = (process.argv[2] ?? "").trim().toLowerCase();
if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
  console.error("Uso: npm run plataforma:restablecer-doble-factor -- correo@ejemplo.com");
  process.exit(1);
}
const hecho = await conAdmin((tx) => restablecerDobleFactor(tx, email));
console.log(hecho ? `Doble factor restablecido para ${email}. Debe activarlo de nuevo al entrar.` : `No existe un administrador con el correo ${email}.`);
process.exit(hecho ? 0 : 1);
