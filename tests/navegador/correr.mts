// Recorrido de la caja en Chrome real, con una base temporal que se borra al terminar.
// Requiere `npm run build`, Docker encendido y Chrome instalado.
import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Client } from "pg";

const aBaseTemporal = (url: string) => {
  const destino = new URL(url);
  destino.pathname = "/pos_e2e";
  return destino.toString();
};
const urls = {
  DATABASE_URL: aBaseTemporal(process.env.DATABASE_URL!),
  DATABASE_ADMIN_URL: aBaseTemporal(process.env.DATABASE_ADMIN_URL!),
  DATABASE_PLATAFORMA_URL: aBaseTemporal(process.env.DATABASE_PLATAFORMA_URL!),
};
const salida = mkdtempSync(path.join(tmpdir(), "pos-e2e-"));
const raiz = process.cwd();
const env = { ...process.env, ...urls, SALIDA: path.join(salida, "caja.json"), RAIZ: raiz };
// Sin argumento recorre la caja; con "casos", un día completo de una tienda de accesorios.
const casos = process.argv[2] === "casos";
const script = path.join(raiz, casos ? "tests/navegador/casos-reales.mjs" : "tests/navegador/caja.mjs");
const preparar = casos ? "tests/navegador/preparar-accesorios.mts" : "tests/navegador/preparar.mts";

const correr = (programa: string, argumentos: string[]) =>
  spawnSync(`${programa} ${argumentos.map((a) => `"${a}"`).join(" ")}`, { cwd: raiz, env, shell: true, stdio: "inherit" }).status ?? 1;

let estado = correr("npx tsx", [preparar]);
if (!estado) estado = correr("node", [script, salida]);
console.log(`Capturas en ${salida}`);

const mantenimiento = new URL(process.env.DATABASE_ADMIN_URL!);
mantenimiento.pathname = "/postgres";
const admin = new Client({ connectionString: mantenimiento.toString() });
await admin.connect();
await admin.query("drop database if exists pos_e2e with (force)");
await admin.end();
process.exit(estado);
