// Recorrido de la caja en Chrome real, con una base temporal que se borra al terminar.
// Requiere `npm run build`, Docker encendido y Chrome instalado.
import { spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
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
// El servidor corre en modo producción, que exige la clave del doble factor: la prueba usa una propia si falta.
const POS_CLAVE_DOBLE_FACTOR = process.env.POS_CLAVE_DOBLE_FACTOR || randomBytes(32).toString("base64");
const env = { ...process.env, ...urls, POS_CLAVE_DOBLE_FACTOR, SALIDA: path.join(salida, "caja.json"), RAIZ: raiz };
// Sin argumento recorre la caja; con "casos", un día completo de una tienda de accesorios;
// con "etapas", las etapas 1 y 2 y la administración de plataforma; con "minimercado", un día con dos cajas y productos por peso.
const RECORRIDOS: Record<string, { script: string; preparar: string }> = {
  caja: { script: "tests/navegador/caja.mjs", preparar: "tests/navegador/preparar.mts" },
  casos: { script: "tests/navegador/casos-reales.mjs", preparar: "tests/navegador/preparar-accesorios.mts" },
  etapas: { script: "tests/navegador/etapas.mjs", preparar: "tests/navegador/preparar-etapas.mts" },
  minimercado: { script: "tests/navegador/minimercado.mjs", preparar: "tests/navegador/preparar-minimercado.mts" },
};
const elegido = RECORRIDOS[process.argv[2] ?? "caja"];
if (!elegido) throw new Error(`Recorrido desconocido: ${process.argv[2]}. Usa caja, casos, etapas o minimercado.`);
const script = path.join(raiz, elegido.script);
const preparar = elegido.preparar;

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
