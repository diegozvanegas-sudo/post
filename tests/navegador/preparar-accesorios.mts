// Crea la base temporal pos_e2e con una tienda de accesorios y un catálogo grande. Nunca toca los datos de pos.
import { randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { Client } from "pg";
import { cerrarPool } from "../../src/server/db/pool";
import { aplicarMigraciones } from "../../src/server/db/migrar";
import { crearProducto, crearVariante, listarImpuestos } from "../../src/server/negocio/catalogo";
import { obtenerEstructura } from "../../src/server/negocio/estructura";
import { importarCatalogo } from "../../src/server/negocio/importacion";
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
  nombre: "[PRUEBA] Accesorios E2E",
  slug: "accesorios-e2e",
  perfil: "tienda",
  dueno: { nombre: "Dueño", email: "dueno@e2e.prueba", contrasena: clave },
  debeCambiarContrasena: false,
});
const dueno = { tenantId, usuario: { id: duenoId, rol: "dueno" as const } };
// El recorrido entra con la contraseña que se le asigna al cajero.
await guardarAjustesUsuarios(dueno, { cambiarContrasenaInicial: false });
await crearUsuario(dueno, { nombre: "Cajero", email: "cajero@e2e.prueba", contrasena: clave, rol: "cajero" });
const impuestos = await listarImpuestos(dueno);
const iva = impuestos.find((i) => i.nombre === "IVA 19%")!;
const sinIva = impuestos.find((i) => i.nombre === "Sin IVA")!;
const { bodegas } = await obtenerEstructura({ tenantId });

const entrada = (varianteId: string, cantidad: string) =>
  registrarAjuste(dueno, { operacionId: randomUUID(), bodegaId: bodegas[0].id, varianteId, direccion: "entrada", cantidad, motivo: "Inicial" });
const variante = (nombreVariante: string, sku: string, codigoBarras: string, precio: string) => ({ nombreVariante, sku, codigoBarras, precio, costo: "1000", stockMinimo: "" });
const base = (nombre: string) => ({ nombre, categoriaId: "", impuestoId: iva.id, unidad: "unidad", controlaInventario: "on" });

const catalogo: [string, [ReturnType<typeof variante>, string][]][] = [
  ["Forro silicona", [[variante("iPhone 13 negro", "FOR-N", "", "25000"), "8"], [variante("iPhone 13 azul", "FOR-A", "", "25000"), "5"], [variante("Samsung A15 negro", "FOR-S", "", "22000"), "6"]]],
  ["Cargador 20W", [[variante("", "CAR-20", "7709990000011", "45000"), "10"]]],
  ["Cable USB-C", [[variante("", "CAB-C", "7709990000028", "15000"), "1"]]],
  ["Audífonos Bluetooth", [[variante("Negro", "AUD-N", "", "89000"), "4"]]],
  ["Vidrio templado", [[variante("iPhone 13", "VID-I", "", "12000"), "15"], [variante("Samsung A15", "VID-S", "", "12000"), "12"]]],
];
for (const [nombre, variantes] of catalogo) {
  const [primera, ...resto] = variantes;
  const creado = await crearProducto(dueno, { ...base(nombre), ...primera[0] });
  await entrada(creado!.varianteId, primera[1]);
  for (const [datos, cantidad] of resto) await entrada((await crearVariante(dueno, creado!.productoId, datos))!, cantidad);
}
await crearProducto(dueno, { ...base("Instalación de vidrio"), impuestoId: sinIva.id, controlaInventario: "", ...variante("", "SERV-I", "", "5000") });

// Catálogo del tamaño de una tienda real, para medir la caja.
const filas = ["producto;impuesto;precio;existencia_inicial"];
for (let i = 1; i <= 3000; i++) filas.push(`Referencia ${i};IVA 19%;${1000 + i};5`);
const importado = await importarCatalogo(dueno, filas.join("\n"), false);
if (!importado.aplicado) throw new Error("No se importó el catálogo grande");

writeFileSync(SALIDA!, JSON.stringify({ clave }));
await cerrarPool();
