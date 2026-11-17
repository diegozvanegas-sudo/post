// Un día de una tienda de accesorios para celular, con cuentas exactas de efectivo e inventario.
// Se ejecuta con `npm run test:casos`. Un caso que falla no detiene los siguientes.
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
    // Empieza el siguiente caso limpio, para no confundir un fallo con los que arrastra.
    await ctxC.setOffline(false);
    if (!(await fetch(`${BASE}/ingresar`).catch(() => null))) await arrancar();
    for (const p of [c, d]) await p.goto(`${BASE}/caja`).catch(() => undefined);
  }
};
const arrancar = async () => {
  srv = spawn("npx", ["next", "start", "-p", "3100"], { cwd: RAIZ, shell: true, env: process.env, stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/ingresar`); return; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  throw new Error("servidor no arrancó");
};
const detener = async () => {
  execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { await fetch(`${BASE}/ingresar`); await new Promise((r) => setTimeout(r, 250)); } catch { return; } }
};

await arrancar();
const b = await chromium.launch({ channel: "chrome", headless: true });
const entrar = async (ctx, email) => {
  const p = await ctx.newPage();
  await p.goto(`${BASE}/ingresar/accesorios-e2e`);
  await p.getByLabel("Correo").fill(email);
  await p.getByLabel("Contraseña").fill(clave);
  await p.getByRole("button", { name: "Ingresar" }).click();
  await p.waitForURL("**/panel");
  return p;
};
const ctxC = await b.newContext({ viewport: { width: 1100, height: 900 } });
const ctxD = await b.newContext({ viewport: { width: 1100, height: 900 } });
let c = await entrar(ctxC, "cajero@e2e.prueba");
const d = await entrar(ctxD, "dueno@e2e.prueba");

const cobrarBtn = (p) => p.getByRole("button", { name: "Cobrar", exact: true });
const abrirCaja = async (p) => { await p.goto(`${BASE}/caja`); await cobrarBtn(p).waitFor(); };
const buscador = (p) => p.getByLabel("Buscar o escanear un producto");
const agregar = async (p, texto, boton) => {
  await buscador(p).fill(texto);
  if (boton) await p.getByRole("list", { name: "Resultados" }).getByRole("button", { name: boton }).click();
  else await buscador(p).press("Enter");
};
const total = (p) => p.getByLabel("Total de la venta").innerText();
const esperarTotal = (p, t) => p.waitForFunction((v) => document.querySelector("output")?.innerText.includes(v), t);
const cobrar = async (p) => {
  await cobrarBtn(p).click();
  await p.getByRole("heading", { name: /Venta registrada/ }).waitFor({ timeout: 15000 });
  const recibo = await p.getByLabel("Recibo").innerText();
  await p.getByRole("button", { name: "Nueva venta" }).click();
  await cobrarBtn(p).waitFor();
  return recibo;
};
const FORRO_N = /iPhone 13 negro/, FORRO_A = /iPhone 13 azul/, FORRO_S = /Samsung A15 negro/, VID_I = /Vidrio templado · iPhone 13/, VID_S = /Vidrio templado · Samsung A15/;

// Consulta real del servidor, tal como la usa la caja.
const existencias = async (p) =>
  p.evaluate(async () => {
    const nombre = (await indexedDB.databases()).map((x) => x.name).find((n) => n?.startsWith("pos-"));
    const r = await fetch("/api/caja/datos", { headers: { "x-pos-usuario": nombre.slice(-36) } });
    const { catalogo } = await r.json();
    return Object.fromEntries(catalogo.filter((x) => !x.producto.startsWith("Referencia")).map((x) => [x.sku, Number(x.existencia)]));
  });
const abrirVenta = async (p, texto) => {
  await p.goto(`${BASE}/ventas`);
  await p.locator("tbody tr").filter({ hasText: texto }).last().getByRole("link").click();
  await p.getByRole("heading", { name: /Venta C1/ }).waitFor();
};
const cambiarPrecio = async (precio) => {
  await d.goto(`${BASE}/productos?q=Cargador`);
  await d.locator('tbody a[href^="/productos/"]').first().click();
  await d.waitForURL(/productos\/[0-9a-f-]{36}/);
  await d.locator("article").getByLabel("Precio con impuesto").fill(precio);
  await d.locator("article").getByRole("button", { name: /Guardar/ }).click();
  await d.locator("article").getByText(`$ ${precio.replace(/\B(?=(\d{3})+(?!\d))/g, ".")}`).first().waitFor();
};

let efectivo = 0;

await caso("1. El cajero abre el turno con la base del día", async () => {
  await c.goto(`${BASE}/caja/turno`);
  await c.getByLabel("Dinero inicial en Caja 1").fill("200000");
  await c.getByRole("button", { name: "Abrir Caja 1" }).click();
  await c.getByLabel("Dinero contado en Caja 1").waitFor();
  efectivo = 200000;
  ok(true, "caja abierta con $ 200.000");
  await abrirCaja(c);
});

await caso("2. Cliente lleva forro y vidrio, y paga con un billete de 50.000", async () => {
  await agregar(c, "iphone 13 negro", FORRO_N);
  await agregar(c, "vidrio", VID_I);
  await esperarTotal(c, "37.000");
  await c.getByLabel("Recibido").fill("50000");
  const r = await cobrar(c);
  efectivo += 37000;
  ok(r.includes("37.000") && r.includes("13.000"), "total 37.000 y cambio 13.000");
});

await caso("3. Cargador con lector de barras, paga por Nequi", async () => {
  await agregar(c, "7709990000011");
  await esperarTotal(c, "45.000");
  await c.getByLabel("Medio de pago").selectOption("transferencia");
  const r = await cobrar(c);
  ok(r.includes("Transferencia") && r.includes("45.000"), "se registra como transferencia, sin tocar el efectivo");
});

await caso("4. Audífonos de 89.000: 50.000 en efectivo y el resto por Nequi", async () => {
  await agregar(c, "AUD-N");
  await esperarTotal(c, "89.000");
  await c.getByLabel("Recibido").fill("50000");
  await cobrarBtn(c).click();
  await c.getByRole("alert").filter({ hasText: "Falta" }).waitFor();
  ok((await c.getByRole("alert").filter({ hasText: "Falta" }).innerText()).includes("39.000"), "avisa que faltan 39.000");
  await c.getByRole("button", { name: "Agregar otro medio" }).click();
  await c.getByLabel("Medio de pago").nth(1).selectOption("transferencia");
  await c.getByLabel("Valor").fill("39000");
  const r = await cobrar(c);
  efectivo += 50000;
  ok(r.includes("Efectivo") && r.includes("Transferencia"), "pago mixto en el recibo");
});

await caso("5. Pago con tarjeta: el datáfono no da cambio", async () => {
  await agregar(c, "samsung a15 negro", FORRO_S);
  await esperarTotal(c, "22.000");
  await c.getByLabel("Medio de pago").selectOption("tarjeta");
  await c.getByLabel("Valor").fill("30000");
  await cobrarBtn(c).click();
  await c.getByRole("alert").filter({ hasText: "efectivo" }).waitFor();
  ok(true, "rechaza cobrar de más con tarjeta");
  await c.getByLabel("Valor").fill("");
  await cobrar(c);
  ok(true, "con el valor exacto sí cobra");
});

await caso("6. El cliente se arrepiente de un producto antes de pagar", async () => {
  await agregar(c, "vidrio", VID_I);
  await agregar(c, "7709990000011");
  await esperarTotal(c, "57.000");
  await c.getByRole("button", { name: /Quitar Cargador/ }).click();
  await esperarTotal(c, "12.000");
  await cobrar(c);
  efectivo += 12000;
  ok(true, "quitar el producto baja el total a 12.000");
});

await caso("7. Vidrio con instalación: servicio sin inventario y sin IVA", async () => {
  await agregar(c, "vidrio", VID_I);
  await agregar(c, "SERV-I");
  await esperarTotal(c, "17.000");
  const r = await cobrar(c);
  efectivo += 17000;
  ok(r.includes("1.915,97"), "el IVA solo se aplica al vidrio: $ 1.915,97");
});

await caso("8. Descuento por combo: solo el dueño, y con motivo", async () => {
  await agregar(c, "iphone 13 azul", FORRO_A);
  ok((await c.getByLabel(/Descuento de/).count()) === 0, "el cajero no puede dar descuentos");
  await c.getByRole("button", { name: /Quitar Forro/ }).click();
  await abrirCaja(d);
  await agregar(d, "iphone 13 azul", FORRO_A);
  await d.getByLabel(/Descuento de/).fill("3000");
  await esperarTotal(d, "22.000");
  await cobrarBtn(d).click();
  await d.getByRole("alert").filter({ hasText: "motivo" }).waitFor();
  ok(true, "sin motivo no deja cobrar");
  await d.getByLabel("Motivo del descuento").fill("Cliente frecuente");
  const r = await cobrar(d);
  efectivo += 22000;
  ok(r.includes("3.000"), "el recibo muestra el descuento");
});

await caso("9. Doble clic en Cobrar con afán", async () => {
  const antes = (await (await d.goto(`${BASE}/ventas`)) && d.locator("tbody tr").count());
  await agregar(c, "vidrio", VID_S);
  await esperarTotal(c, "12.000");
  await cobrarBtn(c).dblclick();
  await c.getByRole("heading", { name: /Venta registrada/ }).waitFor();
  await c.getByRole("button", { name: "Nueva venta" }).click();
  await cobrarBtn(c).waitFor();
  efectivo += 12000;
  await d.goto(`${BASE}/ventas`);
  ok((await d.locator("tbody tr").count()) === (await antes) + 1, "queda una sola venta");
});

await caso("10. Cambio de producto: trajo el forro de otro modelo", async () => {
  await abrirVenta(d, "$ 37.000");
  const region = d.getByRole("region", { name: "Devolver productos" });
  await region.getByLabel(/Forro silicona · iPhone 13 negro/).fill("1");
  await region.getByLabel("Motivo").fill("Modelo equivocado");
  await d.getByRole("button", { name: "Registrar devolución" }).click();
  await d.getByRole("heading", { name: "Anulaciones y devoluciones" }).waitFor();
  efectivo -= 25000;
  await agregar(c, "samsung a15 negro", FORRO_S);
  await esperarTotal(c, "22.000");
  await cobrar(c);
  efectivo += 22000;
  ok(true, "devolución de 25.000 y venta nueva de 22.000; el cliente recibe 3.000");
});

await caso("11. Garantía: cargador dañado que no vuelve a la vitrina", async () => {
  await abrirVenta(d, "$ 45.000");
  const region = d.getByRole("region", { name: "Devolver productos" });
  await region.getByLabel(/Cargador 20W/).fill("1");
  await region.getByLabel("Motivo").fill("Garantía: no carga");
  await region.getByLabel(/Cómo se devuelve/).selectOption("transferencia");
  await region.getByLabel(/vuelven al inventario/).uncheck();
  await d.getByRole("button", { name: "Registrar devolución" }).click();
  await d.getByRole("heading", { name: "Anulaciones y devoluciones" }).waitFor();
  ok((await existencias(d))["CAR-20"] === 9, "el dinero se devuelve y el cargador dañado no suma al inventario");
});

await caso("12. Venta registrada por error", async () => {
  await abrirVenta(c, "$ 12.000");
  ok((await c.getByRole("button", { name: "Anular venta" }).count()) === 0, "el cajero no puede anular");
  await d.goto(c.url());
  await d.getByRole("region", { name: "Anular la venta" }).getByLabel("Motivo").fill("Se cobró dos veces en el papel");
  await d.getByRole("button", { name: "Anular venta" }).click();
  await d.getByRole("heading", { name: "Anulaciones y devoluciones" }).waitFor();
  efectivo -= 12000;
  ok((await d.getByLabel("Recibo").innerText()).includes("12.000"), "la venta original se conserva");
  await abrirCaja(c);
});

await caso("13. Sale plata para el proveedor y entran monedas", async () => {
  await d.goto(`${BASE}/caja/turno`);
  const mov = async (tipo, valor, motivo) => {
    await d.getByLabel("Tipo").selectOption(tipo);
    await d.getByLabel("Valor").fill(valor);
    await d.getByLabel("Motivo").fill(motivo);
    await d.getByRole("button", { name: "Registrar en Caja 1" }).click();
    await d.getByText("Movimiento registrado.").waitFor();
    await d.reload();
  };
  await mov("retiro", "100000", "Pago a proveedor");
  await mov("ingreso", "20000", "Monedas para cambio");
  efectivo += -100000 + 20000;
  ok(true, "retiro e ingreso registrados con motivo");
});

await caso("14. Dos personas venden el último cable al tiempo", async () => {
  await d.goto(`${BASE}/configuracion/ventas`);
  await d.getByLabel("Permitir vender sin existencias").uncheck();
  await d.getByRole("button", { name: "Guardar" }).click();
  await d.getByText("Configuración guardada.").waitFor();
  await abrirCaja(d);
  await agregar(c, "7709990000028");
  await agregar(d, "7709990000028");
  await esperarTotal(c, "15.000");
  await esperarTotal(d, "15.000");
  await cobrar(c);
  efectivo += 15000;
  await cobrarBtn(d).click();
  await d.getByRole("alert").filter({ hasText: "existencias" }).waitFor();
  ok((await existencias(d))["CAB-C"] === 0, "la primera se vende, la segunda se rechaza y no queda negativo");
  await d.getByRole("button", { name: /Quitar Cable/ }).click();
  await d.goto(`${BASE}/configuracion/ventas`);
  await d.getByLabel("Permitir vender sin existencias").check();
  await d.getByRole("button", { name: "Guardar" }).click();
  await d.getByText("Configuración guardada.").waitFor();
});

await caso("15. El dueño sube un precio mientras el cajero tiene la venta en pantalla", async () => {
  await agregar(c, "7709990000011");
  await esperarTotal(c, "45.000");
  await cambiarPrecio("48000");
  await cobrarBtn(c).click();
  await c.getByRole("alert").filter({ hasText: "precio" }).waitFor();
  ok(true, "avisa que el precio cambió, sin cobrar el valor viejo");
  await esperarTotal(c, "48.000");
  ok((await total(c)).includes("48.000"), "la venta en pantalla se actualiza al precio nuevo");
  await cobrar(c);
  efectivo += 48000;
  ok(true, "se puede cobrar sin rehacer la venta");
});

await caso("16. Se va la luz y el internet a mediodía", async () => {
  await c.waitForFunction(async () => Boolean(await (await caches.open("pos-paginas-v1")).match("/caja")), null, { timeout: 20000 });
  await c.waitForFunction(() => navigator.serviceWorker.controller !== null, null, { timeout: 20000 });
  await c.waitForTimeout(800);
  await cambiarPrecio("50000");
  await detener();
  await ctxC.setOffline(true);
  await agregar(c, "7709990000011");
  await esperarTotal(c, "48.000");
  await cobrar(c);
  efectivo += 48000;
  ok(true, "sin internet vende con el último precio conocido");
  await c.close();
  c = await ctxC.newPage();
  await abrirCaja(c);
  ok((await c.locator("[role=status]").first().innerText()).includes("1 por sincronizar"), "tras cerrar el navegador la venta sigue guardada");
  await agregar(c, "vidrio", VID_S);
  await esperarTotal(c, "12.000");
  await cobrar(c);
  efectivo += 12000;
  ok((await c.locator("[role=status]").first().innerText()).includes("2 por sincronizar"), "sigue vendiendo: 2 por subir");
  await arrancar();
  await ctxC.setOffline(false);
  await c.waitForFunction(() => document.querySelector("[role=status]")?.innerText.includes("Todo sincronizado"), null, { timeout: 45000 });
  ok(true, "al volver el internet se sincroniza solo");
  await d.goto(`${BASE}/ventas?revisar=1`);
  await d.locator("tbody tr").first().getByRole("link").click();
  await d.getByText(/El precio de Cargador 20W cambió/).waitFor();
  ok(true, "la venta al precio viejo queda por revisar");
});

await caso("17. Llega mercancía y se crea un producto nuevo durante el día", async () => {
  await d.goto(`${BASE}/inventario?q=Cable`);
  await d.getByRole("link", { name: /Ajustar Cable/ }).click();
  await d.getByLabel("Cantidad").fill("10");
  await d.getByLabel("Motivo").fill("Compra a proveedor");
  await d.getByRole("button", { name: "Registrar movimiento" }).click();
  await d.getByText("Movimiento registrado.").waitFor();
  ok((await existencias(d))["CAB-C"] === 10, "las 10 unidades entran por movimiento");
  await d.goto(`${BASE}/productos/nuevo`);
  await d.getByLabel("Nombre del producto").fill("Soporte para carro");
  await d.getByLabel("Precio con impuesto").fill("30000");
  await d.getByRole("button", { name: "Crear producto" }).click();
  await d.waitForURL(/productos\/[0-9a-f-]{36}/);
  await agregar(c, "soporte");
  const inmediato = (await c.getByRole("list", { name: "Resultados" }).count()) > 0;
  console.log(`DATO producto nuevo visible sin recargar la caja: ${inmediato ? "sí" : "no"}`);
  await c.reload();
  await cobrarBtn(c).waitFor();
  await c.waitForTimeout(500);
  await agregar(c, "soporte", /Soporte para carro/);
  await esperarTotal(c, "30.000");
  await c.getByRole("button", { name: /Quitar Soporte/ }).click();
  ok(true, "el cajero lo encuentra al recargar");
});

await caso("18. Catálogo grande: más de 3.000 referencias", async () => {
  const inicio = Date.now();
  await c.reload();
  await cobrarBtn(c).waitFor();
  const carga = Date.now() - inicio;
  await c.waitForTimeout(300);
  const t0 = Date.now();
  await buscador(c).fill("Referencia 2999");
  await c.getByRole("list", { name: "Resultados" }).getByRole("button", { name: /Referencia 2999/ }).waitFor();
  const busqueda = Date.now() - t0;
  console.log(`DATO carga de la caja ${carga} ms, búsqueda ${busqueda} ms`);
  ok(carga < 5000 && busqueda < 1000, `abre en ${carga} ms y busca en ${busqueda} ms`);
  await buscador(c).fill("");
});

await caso("18b. Producto que no está creado: se vende como Varios", async () => {
  await abrirCaja(c);
  await agregar(c, "varios", /Varios/);
  await c.getByLabel("Precio de Varios").fill("8000");
  await c.getByRole("alert").filter({ hasText: "qué se vendió" }).waitFor();
  ok(await cobrarBtn(c).isDisabled(), "sin decir qué se vendió no deja cobrar");
  await c.getByLabel("Qué se vendió en Varios").fill("Pila AA");
  await esperarTotal(c, "8.000");
  const r = await cobrar(c);
  efectivo += 8000;
  ok(r.includes("Varios: Pila AA") && r.includes("8.000"), "el recibo dice qué se vendió y a qué precio");
});

await caso("18c. El dueño no está y el cliente devuelve lo de Varios", async () => {
  await abrirVenta(c, "$ 8.000");
  ok((await c.getByRole("region", { name: "Devolver productos" }).count()) === 0, "sin configurarlo, el cajero no ve cómo devolver");
  await d.goto(`${BASE}/configuracion/ventas`);
  await d.getByLabel("El cajero puede devolver productos").check();
  await d.getByRole("button", { name: "Guardar" }).click();
  await d.getByText("Configuración guardada.").waitFor();
  await abrirVenta(c, "$ 8.000");
  const region = c.getByRole("region", { name: "Devolver productos" });
  ok((await region.innerText()).includes("últimos 30 días"), "el cajero ve el plazo que tiene");
  await region.getByLabel(/Varios: Pila AA/).fill("1");
  await region.getByLabel("Motivo").fill("No era la pila");
  await c.getByRole("button", { name: "Registrar devolución" }).click();
  await c.getByRole("heading", { name: "Anulaciones y devoluciones" }).waitFor();
  efectivo -= 8000;
  await abrirVenta(d, "$ 8.000");
  const revision = await d.getByRole("region", { name: "Por revisar" }).innerText();
  ok(/hecha por .*No era la pila/.test(revision), "la devolución del cajero queda por revisar para el dueño");
});

// El caso 16 subió el cargador a 50.000.
await caso("18d. Cambio: devuelve los audífonos y se lleva un cargador", async () => {
  await abrirVenta(c, "$ 89.000");
  await c.getByRole("link", { name: "Cambiar productos" }).click();
  await c.getByRole("heading", { name: "Cambio de productos" }).waitFor();
  await c.getByLabel(/Devuelve Audífonos/).fill("1");
  await c.getByLabel("Motivo del cambio").fill("No le gustó el sonido");
  await agregar(c, "7709990000011");
  await esperarTotal(c, "50.000");
  ok((await c.getByLabel("Saldo a favor").innerText()).includes("89.000"), "el saldo a favor es lo que devuelve");
  const cobro = await c.getByRole("region", { name: "Cobro" }).innerText();
  ok(/Entregar al cliente en efectivo\s*\$ 39\.000/.test(cobro), "la caja calcula la diferencia que se le entrega");
  await c.getByRole("button", { name: "Registrar cambio" }).click();
  await c.getByRole("heading", { name: /Cambio registrado/ }).waitFor({ timeout: 15000 });
  const recibo = await c.getByLabel("Recibo").innerText();
  ok(recibo.includes("Cambio de") && recibo.includes("Saldo a favor de un cambio"), "el recibo dice de qué venta viene el cambio");
  await c.screenshot({ path: `${DIR}/cambio.png`, fullPage: true });
  efectivo -= 39000;
  await c.getByRole("button", { name: "Nueva venta" }).click();
  await c.getByRole("heading", { name: "Caja", exact: true }).waitFor();
  const stock = await existencias(c);
  ok(stock["AUD-N"] === 4 && stock["CAR-20"] === 6, "los audífonos vuelven y el cargador sale, en un solo paso");
});

await caso("19. La caja de otra pantalla quedó cerrada", async () => {
  await abrirCaja(d);
  await agregar(d, "vidrio", VID_S);
  await esperarTotal(d, "12.000");
  const pestaña = await ctxC.newPage();
  await pestaña.goto(`${BASE}/caja/turno`);
  await pestaña.getByLabel("Dinero contado en Caja 1").fill(String(efectivo - 2000));
  // Tarjeta: el forro del caso 5. Transferencia: 45.000 + 39.000, menos los 45.000 reembolsados en el caso 11.
  await pestaña.getByLabel("Total del datáfono en Caja 1").fill("22000");
  await pestaña.getByLabel("Total recibido por transferencia en Caja 1").fill("39000");
  await pestaña.getByLabel("Total recibido por otros medios en Caja 1").fill("0");
  await pestaña.getByRole("button", { name: "Cerrar Caja 1" }).click();
  const r = pestaña.getByRole("status", { name: "Resultado del cierre" });
  await r.waitFor();
  const texto = await r.innerText();
  const miles = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  ok(texto.includes(miles(efectivo)), `cierre: el esperado coincide con la cuenta manual, $ ${miles(efectivo)}`);
  ok(texto.includes("-2.000"), "un faltante de 2.000 se señala");
  ok((texto.match(/no cuadra/g) ?? []).length === 1, "el datáfono y Nequi cuadran: solo se señala el faltante de efectivo");
  await pestaña.screenshot({ path: `${DIR}/cierre.png` });
  await pestaña.close();
  await cobrarBtn(d).click();
  // Según cuándo se entera, la pantalla avisa al cobrar o muestra la caja cerrada. En ambos casos no vende.
  await d.getByRole("alert").filter({ hasText: "cerrada" }).or(d.getByText("Esta caja está cerrada")).first().waitFor();
  ok(true, "la otra pantalla no puede vender en una caja ya cerrada");
});

await caso("20. Al final del día todo cuadra", async () => {
  const stock = await existencias(c);
  const esperado = { "FOR-N": 8, "FOR-A": 4, "FOR-S": 4, "CAR-20": 6, "CAB-C": 10, "AUD-N": 4, "VID-I": 13, "VID-S": 10 };
  for (const [sku, n] of Object.entries(esperado)) ok(stock[sku] === n, `${sku}: esperado ${n}, sistema ${stock[sku]}`);
});

await caso("21. Turno siguiente: otro turno y reimprimir un recibo de ayer", async () => {
  await c.goto(`${BASE}/caja/turno`);
  await c.getByLabel("Dinero inicial en Caja 1").fill("150000");
  await c.getByRole("button", { name: "Abrir Caja 1" }).click();
  await c.getByLabel("Dinero contado en Caja 1").waitFor();
  await abrirVenta(c, "$ 89.000");
  ok((await c.getByLabel("Recibo").innerText()).includes("89.000"), "el recibo anterior se puede consultar e imprimir");
});

await b.close();
await detener().catch(() => undefined);
console.log(`\n${aciertos} OK, ${fallos} fallos`);
process.exit(fallos ? 1 : 0);
