// Crea la base temporal pos_e2e con dos negocios de perfiles distintos y un administrador de plataforma.
// Nunca toca los datos de pos.
import { randomBytes, randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { Client } from "pg";
import { hashContrasena } from "../../src/server/auth/contrasena";
import { cerrarPool, conAdmin } from "../../src/server/db/pool";
import { aplicarMigraciones } from "../../src/server/db/migrar";
import { crearProducto, listarImpuestos } from "../../src/server/negocio/catalogo";
import { obtenerEstructura } from "../../src/server/negocio/estructura";
import { registrarAjuste } from "../../src/server/negocio/inventario";
import { guardarMarca } from "../../src/server/negocio/marca";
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

async function negocio(slug: string, perfil: "tienda" | "distribuidora", marca: Record<string, string>, producto: { nombre: string; sku: string; barras: string }) {
  const { tenantId, duenoId } = await crearNegocio({
    nombre: `[PRUEBA] ${slug}`,
    slug,
    perfil,
    dueno: { nombre: "Dueño", email: `dueno@${slug}.prueba`, contrasena: clave },
    debeCambiarContrasena: false,
  });
  const dueno = { tenantId, usuario: { id: duenoId, rol: "dueno" as const } };
  await guardarMarca(dueno, { logoUrl: "", reciboEncabezado: "", reciboPie: "", ...marca });
  const iva = (await listarImpuestos(dueno)).find((i) => i.nombre === "IVA 19%")!;
  const creado = await crearProducto(dueno, {
    nombre: producto.nombre,
    categoriaId: "",
    impuestoId: iva.id,
    unidad: "unidad",
    controlaInventario: "on",
    nombreVariante: "",
    sku: producto.sku,
    codigoBarras: producto.barras,
    precio: "4500",
    // Un costo fácil de reconocer en la página: no debe llegar al navegador de un cajero.
    costo: "2777",
    stockMinimo: "5",
  });
  const { bodegas } = await obtenerEstructura({ tenantId });
  await registrarAjuste(dueno, {
    operacionId: randomUUID(),
    bodegaId: bodegas[0].id,
    varianteId: creado!.varianteId,
    direccion: "entrada",
    cantidad: "3",
    motivo: "Inicial",
  });
  return { tenantId, productoId: creado!.productoId };
}

const tienda = await negocio("tienda-e2e", "tienda", { colorPrimario: "#0f766e", colorSecundario: "#1d4ed8", tema: "claro", tipografia: "humanista" }, {
  nombre: "Arroz",
  sku: "ARZ",
  barras: "7700000000017",
});
const distri = await negocio("distri-e2e", "distribuidora", { colorPrimario: "#fbbf24", colorSecundario: "#93c5fd", tema: "oscuro", tipografia: "clasica" }, {
  nombre: "Aceite",
  sku: "ACE",
  barras: "7700000000024",
});

const hashAdmin = await hashContrasena(clave);
await conAdmin((tx) =>
  tx.query("insert into administradores_plataforma (email, nombre, contrasena_hash) values ('admin@e2e.prueba', 'Admin', $1)", [hashAdmin]),
);
writeFileSync(SALIDA!, JSON.stringify({ clave, productoTienda: tienda.productoId, productoDistri: distri.productoId }));
await cerrarPool();
