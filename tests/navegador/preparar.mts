// Crea la base temporal pos_e2e con un negocio de prueba. Nunca toca los datos de pos.
import { randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { Client } from "pg";
import { hashContrasena } from "../../src/server/auth/contrasena";
import { cerrarPool, conAdmin } from "../../src/server/db/pool";
import { aplicarMigraciones } from "../../src/server/db/migrar";
import { crearProducto, listarImpuestos } from "../../src/server/negocio/catalogo";
import { obtenerEstructura } from "../../src/server/negocio/estructura";
import { registrarAjuste } from "../../src/server/negocio/inventario";
import { crearUsuario, guardarAjustesUsuarios } from "../../src/server/negocio/usuarios";
import { crearNegocio } from "../../src/server/plataforma/crear-negocio";

const { DATABASE_ADMIN_URL, DATABASE_URL, DATABASE_PLATAFORMA_URL, SALIDA } = process.env;
if (new URL(DATABASE_ADMIN_URL!).pathname !== "/pos_e2e") throw new Error("Esta prueba solo corre sobre pos_e2e");

const mantenimiento = new URL(DATABASE_ADMIN_URL!);
mantenimiento.pathname = "/postgres";
const admin = new Client({ connectionString: mantenimiento.toString() });
await admin.connect();
await admin.query("drop database if exists pos_e2e with (force)");
await admin.query("create database pos_e2e");
await admin.end();
await aplicarMigraciones(DATABASE_ADMIN_URL!, DATABASE_URL!, DATABASE_PLATAFORMA_URL!);

const clave = randomBytes(12).toString("hex");
const { tenantId, duenoId } = await crearNegocio({
  nombre: "[PRUEBA] Caja E2E",
  slug: "caja-e2e",
  perfil: "tienda",
  dueno: { nombre: "Dueño", email: "dueno@e2e.prueba", contrasena: clave },
  debeCambiarContrasena: false,
});
const dueno = { tenantId, usuario: { id: duenoId, rol: "dueno" as const } };
const iva = (await listarImpuestos(dueno)).find((i) => i.nombre === "IVA 19%")!;
const producto = await crearProducto(dueno, {
  nombre: "Galletas",
  categoriaId: "",
  impuestoId: iva.id,
  unidad: "unidad",
  controlaInventario: "on",
  nombreVariante: "",
  sku: "GAL",
  codigoBarras: "7701234",
  precio: "1190",
  costo: "700",
  stockMinimo: "",
});
const { bodegas } = await obtenerEstructura({ tenantId });
await registrarAjuste(dueno, {
  operacionId: randomUUID(),
  bodegaId: bodegas[0].id,
  varianteId: producto!.varianteId,
  direccion: "entrada",
  cantidad: "5",
  motivo: "Inicial",
});
// El recorrido entra con la contraseña que se le asigna al cajero.
await guardarAjustesUsuarios(dueno, { cambiarContrasenaInicial: false });
await crearUsuario(dueno, { nombre: "Cajero", email: "cajero@e2e.prueba", contrasena: clave, rol: "cajero" });
const hashAdmin = await hashContrasena(clave);
await conAdmin((tx) =>
  tx.query("insert into administradores_plataforma (email, nombre, contrasena_hash) values ('admin@e2e.prueba', 'Admin', $1)", [hashAdmin]),
);
writeFileSync(SALIDA!, JSON.stringify({ clave, varianteId: producto!.varianteId }));
await cerrarPool();
