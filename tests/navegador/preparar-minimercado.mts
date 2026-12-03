// Crea la base temporal pos_e2e con un minimercado de barrio: productos por peso, tres tarifas de IVA y dos cajas.
// Nunca toca los datos de pos.
import { randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { Client } from "pg";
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
  nombre: "[PRUEBA] Minimercado E2E",
  slug: "minimercado-e2e",
  perfil: "tienda",
  dueno: { nombre: "Dueña", email: "duena@e2e.prueba", contrasena: clave },
  debeCambiarContrasena: false,
});
const duena = { tenantId, usuario: { id: duenoId, rol: "dueno" as const } };
await guardarAjustesUsuarios(duena, { cambiarContrasenaInicial: false });
await crearUsuario(duena, { nombre: "Ana", email: "ana@e2e.prueba", contrasena: clave, rol: "cajero" });
await crearUsuario(duena, { nombre: "Luis", email: "luis@e2e.prueba", contrasena: clave, rol: "cajero" });

// Todavía no hay pantalla para crear cajas: la segunda se agrega directo en la base temporal.
const { sucursales, bodegas } = await obtenerEstructura({ tenantId });
await conAdmin((tx) => tx.query("insert into cajas (tenant_id, sucursal_id, nombre) values ($1, $2, 'Caja 2')", [tenantId, sucursales[0].id]));

const impuestos = await listarImpuestos(duena);
const tasa = (nombre: string) => impuestos.find((i) => i.nombre === nombre)!.id;
const productos: { nombre: string; impuesto: string; unidad: string; sku: string; codigo: string; precio: string; existencia: string }[] = [
  { nombre: "Queso campesino", impuesto: "Sin IVA", unidad: "kg", sku: "QUE-C", codigo: "", precio: "18900", existencia: "5" },
  { nombre: "Tomate chonto", impuesto: "Sin IVA", unidad: "kg", sku: "TOM-C", codigo: "", precio: "4000", existencia: "20" },
  { nombre: "Arroz blanco 500 g", impuesto: "IVA 5%", unidad: "unidad", sku: "ARR-5", codigo: "7700000000200", precio: "2900", existencia: "40" },
  { nombre: "Gaseosa 400 ml", impuesto: "IVA 19%", unidad: "unidad", sku: "GAS-4", codigo: "7700000000101", precio: "2500", existencia: "24" },
  { nombre: "Pan tajado", impuesto: "IVA 19%", unidad: "unidad", sku: "PAN-T", codigo: "", precio: "6200", existencia: "10" },
  { nombre: "Huevos AA cubeta x30", impuesto: "Sin IVA", unidad: "unidad", sku: "HUE-30", codigo: "", precio: "16500", existencia: "6" },
  { nombre: "Leche entera 1 L", impuesto: "IVA 5%", unidad: "unidad", sku: "LEC-1", codigo: "7700000000118", precio: "4300", existencia: "12" },
];
for (const p of productos) {
  const creado = await crearProducto(duena, {
    nombre: p.nombre, categoriaId: "", impuestoId: tasa(p.impuesto), unidad: p.unidad, controlaInventario: "on",
    nombreVariante: "", sku: p.sku, codigoBarras: p.codigo, precio: p.precio, costo: "", stockMinimo: "",
  });
  await registrarAjuste(duena, { operacionId: randomUUID(), bodegaId: bodegas[0].id, varianteId: creado!.varianteId, direccion: "entrada", cantidad: p.existencia, motivo: "Inventario inicial" });
}

writeFileSync(SALIDA!, JSON.stringify({ clave }));
await cerrarPool();
