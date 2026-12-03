// Un día de un minimercado de barrio con dos cajas a la vez, productos por peso, tres tarifas de IVA y un corte de internet. La dueña crea la Caja 2 desde la pantalla.
// Las líneas por peso se redondean hacia abajo a $ 50, el valor por defecto, y en el caso 10b a $ 100.
// Cada valor esperado se calculó a mano. Se ejecuta con `npm run test:minimercado`. Un caso que falla no detiene los siguientes.
import { chromium } from "playwright-core";
import { execSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";

const BASE = "http://localhost:3100", DIR = process.argv[2], RAIZ = process.env.RAIZ;
const { clave } = JSON.parse(readFileSync(`${DIR}/caja.json`));
let fallos = 0, aciertos = 0, srv;
const ok = (c, m) => {
  console.log(`${c ? "OK  " : "FALLA"} ${m}`);
  if (c) aciertos++;
  else fallos++;
};
const caso = async (nombre, fn) => {
  console.log(`\n# ${nombre}`);
  try {
    await fn();
  } catch (e) {
    ok(false, `interrumpido: ${e.message.split("\n").slice(0, 3).join(" | ")}`);
    const numero = nombre.split(".")[0];
    for (const [quien, p] of [["ana", a], ["luis", l], ["duena", d]]) await p.screenshot({ path: `${DIR}/fallo-${numero}-${quien}.png`, fullPage: true }).catch(() => undefined);
    await ctxA.setOffline(false);
    for (const p of [a, l]) await p.goto(`${BASE}/caja`).catch(() => undefined);
  }
};
const arrancar = async () => {
  srv = spawn("npx", ["next", "start", "-p", "3100"], { cwd: RAIZ, shell: true, env: process.env, stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/ingresar`); return; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  throw new Error("servidor no arrancó");
};
const detener = () => execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: "ignore" });

await arrancar();
const b = await chromium.launch({ channel: "chrome", headless: true });
const consola = [];
const entrar = async (ctx, email) => {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => consola.push(e.message));
  await p.goto(`${BASE}/ingresar/minimercado-e2e`);
  await p.getByLabel("Correo").fill(email);
  await p.getByLabel("Contraseña").fill(clave);
  await p.getByRole("button", { name: "Ingresar" }).click();
  await p.waitForURL("**/panel");
  return p;
};
const ctxA = await b.newContext({ viewport: { width: 1100, height: 900 } });
const ctxL = await b.newContext({ viewport: { width: 390, height: 844 } });
const ctxD = await b.newContext({ viewport: { width: 1100, height: 900 } });
const a = await entrar(ctxA, "ana@e2e.prueba");
const l = await entrar(ctxL, "luis@e2e.prueba");
const d = await entrar(ctxD, "duena@e2e.prueba");

const cobrarBtn = (p) => p.getByRole("button", { name: "Cobrar", exact: true });
const elegirCaja = (p, nombre) => p.locator("select").filter({ has: p.locator("option", { hasText: "Caja 2" }) }).selectOption({ label: nombre });
const abrirCaja = async (p, nombre) => {
  await p.goto(`${BASE}/caja`);
  await cobrarBtn(p).waitFor();
  if (nombre) await elegirCaja(p, nombre);
};
const buscador = (p) => p.getByLabel("Buscar o escanear un producto");
const agregar = async (p, texto, boton) => {
  await buscador(p).fill(texto);
  if (boton) await p.getByRole("list", { name: "Resultados" }).getByRole("button", { name: boton }).click();
  else await buscador(p).press("Enter");
};
const esperarTotal = (p, t) => p.waitForFunction((v) => document.querySelector("output")?.innerText.includes(v), t);
const cobrar = async (p, captura) => {
  await cobrarBtn(p).click();
  await p.getByRole("heading", { name: /Venta registrada/ }).waitFor({ timeout: 15000 });
  const recibo = p.getByLabel("Recibo");
  const texto = await recibo.innerText();
  const numero = (await recibo.locator("dd").first().innerText()).trim();
  if (captura) {
    await recibo.screenshot({ path: `${DIR}/${captura}.png` });
    // Así lo ve la impresora: Chrome en modo de impresión, en papel de 80 mm.
    await p.emulateMedia({ media: "print" });
    await p.screenshot({ path: `${DIR}/${captura}-impresion.png`, fullPage: true });
    await p.pdf({ path: `${DIR}/${captura}.pdf`, width: "80mm", printBackground: true });
    await p.emulateMedia({ media: "screen" });
  }
  await p.getByRole("button", { name: "Nueva venta" }).click();
  await cobrarBtn(p).waitFor();
  return { texto, numero };
};
const abrirVenta = async (p, texto) => {
  await p.goto(`${BASE}/ventas`);
  await p.locator("tbody tr").filter({ hasText: texto }).last().getByRole("link").click();
  await p.getByRole("heading", { name: /^Venta / }).waitFor();
};
const filasVentas = async () => {
  await d.goto(`${BASE}/ventas`);
  return d.locator("tbody tr").count();
};
const existencias = async (p) =>
  p.evaluate(async () => {
    const nombre = (await indexedDB.databases()).map((x) => x.name).find((n) => n?.startsWith("pos-"));
    const r = await fetch("/api/caja/datos", { headers: { "x-pos-usuario": nombre.slice(-36) } });
    const { catalogo } = await r.json();
    return Object.fromEntries(catalogo.map((x) => [x.sku, x.existencia]));
  });

// El dinero se lleva en centavos enteros, igual que el sistema.
const caja1 = { efectivo: 0, transferencia: 0, tarjeta: 0 };
const caja2 = { efectivo: 0, transferencia: 0, tarjeta: 0 };
let vendido = 0, devuelto = 0;
// Igual que formatearDinero: pesos enteros, o dos cifras si hay centavos.
const pesos = (centavos) => {
  const entero = String(Math.trunc(Math.abs(centavos) / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const resto = Math.abs(centavos) % 100;
  return `${centavos < 0 ? "-" : ""}${entero}${resto ? `,${String(resto).padStart(2, "0")}` : ""}`;
};

const tarjetaCaja = (nombre) => d.getByRole("listitem").filter({ has: d.getByRole("heading", { name: nombre, exact: true }) });

await caso("0. La dueña crea la Caja 2 desde su celular", async () => {
  await d.setViewportSize({ width: 375, height: 800 });
  await d.goto(`${BASE}/panel`);
  await d.getByRole("link", { name: "Administrar cajas" }).click();
  await d.waitForURL("**/configuracion/cajas");
  await d.getByLabel("Nombre de la caja").fill("caja 1");
  await d.getByRole("button", { name: "Agregar caja" }).click();
  await d.locator("main").getByRole("alert").filter({ hasText: "Ya hay una caja con ese nombre." }).waitFor();
  ok(true, "un nombre repetido, aunque cambien las mayúsculas, se rechaza");
  await d.getByLabel("Nombre de la caja").fill("Caja 2");
  await d.getByRole("button", { name: "Agregar caja" }).click();
  await tarjetaCaja("Caja 2").waitFor();
  ok((await tarjetaCaja("Caja 2").innerText()).includes("Serie C2"), "la Caja 2 recibe la serie C2");
  await d.getByLabel("Nombre de la caja").fill("Caja de prueba");
  await d.getByRole("button", { name: "Agregar caja" }).click();
  await tarjetaCaja("Caja de prueba").waitFor();
  await d.getByRole("button", { name: "Desactivar Caja de prueba", exact: true }).click();
  await d.getByRole("button", { name: "Activar Caja de prueba", exact: true }).waitFor();
  ok(await d.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "la pantalla de cajas cabe en 375 px");
  await d.screenshot({ path: `${DIR}/cajas-celular.png`, fullPage: true });
  await l.goto(`${BASE}/caja/turno`);
  await l.getByLabel("Dinero inicial en Caja 2").waitFor();
  ok(!(await l.locator("main").innerText()).includes("Caja de prueba"), "la caja desactivada no aparece para abrir turno");
  await d.setViewportSize({ width: 1100, height: 900 });
});

await caso("1. Abren las dos cajas: Ana la 1 y Luis la 2, en su celular", async () => {
  await a.goto(`${BASE}/caja/turno`);
  await a.getByLabel("Dinero inicial en Caja 1").fill("100000");
  await a.getByRole("button", { name: "Abrir Caja 1" }).click();
  await a.getByLabel("Dinero contado en Caja 1").waitFor();
  caja1.efectivo = 10000000;
  await l.goto(`${BASE}/caja/turno`);
  await l.getByLabel("Dinero inicial en Caja 2").fill("50000");
  await l.getByRole("button", { name: "Abrir Caja 2" }).click();
  await l.getByLabel("Dinero contado en Caja 2").waitFor();
  caja2.efectivo = 5000000;
  ok(true, "dos turnos abiertos al mismo tiempo, con bases de $ 100.000 y $ 50.000");
  await abrirCaja(a, "Caja 1");
  await abrirCaja(l, "Caja 2");
  ok(await l.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "la caja cabe en el celular de Luis (390 px)");
  await d.goto(`${BASE}/configuracion/cajas`);
  ok((await tarjetaCaja("Caja 2").innerText()).includes("turno abierto"), "la dueña ve la Caja 2 con turno abierto");
  await d.getByRole("button", { name: "Desactivar Caja 2", exact: true }).click();
  await tarjetaCaja("Caja 2").getByRole("alert").filter({ hasText: "Cierra el turno" }).waitFor();
  ok(true, "no deja desactivar una caja con el turno abierto");
  await d.screenshot({ path: `${DIR}/cajas-pc.png`, fullPage: true });
});

await caso("2. Queso por peso y dos gaseosas por código de barras, con billete de 20.000", async () => {
  await agregar(a, "queso", /Queso campesino/);
  await a.getByLabel("Cantidad de Queso campesino").fill("0,750");
  await agregar(a, "7700000000101");
  await agregar(a, "7700000000101");
  await esperarTotal(a, "19.150");
  await a.getByLabel("Recibido").fill("20000");
  const { texto } = await cobrar(a, "recibo-peso");
  caja1.efectivo += 1915000;
  vendido += 1915000;
  ok(texto.includes("14.150"), "0,750 kg × $ 18.900 = $ 14.175, que baja a $ 14.150");
  ok(texto.includes("0,75 kg × $ 18.900/kg"), "el recibo dice la unidad: 0,75 kg × $ 18.900/kg");
  ok(texto.includes("19.150") && texto.includes("850"), "total $ 19.150 y cambio $ 850");
  ok(texto.includes("798,32"), "solo las gaseosas llevan IVA: $ 798,32 del 19 % incluido en $ 5.000");
});

await caso("3. Tomate por peso y tres arroces, parte en efectivo y parte por transferencia", async () => {
  await agregar(a, "tomate", /Tomate chonto/);
  await a.getByLabel("Cantidad de Tomate chonto").fill("1,235");
  await agregar(a, "7700000000200");
  await a.getByLabel("Cantidad de Arroz blanco 500 g").fill("3");
  await esperarTotal(a, "13.600");
  await a.getByLabel("Recibido").fill("10000");
  await a.getByRole("button", { name: "Agregar otro medio" }).click();
  await a.getByLabel("Medio de pago").nth(1).selectOption("transferencia");
  await a.getByLabel("Valor").fill("3600");
  const { texto } = await cobrar(a);
  caja1.efectivo += 1000000;
  caja1.transferencia += 360000;
  vendido += 1360000;
  ok(texto.includes("4.900") && texto.includes("8.700"), "1,235 kg × $ 4.000 = $ 4.940, que baja a $ 4.900; 3 × $ 2.900 = $ 8.700 sin redondeo");
  ok(texto.includes("414,29"), "el IVA del 5 % del arroz es $ 414,29");
});

await caso("4. Un peso que dejaría centavos: 0,333 kg de queso", async () => {
  await agregar(a, "queso", /Queso campesino/);
  await a.getByLabel("Cantidad de Queso campesino").fill("0,333");
  await esperarTotal(a, "6.250");
  await a.getByLabel("Recibido").fill("6300");
  const { texto } = await cobrar(a, "recibo-redondeado");
  caja1.efectivo += 625000;
  vendido += 625000;
  ok(texto.includes("6.250") && !texto.includes("6.293"), "$ 6.293,70 baja a $ 6.250: no se cobran centavos");
  ok(/Cambio\s*\$ 50/.test(texto), "el cambio es $ 50, que sí se puede entregar");
});

await caso("5. Luis: pan buscado por nombre y huevos, pagados con tarjeta", async () => {
  await agregar(l, "pan", /Pan tajado/);
  await agregar(l, "huevos", /Huevos AA/);
  await esperarTotal(l, "22.700");
  await l.getByLabel("Medio de pago").selectOption("tarjeta");
  const { texto } = await cobrar(l);
  caja2.tarjeta += 2270000;
  vendido += 2270000;
  ok(texto.includes("Tarjeta") && texto.includes("22.700"), "venta de $ 22.700 con tarjeta en la Caja 2");
});

await caso("6. Luis hace doble clic en Cobrar con afán", async () => {
  const antes = await filasVentas();
  await agregar(l, "7700000000118");
  await esperarTotal(l, "4.300");
  await cobrarBtn(l).dblclick();
  await l.getByRole("heading", { name: /Venta registrada/ }).waitFor({ timeout: 15000 });
  await l.getByRole("button", { name: "Nueva venta" }).click();
  await cobrarBtn(l).waitFor();
  caja2.efectivo += 430000;
  vendido += 430000;
  ok((await filasVentas()) === antes + 1, "queda una sola venta");
});

await caso("7. Las dos cajas cobran en el mismo instante", async () => {
  const antes = await filasVentas();
  await agregar(a, "7700000000101");
  await agregar(l, "7700000000101");
  await esperarTotal(a, "2.500");
  await esperarTotal(l, "2.500");
  const [ra, rl] = await Promise.all([cobrar(a), cobrar(l)]);
  caja1.efectivo += 250000;
  caja2.efectivo += 250000;
  vendido += 500000;
  ok(ra.numero !== rl.numero, `cada caja numera su recibo: ${ra.numero} y ${rl.numero}`);
  ok((await filasVentas()) === antes + 2, "las dos ventas quedan, sin perder ninguna");
});

await caso("8. Se va el internet en la mitad de una venta", async () => {
  await a.waitForFunction(async () => Boolean(await (await caches.open("pos-paginas-v1")).match("/caja")), null, { timeout: 20000 });
  await a.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 20000 });
  await a.waitForTimeout(800);
  const antes = await filasVentas();
  await agregar(a, "tomate", /Tomate chonto/);
  await a.getByLabel("Cantidad de Tomate chonto").fill("0,5");
  await ctxA.setOffline(true);
  await agregar(a, "7700000000200");
  await esperarTotal(a, "4.900");
  const primera = await cobrar(a);
  await agregar(a, "7700000000101");
  await esperarTotal(a, "2.500");
  const segunda = await cobrar(a);
  caja1.efectivo += 490000 + 250000;
  vendido += 740000;
  ok(/\d/.test(primera.numero) && /\d/.test(segunda.numero), `sin internet cada recibo sale con su número: ${primera.numero} y ${segunda.numero}`);
  ok((await a.locator("[role=status]").first().innerText()).includes("2 por sincronizar"), "quedan 2 ventas por subir");
  await ctxA.setOffline(false);
  await a.waitForFunction(() => document.querySelector("[role=status]")?.innerText.includes("Todo sincronizado"), null, { timeout: 45000 });
  ok(true, "al volver el internet se sincronizan solas");
  ok((await filasVentas()) === antes + 2, "llegan exactamente 2 ventas, sin duplicados");
  for (const n of [primera.numero, segunda.numero]) {
    ok((await d.locator("tbody tr").filter({ has: d.getByRole("link", { name: n, exact: true }) }).count()) === 1, `el recibo ${n} conserva su número en el servidor`);
  }
});

await caso("9. Devolución parcial por peso: al cliente le pesaron de más", async () => {
  await abrirVenta(d, "$ 19.150");
  const region = d.getByRole("region", { name: "Devolver productos" });
  await region.getByLabel(/Queso campesino/).fill("0,250");
  await region.getByLabel("Motivo").fill("Le pesaron de más");
  await d.getByRole("button", { name: "Registrar devolución" }).click();
  await d.getByRole("heading", { name: "Anulaciones y devoluciones" }).waitFor();
  caja1.efectivo -= 470000;
  devuelto += 470000;
  ok((await d.locator("main").innerText()).includes("4.700"), "0,250 de 0,750 kg vendidos en $ 14.150 son $ 4.716,67: se devuelven $ 4.700, el múltiplo más cercano");
});

await caso("10. Bolsa de hielo, que no está creada, como Varios", async () => {
  await agregar(a, "varios", /Varios/);
  await a.getByLabel("Precio de Varios").fill("3000");
  await a.getByLabel("Qué se vendió en Varios").fill("Bolsa de hielo");
  await esperarTotal(a, "3.000");
  const { texto } = await cobrar(a);
  caja1.efectivo += 300000;
  vendido += 300000;
  ok(texto.includes("Varios: Bolsa de hielo"), "el recibo dice qué se vendió");
});

await caso("10b. La dueña cambia el redondeo a $ 100 con una venta en pantalla", async () => {
  await agregar(a, "queso", /Queso campesino/);
  await a.getByLabel("Cantidad de Queso campesino").fill("0,333");
  await esperarTotal(a, "6.250");
  await d.goto(`${BASE}/configuracion/ventas`);
  await d.setViewportSize({ width: 375, height: 800 });
  ok(await d.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "la configuración cabe en 375 px");
  await d.getByLabel("Redondeo de productos por peso").selectOption({ label: "Hacia abajo, a $ 100" });
  await d.getByRole("button", { name: "Guardar" }).click();
  await d.getByText("Configuración guardada.").waitFor();
  await d.setViewportSize({ width: 1100, height: 900 });
  await cobrarBtn(a).click();
  await a.getByRole("alert").filter({ hasText: "redondeo cambió" }).waitFor();
  ok(true, "la caja con el redondeo viejo no cobra: avisa que cambió");
  await esperarTotal(a, "6.200");
  ok(true, "la venta en pantalla se recalcula sola a $ 6.200");
  await cobrar(a);
  caja1.efectivo += 620000;
  vendido += 620000;
});

await caso("11. La dueña anula la leche que Luis cobró por error", async () => {
  await abrirVenta(d, "$ 4.300");
  await d.getByRole("region", { name: "Anular la venta" }).getByLabel("Motivo").fill("El cliente no la llevó");
  await d.getByRole("button", { name: "Anular venta" }).click();
  await d.getByRole("heading", { name: "Anulaciones y devoluciones" }).waitFor();
  caja2.efectivo -= 430000;
  devuelto += 430000;
  ok(true, "anulada; el dinero sale de la Caja 2, que es la de la venta");
});

await caso("12. Cierre de la Caja 1 con un sobrante de 1.000", async () => {
  await a.goto(`${BASE}/caja/turno`);
  await a.getByLabel("Dinero contado en Caja 1").fill(pesos(caja1.efectivo + 100000).replaceAll(".", ""));
  await a.getByLabel("Total del datáfono en Caja 1").fill(String(caja1.tarjeta / 100));
  await a.getByLabel("Total recibido por transferencia en Caja 1").fill(String(caja1.transferencia / 100));
  await a.getByLabel("Total recibido por otros medios en Caja 1").fill("0");
  await a.getByRole("button", { name: "Cerrar Caja 1" }).click();
  const r = a.getByRole("status", { name: "Resultado del cierre" });
  await r.waitFor();
  const texto = await r.innerText();
  ok(texto.includes(pesos(caja1.efectivo)), `esperado en efectivo: $ ${pesos(caja1.efectivo)}, igual a la cuenta manual`);
  ok(texto.includes("1.000") && (texto.match(/no cuadra/g) ?? []).length === 1, "señala solo el sobrante de $ 1.000; la transferencia cuadra");
  ok(!/\d,\d\d/.test(texto), "el cierre no tiene centavos que contar");
  await a.screenshot({ path: `${DIR}/cierre-caja-1.png`, fullPage: true });
});

await caso("13. Cierre de la Caja 2 con un faltante de 500, sin tocar la Caja 1", async () => {
  await l.goto(`${BASE}/caja/turno`);
  await l.getByLabel("Dinero contado en Caja 2").fill(String((caja2.efectivo - 50000) / 100));
  await l.getByLabel("Total del datáfono en Caja 2").fill(String(caja2.tarjeta / 100));
  await l.getByLabel("Total recibido por transferencia en Caja 2").fill("0");
  await l.getByLabel("Total recibido por otros medios en Caja 2").fill("0");
  await l.getByRole("button", { name: "Cerrar Caja 2" }).click();
  const r = l.getByRole("status", { name: "Resultado del cierre" });
  await r.waitFor();
  const texto = await r.innerText();
  ok(texto.includes(pesos(caja2.efectivo)), `esperado en efectivo: $ ${pesos(caja2.efectivo)}, igual a la cuenta manual`);
  ok(texto.includes("-500") && (texto.match(/no cuadra/g) ?? []).length === 1, "señala solo el faltante de $ 500; el datáfono cuadra");
  ok(await l.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "el cierre cabe en el celular");
});

await caso("14. El resumen del día cuadra con la suma de los casos", async () => {
  await d.goto(`${BASE}/ventas/resumen`);
  const total = await d.locator("tbody tr").filter({ has: d.locator("th", { hasText: /^Total$/ }) }).innerText();
  ok(total.includes(pesos(vendido)), `vendido: $ ${pesos(vendido)}`);
  ok(total.includes(pesos(devuelto)), `devuelto: $ ${pesos(devuelto)}`);
  ok(total.includes(pesos(vendido - devuelto)), `neto: $ ${pesos(vendido - devuelto)}`);
  const cierres = await d.locator("main").innerText();
  ok(cierres.includes("1.000") && cierres.includes("-500"), "muestra el sobrante y el faltante de cada caja");
  await d.screenshot({ path: `${DIR}/resumen.png`, fullPage: true });
});

await caso("15. Las existencias finales coinciden con lo vendido y devuelto", async () => {
  // Con las dos cajas cerradas no aparece Cobrar: basta con que la caja cargue sus datos.
  await d.goto(`${BASE}/caja`);
  await d.locator("[role=status]").first().waitFor();
  const stock = await existencias(d);
  // Queso: 5 - 0,750 - 0,333 + 0,250 - 0,333. Tomate: 20 - 1,235 - 0,5. Gaseosa: 24 - 2 - 2 - 1. La leche anulada vuelve.
  const esperado = { "QUE-C": "3.834", "TOM-C": "18.265", "ARR-5": "36", "GAS-4": "19", "PAN-T": "9", "HUE-30": "5", "LEC-1": "12" };
  for (const [sku, n] of Object.entries(esperado)) ok(Number(stock[sku]) === Number(n), `${sku}: esperado ${n}, sistema ${stock[sku]}`);
});

ok(consola.length === 0, `sin errores en la página${consola.length ? ": " + consola.join(" | ") : ""}`);
await b.close();
detener();
console.log(`\n${aciertos} OK, ${fallos} fallos`);
process.exit(fallos ? 1 : 0);
