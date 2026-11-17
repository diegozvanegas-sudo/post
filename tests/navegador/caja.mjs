import { chromium } from "playwright-core";
import { spawn, execSync } from "node:child_process";
import { readFileSync } from "node:fs";
// Se ejecuta con tests/navegador/correr.mts. Apaga el servidor de verdad para probar la venta sin conexión.
const BASE = "http://localhost:3100", DIR = process.argv[2], RAIZ = process.env.RAIZ;
const { clave, varianteId } = JSON.parse(readFileSync(`${DIR}/caja.json`));
let fallos = 0, srv;
const ok = (c, m) => { console.log(`${c ? "OK  " : "FALLA"} ${m}`); if (!c) fallos++; };
const ruta = (p) => new URL(p.url()).pathname;
const arrancar = async () => {
  srv = spawn("npx", ["next", "start", "-p", "3100"], { cwd: RAIZ, shell: true, env: process.env, stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/ingresar`); return; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  throw new Error("servidor no arrancó");
};
const detener = async () => {
  execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(`${BASE}/ingresar`); await new Promise((r) => setTimeout(r, 250)); } catch { return; } }
  throw new Error("servidor no paró");
};
await arrancar();
const b = await chromium.launch({ channel: "chrome", headless: true });
const consola = [];
const ctx = await b.newContext({ viewport: { width: 1100, height: 900 } });
const pagina = async (c = ctx) => {
  const p = await c.newPage();
  p.on("pageerror", (e) => consola.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/ERR_|Failed to fetch|Failed to load|404|401|503|422/.test(m.text())) consola.push(m.text()); });
  return p;
};
const entrar = async (p, email) => {
  await p.goto(`${BASE}/ingresar/caja-e2e`);
  await p.getByLabel("Correo").fill(email);
  await p.getByLabel("Contraseña").fill(clave);
  await p.getByRole("button", { name: "Ingresar" }).click();
  await p.waitForURL("**/panel");
};
let p = await pagina();
const cobrar = () => p.getByRole("button", { name: "Cobrar", exact: true });
const escanear = async (t) => { const c = p.getByLabel("Buscar o escanear un producto"); await c.fill(t); await c.press("Enter"); };
const total = () => p.getByLabel("Total de la venta").innerText();
const nueva = async () => { await p.getByRole("button", { name: "Nueva venta" }).click(); await cobrar().waitFor(); };
const estado = () => p.locator("[role=status]").first().innerText();

try {
await entrar(p, "dueno@e2e.prueba");
await p.getByRole("link", { name: "Caja", exact: true }).click();
await p.getByText("Esta caja está cerrada").waitFor();
ok(true, "la caja cerrada pide abrirla antes de vender");
await p.getByRole("link", { name: "Abrir caja", exact: true }).click();
await p.waitForURL("**/caja/turno");
await p.getByLabel("Dinero inicial en Caja 1").pressSequentially("50000");
ok((await p.getByLabel("Dinero inicial en Caja 1").inputValue()) === "50.000", "el dinero se ve con puntos de miles al escribir");
await p.getByRole("button", { name: "Abrir Caja 1" }).click();
await p.getByLabel("Dinero contado en Caja 1").waitFor();
ok(!(await p.content()).includes("Esperado:"), "el turno abierto no revela el valor esperado");
await p.goto(`${BASE}/caja`);
await cobrar().waitFor();

// Venta A en línea con lector
await escanear("7701234"); await p.getByLabel("Cantidad de Galletas").waitFor();
await escanear("7701234");
await p.waitForFunction(() => document.querySelector("output")?.innerText.includes("2.380"));
ok((await total()).includes("2.380"), "escanear dos veces suma cantidad y total exacto");
await p.getByLabel("Recibido").fill("1000");
await cobrar().click();
await p.getByRole("alert").filter({ hasText: "Falta" }).waitFor();
ok(true, "un pago insuficiente no deja cobrar");
await p.getByLabel("Recibido").fill("5000");
ok((await p.getByText("Cambio", { exact: true }).locator("..").innerText()).includes("2.620"), "muestra el cambio");
await cobrar().click();
await p.getByRole("heading", { name: /Venta registrada/ }).waitFor();
const recA = await p.getByLabel("Recibo").innerText();
ok(/C1-\d+/.test(recA) && recA.includes("2.380") && recA.includes("380"), "el recibo tiene número, total e impuesto");
await p.screenshot({ path: `${DIR}/recibo.png`, fullPage: true });
await p.emulateMedia({ media: "print" });
ok(!(await p.getByRole("navigation", { name: "Principal" }).isVisible()) && !(await p.getByRole("button", { name: "Nueva venta" }).isVisible()), "al imprimir solo sale el recibo");
ok(await p.getByLabel("Recibo").isVisible(), "al imprimir el recibo se ve");
await p.pdf({ path: `${DIR}/recibo.pdf`, width: "80mm", printBackground: true });
await p.screenshot({ path: `${DIR}/recibo-impreso.png`, fullPage: true });
await p.emulateMedia({ media: "screen" });
await nueva();
await p.waitForFunction(async () => Boolean(await (await caches.open("pos-paginas-v1")).match("/caja")), null, { timeout: 15000 });
await p.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 15000 });
ok(true, "la caja queda guardada para abrir sin conexión");
await p.waitForTimeout(800);

// Sin conexión de verdad: servidor apagado
await detener();
await ctx.setOffline(true);
await p.reload();
await cobrar().waitFor({ timeout: 15000 });
ok(ruta(p) === "/caja" && (await estado()).includes("Sin conexión"), "al recargar sin conexión la caja abre e indica el estado");
await escanear("GAL"); await p.getByLabel("Cantidad de Galletas").waitFor();
await cobrar().click();
await p.getByRole("heading", { name: /Venta registrada/ }).waitFor();
const recB = await p.getByLabel("Recibo").innerText();
ok(/C1-\d+/.test(recB), "sin conexión entrega recibo con número propio");
ok((await estado()).includes("1 por sincronizar"), "muestra 1 venta por sincronizar");
await p.screenshot({ path: `${DIR}/sin-conexion.png`, fullPage: true });
await p.close();
p = await pagina();
await p.goto(`${BASE}/caja`);
await cobrar().waitFor({ timeout: 15000 });
ok((await estado()).includes("1 por sincronizar"), "la venta sobrevive a cerrar la pestaña");

// La red dice que hay conexión pero el servidor no responde
await ctx.setOffline(false);
await escanear("GAL"); await p.getByLabel("Cantidad de Galletas").waitFor();
await p.getByLabel("Medio de pago").selectOption("tarjeta");
await cobrar().click();
await p.getByRole("heading", { name: /Venta registrada/ }).waitFor({ timeout: 15000 });
ok((await estado()).includes("2 por sincronizar"), "con el servidor caído la venta también queda en cola");
await ctx.setOffline(true);
await nueva();

// Venta sin existencias, sin conexión
await escanear("GAL"); await p.getByLabel("Cantidad de Galletas").fill("3");
await cobrar().click();
await p.getByRole("heading", { name: /Venta registrada/ }).waitFor();
await nueva();
ok((await estado()).includes("3 por sincronizar"), "acumula 3 ventas en cola");

// Sincronizar con el servidor de vuelta
await arrancar();
await ctx.setOffline(false);
await p.waitForFunction(() => document.querySelector("[role=status]")?.innerText.includes("Todo sincronizado"), null, { timeout: 45000 });
ok(true, "al volver la conexión sincroniza sola");

const sinPago = await p.evaluate(async (varianteId) => {
  const nombres = (await indexedDB.databases()).map((d) => d.name).filter((n) => n?.startsWith("pos-"));
  const usuario = nombres[0].slice(-36);
  const ajena = await fetch("/api/caja/datos", { headers: { "x-pos-usuario": crypto.randomUUID() } });
  const datos = await (await fetch("/api/caja/datos", { headers: { "x-pos-usuario": usuario } })).json();
  const caja = datos.cajas[0];
  const cuerpo = { id: crypto.randomUUID(), dispositivoId: crypto.randomUUID(), cajaId: caja.id, turnoId: caja.turno_id, numero: null, origen: "en_linea", vendidaEn: new Date().toISOString(), motivoDescuento: "", lineas: [{ varianteId, cantidad: "1", precio: "1190", descuento: "0", tasa: "19" }], pagos: [] };
  const r = await fetch("/api/caja/ventas", { method: "POST", headers: { "content-type": "application/json", "x-pos-usuario": usuario }, body: JSON.stringify(cuerpo) });
  return { status: r.status, ajena: ajena.status, costo: "costo" in datos.catalogo[0] };
}, varianteId);
ok(sinPago.status === 422, "la ruta rechaza una venta sin pago");
ok(!sinPago.costo, "los datos de caja no exponen costos");
ok(sinPago.ajena === 401, "una pestaña de otro usuario no puede usar la sesión actual");

// Ventas: revisión, anulación y devolución
await p.goto(`${BASE}/ventas`);
const filas = p.locator("tbody tr");
ok((await filas.count()) === 4, "aparecen 4 ventas, sin duplicados");
ok((await p.content()).includes("Por revisar"), "la venta sin existencias quedó por revisar");
await p.screenshot({ path: `${DIR}/ventas.png`, fullPage: true });
await p.getByLabel("Solo por revisar").check();
await p.getByRole("button", { name: "Filtrar" }).click();
await p.waitForURL(/revisar=1/);
await filas.first().getByRole("link").click();
await p.getByRole("heading", { name: "Por revisar" }).waitFor();
ok((await p.content()).includes("No había existencias suficientes"), "explica por qué se debe revisar");
await p.getByRole("button", { name: "Marcar como revisada" }).click();
await p.getByRole("heading", { name: "Por revisar" }).waitFor({ state: "detached" });
ok(true, "se puede marcar como revisada");

const abrir = async (texto) => { await p.goto(`${BASE}/ventas`); await p.locator("tbody tr").filter({ hasText: texto }).last().getByRole("link").click(); await p.getByRole("heading", { name: /Venta C1/ }).waitFor(); };
// La más antigua de $1.190 es la venta en efectivo; la de tarjeta no se toca.
await abrir("$ 1.190");
const pagosB = await p.getByLabel("Recibo").innerText();
ok(pagosB.includes("Efectivo"), "se anula la venta en efectivo");
await p.getByRole("region", { name: "Anular la venta" }).getByLabel("Motivo").fill("Error de cobro");
await p.getByRole("button", { name: "Anular venta" }).click();
await p.getByRole("heading", { name: "Anulaciones y devoluciones" }).waitFor();
ok((await p.getByLabel("Recibo").innerText()).includes("1.190"), "al anular se conserva la venta original");
ok((await p.getByRole("button", { name: "Anular venta" }).count()) === 0, "una venta anulada no se puede anular otra vez");
await abrir("$ 2.380");
const region = p.getByRole("region", { name: "Devolver productos" });
await region.getByLabel(/Galletas: cantidad/).fill("1");
await region.getByLabel("Motivo").fill("Producto dañado");
await p.getByRole("button", { name: "Registrar devolución" }).click();
await p.getByRole("heading", { name: "Anulaciones y devoluciones" }).waitFor();
ok(true, "registra una devolución parcial");

// Cierre: 50000 + 2380 + 1190 + 3570 - 1190 - 1190 = 54760 en efectivo; 1190 por tarjeta y nada por transferencia
await p.goto(`${BASE}/caja/turno`);
await p.getByLabel("Dinero contado en Caja 1").fill("54700");
await p.getByLabel("Total del datáfono en Caja 1").fill("1190");
await p.getByLabel("Total recibido por transferencia en Caja 1").fill("0");
await p.getByLabel("Total recibido por otros medios en Caja 1").fill("0");
await p.getByRole("button", { name: "Cerrar Caja 1" }).click();
await p.getByRole("status", { name: "Resultado del cierre" }).waitFor();
const resultado = await p.getByRole("status", { name: "Resultado del cierre" }).innerText();
ok(resultado.includes("54.760") && resultado.includes("-60"), "al cerrar, quien cierra ve esperado y diferencia");
const filaTarjeta = await p.getByRole("status", { name: "Resultado del cierre" }).getByRole("row", { name: /Tarjeta/ }).innerText();
ok(filaTarjeta.includes("1.190") && !filaTarjeta.includes("no cuadra"), `el datáfono cuadra por separado (${filaTarjeta.replace(/\s+/g, " ")})`);
ok((resultado.match(/no cuadra/g) ?? []).length === 1, "solo el efectivo se marca como descuadrado");
await p.screenshot({ path: `${DIR}/cierre-por-medio.png`, fullPage: true });
await p.goto(`${BASE}/ventas/resumen`);
const resumen = await p.locator("main").innerText();
ok(/Total/.test(resumen) && resumen.includes("Ganancia") && resumen.includes("Caja 1, cerrada"), "el resumen del día muestra ventas, ganancia y el cierre");
await p.screenshot({ path: `${DIR}/resumen-del-dia.png`, fullPage: true });
await p.goto(`${BASE}/caja/turno`);
const historial = await p.locator("section", { hasText: "Últimos cierres" }).innerText();
ok(historial.includes("54.760") && historial.includes("54.700") && historial.includes("-60"), "el cierre cuadra: esperado 54.760, contado 54.700, diferencia -60");
await p.goto(`${BASE}/inventario`);
const inv = await p.locator("tbody tr").first().innerText();
ok(/Galletas\s+0\s/.test(inv), `existencias coinciden: 5 - 7 vendidas + 2 reintegradas = 0 (${inv.replace(/\s+/g, " ")})`);
await p.goto(`${BASE}/inventario/movimientos`);
const movs = await p.locator("tbody").innerText();
ok(/venta/i.test(movs) && /devoluci/i.test(movs), "el historial explica cada salida y entrada");

// Abrir de nuevo para el cajero
await p.goto(`${BASE}/caja/turno`);
await p.getByLabel("Dinero inicial en Caja 1").fill("10000");
await p.getByRole("button", { name: "Abrir Caja 1" }).click();
await p.getByLabel("Dinero contado en Caja 1").waitFor();

// Salir borra la copia guardada
await p.goto(`${BASE}/panel`);
await p.getByRole("button", { name: "Salir" }).click();
await p.waitForURL("**/ingresar");
await p.waitForFunction(async () => !(await (await caches.open("pos-paginas-v1")).match("/caja")));
ok(true, "salir borra la copia de la caja");

// Cajero
const cc = await b.newContext({ viewport: { width: 375, height: 700 } });
const c = await pagina(cc);
await entrar(c, "cajero@e2e.prueba");
await c.goto(`${BASE}/caja`);
const cob = c.getByRole("button", { name: "Cobrar", exact: true });
await cob.waitFor();
const sc = c.getByLabel("Buscar o escanear un producto"); await sc.fill("gall");
ok(/Quedan|Sin existencias/.test(await c.getByRole("button", { name: /Galletas/ }).innerText()), "la caja muestra las existencias");
await c.getByRole("button", { name: /Galletas/ }).click();
ok((await c.getByLabel("Descuento de Galletas").count()) === 0, "el cajero no ve descuentos");
await c.getByLabel("Cantidad de Galletas").fill("1,250");
await c.waitForFunction(() => document.querySelector("output")?.innerText.includes("1.487,5"));
ok(true, "acepta 1,250 de cantidad y calcula exacto");
await c.getByLabel("Cantidad de Galletas").fill("1.250");
await c.getByRole("alert").filter({ hasText: "Revisa la cantidad" }).waitFor();
ok(true, "sigue rechazando 1.250 por ambiguo");
await c.getByLabel("Cantidad de Galletas").fill("1");
ok((await c.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, "/caja sin desborde a 375 px");
await c.screenshot({ path: `${DIR}/movil.png`, fullPage: true });
await c.goto(`${BASE}/configuracion/ventas`);
ok(ruta(c) === "/panel", "el cajero no entra a configurar ventas");
await c.goto(`${BASE}/ventas/resumen`);
ok(ruta(c) === "/panel", "el cajero no entra al resumen del día");
await c.goto(`${BASE}/ventas`);
ok((await c.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, "/ventas sin desborde a 375 px");
await c.locator("tbody tr").first().getByRole("link").click();
await c.getByRole("heading", { name: /Venta C1/ }).waitFor();
ok((await c.getByRole("button", { name: "Anular venta" }).count()) === 0, "el cajero no puede anular");
await c.goto(`${BASE}/caja`);
await cob.waitFor();
await c.route("**/api/caja/ventas", (r) => r.abort());
const sc2 = c.getByLabel("Buscar o escanear un producto");
await sc2.fill("GAL"); await sc2.press("Enter"); await c.getByLabel("Cantidad de Galletas").waitFor();
await cob.click();
await c.getByRole("heading", { name: /Venta registrada/ }).waitFor();
await c.goto(`${BASE}/caja/turno`);
await c.getByText(/ventas por sincronizar/).waitFor();
ok(await c.getByRole("button", { name: "Cerrar Caja 1" }).isDisabled(), "no deja cerrar con ventas por sincronizar");


// Venta que el servidor rechaza al sincronizar: se reintenta y se reabre sin perderla
await c.unroute("**/api/caja/ventas");
await c.goto(`${BASE}/caja`);
await cob.waitFor();
await c.getByText("Todo sincronizado").waitFor({ timeout: 45000 });
const rechazar = (r) => r.fulfill({ status: 422, contentType: "application/json", body: JSON.stringify({ error: "Rechazada por la prueba" }) });
const venderEnCola = async () => {
  await c.route("**/api/caja/ventas", (r) => r.abort());
  const buscar = c.getByLabel("Buscar o escanear un producto");
  await buscar.fill("GAL"); await buscar.press("Enter"); await c.getByLabel("Cantidad de Galletas").waitFor();
  await cob.click();
  await c.getByRole("heading", { name: /Venta registrada/ }).waitFor();
  await c.unroute("**/api/caja/ventas");
  await c.route("**/api/caja/ventas", rechazar);
  await c.getByRole("button", { name: "Nueva venta" }).click();
  await c.getByRole("heading", { name: "Ventas que el servidor no aceptó" }).waitFor({ timeout: 45000 });
  await c.unroute("**/api/caja/ventas");
};
await venderEnCola();
ok((await c.getByText("Rechazada por la prueba").count()) === 1, "una venta rechazada queda visible con su motivo");
await c.reload();
await c.getByRole("heading", { name: "Ventas que el servidor no aceptó" }).waitFor();
ok(true, "la venta rechazada sobrevive a recargar");
await c.getByRole("button", { name: /Reintentar venta/ }).click();
await c.getByRole("heading", { name: "Ventas que el servidor no aceptó" }).waitFor({ state: "detached", timeout: 30000 });
await c.getByText("Todo sincronizado").waitFor({ timeout: 30000 });
ok(true, "reintentar la envía cuando el problema se resolvió");
await venderEnCola();
await c.getByRole("button", { name: /Reabrir venta/ }).click();
await c.getByLabel("Cantidad de Galletas").waitFor();
ok((await c.getByText("reabierta en la venta actual").count()) === 1, "reabrir lleva los productos a la venta actual sin borrar la original");
await cob.click();
await c.getByRole("heading", { name: /Venta registrada/ }).waitFor();
await c.getByRole("button", { name: "Nueva venta" }).click();
await cob.waitFor();
await c.getByText("Todo sincronizado").waitFor({ timeout: 30000 });
ok((await c.getByRole("heading", { name: "Ventas que el servidor no aceptó" }).count()) === 0, "al cobrarla de nuevo sale de la lista de rechazadas");

// Restablecer contraseñas
const cu = await b.newContext({ viewport: { width: 1100, height: 900 } });
const u = await pagina(cu);
await entrar(u, "dueno@e2e.prueba");
await u.goto(`${BASE}/configuracion/usuarios`);
await u.getByRole("button", { name: "Restablecer contraseña de Cajero" }).click();
await u.getByRole("button", { name: "Confirmar restablecer contraseña de Cajero" }).click();
const temporal = await u.locator("p.font-mono").innerText();
ok(temporal.length >= 12, "el dueño restablece la contraseña del cajero y la ve una vez");
await u.reload();
ok(!(await u.content()).includes(temporal), "al recargar, la contraseña temporal ya no aparece");
await c.goto(`${BASE}/panel`);
ok(new URL(c.url()).pathname === "/ingresar", "restablecer cierra la sesión del cajero");
await c.goto(`${BASE}/ingresar/caja-e2e`);
await c.getByLabel("Correo").fill("cajero@e2e.prueba");
await c.getByLabel("Contraseña").fill(temporal);
await c.getByRole("button", { name: "Ingresar" }).click();
await c.waitForURL("**/cambiar-contrasena");
ok(true, "con la temporal, el cajero debe cambiarla antes de seguir");

const ca = await b.newContext({ viewport: { width: 1100, height: 900 } });
const a = await pagina(ca);
await a.goto(`${BASE}/plataforma/ingresar`);
await a.getByLabel("Correo").fill("admin@e2e.prueba");
await a.getByLabel("Contraseña").fill(clave);
await a.getByRole("button", { name: "Ingresar" }).click();
await a.waitForURL("**/plataforma");
await a.getByRole("button", { name: /^Restablecer contraseña de el dueño/ }).click();
await a.getByRole("button", { name: /^Confirmar restablecer/ }).click();
const deDueno = await a.locator("p.font-mono").innerText();
ok(deDueno.startsWith("dueno@e2e.prueba: "), "la plataforma restablece la contraseña del dueño");
await a.screenshot({ path: `${DIR}/plataforma-restablecer.png`, fullPage: true });
await u.goto(`${BASE}/panel`);
ok(new URL(u.url()).pathname === "/ingresar", "y eso cierra la sesión del dueño");

const anon = await (await b.newContext()).request.get(`${BASE}/api/caja/datos`);
ok(anon.status() === 401, "la ruta de datos exige sesión");
const cabeceras = (await (await b.newContext()).request.get(`${BASE}/ingresar/caja-e2e`)).headers();
ok(
  /frame-ancestors 'none'/.test(cabeceras["content-security-policy"] ?? "") && cabeceras["x-content-type-options"] === "nosniff" && !cabeceras["x-powered-by"],
  "las páginas envían los encabezados de seguridad",
);
ok(consola.length === 0, `sin errores en la consola${consola.length ? ": " + consola.join(" | ") : ""}`);
} catch (error) {
  fallos++;
  console.log("FALLA interrumpido:", error.message.split("\n").slice(0, 6).join(" | "));
  await p.screenshot({ path: `${DIR}/fallo.png`, fullPage: true }).catch(() => undefined);
}
await b.close();
await detener().catch(() => undefined);
console.log(fallos ? `${fallos} fallos` : "Todo OK");
process.exit(fallos ? 1 : 0);
