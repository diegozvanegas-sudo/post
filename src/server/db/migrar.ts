import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { Client, escapeLiteral } from "pg";

const CARPETA = path.join(process.cwd(), "db", "migrations");

async function asegurarRolApp(admin: Client, contrasena: string) {
  const { rowCount } = await admin.query("select 1 from pg_roles where rolname = 'pos_app'");
  const verbo = rowCount ? "alter" : "create";
  await admin.query(
    `${verbo} role pos_app login nosuperuser nocreatedb nocreaterole nobypassrls password ${escapeLiteral(contrasena)}`,
  );
}

/** Aplica en orden las migraciones pendientes y detecta si alguna ya aplicada cambió. */
export async function aplicarMigraciones(adminUrl: string, appUrl: string) {
  const admin = new Client({ connectionString: adminUrl });
  await admin.connect();
  const aplicadas: string[] = [];
  try {
    await asegurarRolApp(admin, decodeURIComponent(new URL(appUrl).password));
    await admin.query(`create table if not exists schema_migraciones (
      nombre text primary key,
      checksum text not null,
      aplicada_en timestamptz not null default now()
    )`);
    const previas = await admin.query<{ nombre: string; checksum: string }>(
      "select nombre, checksum from schema_migraciones",
    );
    const registro = new Map(previas.rows.map((f) => [f.nombre, f.checksum]));

    const archivos = (await readdir(CARPETA)).filter((a) => a.endsWith(".sql")).sort();
    for (const archivo of archivos) {
      const sql = (await readFile(path.join(CARPETA, archivo), "utf8")).replace(/\r\n/g, "\n");
      const checksum = createHash("sha256").update(sql).digest("hex");
      const previo = registro.get(archivo);
      if (previo === checksum) continue;
      if (previo) throw new Error(`La migración ya aplicada ${archivo} fue modificada. Crea una nueva.`);

      await admin.query("begin");
      try {
        await admin.query(sql);
        await admin.query("insert into schema_migraciones (nombre, checksum) values ($1, $2)", [archivo, checksum]);
        await admin.query("commit");
      } catch (error) {
        await admin.query("rollback");
        throw error;
      }
      aplicadas.push(archivo);
    }
    return aplicadas;
  } finally {
    await admin.end();
  }
}
