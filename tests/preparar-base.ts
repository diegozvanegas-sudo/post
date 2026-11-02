import { Client } from "pg";
import { aplicarMigraciones } from "../src/server/db/migrar";

export default async function prepararBase({ config }: { config: { env: Record<string, string> } }) {
  const { DATABASE_ADMIN_URL, DATABASE_URL, DATABASE_PLATAFORMA_URL } = config.env;
  if (new URL(DATABASE_ADMIN_URL).pathname !== "/pos_test") throw new Error("Las pruebas solo corren sobre pos_test");

  const mantenimiento = new URL(DATABASE_ADMIN_URL);
  mantenimiento.pathname = "/postgres";
  const admin = new Client({ connectionString: mantenimiento.toString() });
  await admin.connect();
  await admin.query("drop database if exists pos_test with (force)");
  await admin.query("create database pos_test");
  await admin.end();

  await aplicarMigraciones(DATABASE_ADMIN_URL, DATABASE_URL, DATABASE_PLATAFORMA_URL);
}
