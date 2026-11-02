import { aplicarMigraciones } from "@/server/db/migrar";

const { DATABASE_ADMIN_URL, DATABASE_URL, DATABASE_PLATAFORMA_URL } = process.env;
if (!DATABASE_ADMIN_URL || !DATABASE_URL || !DATABASE_PLATAFORMA_URL) {
  console.error("Faltan DATABASE_ADMIN_URL, DATABASE_URL o DATABASE_PLATAFORMA_URL. Revisa tu archivo .env.");
  process.exit(1);
}

const aplicadas = await aplicarMigraciones(DATABASE_ADMIN_URL, DATABASE_URL, DATABASE_PLATAFORMA_URL);
console.log(aplicadas.length ? `Migraciones aplicadas: ${aplicadas.join(", ")}` : "La base ya estaba al día.");
