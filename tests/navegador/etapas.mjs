// Recorrido de las etapas 1 y 2 y de la administración de plataforma, en Chrome real y sin ventana.
// Se ejecuta con `npm run test:etapas`. Un caso que falla no detiene los siguientes.
import { chromium } from "playwright-core";
import { execSync, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { codigoTotp } from "./plataforma.mjs";

const BASE = "http://localhost:3100", DIR = process.argv[2], RAIZ = process.env.RAIZ;
const { clave, productoTienda } = JSON.parse(readFileSync(`${DIR}/caja.json`));
let fallos = 0, aciertos = 0, srv;
const ok = (c, m) => {
  console.log(`${c ? "OK  " : "FALLA"} ${m}`);
  if (c) aciertos++;
  else fallos++;
};
// Ojo: getByRole compara el nombre como texto contenido. "Activar X" está dentro de "Desactivar X",
// así que esos botones se buscan con exact.
const caso = async (nombre, fn) => {
  console.log(`\n# ${nombre}`);
  try {
    await fn();
  } catch (e) {
    ok(false, `interrumpido: ${e.message.split("\n").slice(0, 3).join(" | ")}`);
    const numero = nombre.split(".")[0];
    for (const [quien, p] of Object.entries(paginas)) await p.screenshot({ path: `${DIR}/fallo-${numero}-${quien}.png`, fullPage: true }).catch(() => undefined);
  }
};
const paginas = {};
const ruta = (p) => new URL(p.url()).pathname;
const arrancar = async () => {
  srv = spawn("npx", ["next", "start", "-p", "3100"], { cwd: RAIZ, shell: true, env: process.env, stdio: "ignore" });
  for (let i = 0; i < 60; i++) { try { await fetch(`${BASE}/ingresar`); return; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  throw new Error("servidor no arrancó");
};
const detener = () => execSync(`taskkill /pid ${srv.pid} /T /F`, { stdio: "ignore" });

await arrancar();
const b = await chromium.launch({ channel: "chrome", headless: true });
const consola = [];
const contexto = (ancho = 1100) => b.newContext({ viewport: { width: ancho, height: 900 } });
const pagina = async (ctx) => {
  const p = await ctx.newPage();
  p.on("pageerror", (e) => consola.push(e.message));
  p.on("console", (m) => { if (m.type() === "error" && !/404|401|Failed to load/.test(m.text())) consola.push(m.text()); });
  return p;
};
const ingresar = async (p, slug, email, contrasena = clave) => {
  await p.goto(`${BASE}/ingresar/${slug}`);
  await p.getByLabel("Correo").fill(email);
  await p.getByLabel("Contraseña").fill(contrasena);
  await p.getByRole("button", { name: "Ingresar" }).click();
  await p.waitForURL((u) => !u.pathname.startsWith("/ingresar"));
};
const cambiarContrasena = async (p, actual, nueva) => {
  await p.getByLabel("Contraseña actual").fill(actual);
  await p.getByLabel(/Contraseña nueva/).fill(nueva);
  await p.getByLabel("Repite la contraseña nueva").fill(nueva);
  await p.getByRole("button", { name: "Cambiar contraseña" }).click();
  await p.waitForURL("**/panel");
};
// Si la redirección ocurre dentro del diseño de la página, Next.js la hace en el navegador tras cargar.
const llegaA = async (p, prefijo) => {
  await p.waitForURL((u) => u.pathname.startsWith(prefijo), { timeout: 10000 }).catch(() => undefined);
  return ruta(p).startsWith(prefijo);
};
const sinDesborde = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth <= 0);
const texto = (p) => p.locator("main").innerText();
// Next.js agrega un anunciador de rutas vacío con rol "alert": los avisos se buscan dentro de la página.
const aviso = (p, contiene) => p.locator("main").getByRole("alert").filter({ hasText: contiene });
const subir = async (p, contenido) => {
  await p.locator('input[type="file"]').setInputFiles({ name: "productos.csv", mimeType: "text/csv", buffer: Buffer.from(contenido) });
};
const ENCABEZADO = "producto;categoria;impuesto;unidad;variante;sku;codigo_barras;precio;costo;stock_minimo;existencia_inicial";

const ctxT = await contexto(), ctxD = await contexto(), ctxC = await contexto(), ctxA = await contexto(), ctxN = await contexto();
const t = await pagina(ctxT), d = await pagina(ctxD), c = await pagina(ctxC), a = await pagina(ctxA), n = await pagina(ctxN);
Object.assign(paginas, { tienda: t, distri: d, cajera: c, admin: a, nuevo: n });
const nuevaClaveCajera = `${clave}-nueva`;

// ---------- Etapa 1 ----------

await caso("1. Sin sesión no se entra, y un negocio inexistente da 404", async () => {
  const anon = await pagina(await contexto());
  await anon.goto(`${BASE}/panel`);
  ok(await llegaA(anon, "/ingresar"), "sin sesión, el panel lleva a ingresar");
  await anon.goto(`${BASE}/ingresar/no-existe-e2e`);
  ok((await anon.locator("main").innerText()).includes("No encontramos ese negocio"), "un negocio que no existe muestra un aviso");
  ok((await anon.getByLabel("Contraseña").count()) === 0, "y no ofrece entrar");
});

await caso("2. Cada negocio entra con su marca y su cookie es segura", async () => {
  await ingresar(t, "tienda-e2e", "dueno@tienda-e2e.prueba");
  await ingresar(d, "distri-e2e", "dueno@distri-e2e.prueba");
  const marca = (p) => p.locator("[data-tema]").first().evaluate((el) => ({ tema: el.dataset.tema, fuente: getComputedStyle(el).fontFamily }));
  const [mt, md] = [await marca(t), await marca(d)];
  ok(mt.tema === "claro" && md.tema === "oscuro", `tema por negocio: ${mt.tema} y ${md.tema}`);
  ok(mt.fuente !== md.fuente, "tipografía distinta por negocio");
  const cookie = (await ctxT.cookies()).find((x) => x.name === "pos_sesion");
  ok(cookie?.httpOnly && cookie.sameSite === "Lax", "la cookie de sesión es httpOnly y SameSite=Lax");
});

await caso("3. Un negocio no ve los datos del otro", async () => {
  await t.goto(`${BASE}/productos`);
  await d.goto(`${BASE}/productos`);
  const [pt, pd] = [await texto(t), await texto(d)];
  ok(pt.includes("Arroz") && !pt.includes("Aceite"), "la tienda solo ve sus productos");
  ok(pd.includes("Aceite") && !pd.includes("Arroz"), "la distribuidora solo ve los suyos");
  const r = await d.goto(`${BASE}/productos/${productoTienda}`);
  ok(r.status() === 404, "la distribuidora no abre un producto de la tienda ni con el enlace");
});

await caso("4. La marca rechaza colores ilegibles sin perder lo escrito", async () => {
  await t.goto(`${BASE}/configuracion/marca`);
  await t.getByLabel("Encabezado del recibo").fill("NIT 123");
  await t.getByLabel("Color principal").fill("#f5f5f5");
  await t.getByRole("button", { name: "Guardar marca" }).click();
  await aviso(t, "casi no se distingue").waitFor();
  ok(true, "avisa que el color no se distingue");
  ok((await t.getByLabel("Encabezado del recibo").inputValue()) === "NIT 123", "conserva lo escrito tras el error");
});

await caso("5. El dueño crea una cajera, y un error conserva lo escrito salvo la contraseña", async () => {
  await t.goto(`${BASE}/configuracion/usuarios`);
  const llenar = async () => {
    await t.getByLabel("Nombre", { exact: true }).fill("Cajera");
    await t.getByLabel("Correo").fill("cajera@tienda-e2e.prueba");
    await t.getByLabel(/Contraseña inicial/).fill(clave);
    await t.getByLabel("Rol").selectOption("cajero");
    await t.getByRole("button", { name: "Agregar usuario" }).click();
  };
  await llenar();
  await t.getByText("Usuario creado.").waitFor();
  ok((await texto(t)).includes("cajera@tienda-e2e.prueba"), "la cajera aparece en la lista");
  await llenar();
  await aviso(t, "Ya existe").waitFor();
  ok((await t.getByLabel("Nombre", { exact: true }).inputValue()) === "Cajera", "conserva el nombre tras el error");
  ok((await t.getByLabel(/Contraseña inicial/).inputValue()) === "", "no conserva la contraseña");
});

await caso("6. La cajera cambia la contraseña inicial y solo entra a lo suyo", async () => {
  await ingresar(c, "tienda-e2e", "cajera@tienda-e2e.prueba");
  await c.waitForURL("**/cambiar-contrasena");
  ok(true, "en el primer ingreso debe cambiar la contraseña");
  await c.goto(`${BASE}/productos`);
  ok(await llegaA(c, "/cambiar-contrasena"), "no abre otra pantalla antes de cambiarla");
  await cambiarContrasena(c, clave, nuevaClaveCajera);
  ok(true, "cambia la contraseña y llega a su panel");
  for (const destino of ["/configuracion/marca", "/configuracion/usuarios", "/inventario", "/productos/nuevo"]) {
    await c.goto(`${BASE}${destino}`);
    await c.waitForURL((u) => u.pathname !== destino, { timeout: 10000 }).catch(() => undefined);
    ok(ruta(c) !== destino, `no entra a ${destino} ni con el enlace directo`);
  }
  await c.goto(`${BASE}/productos`);
  const pc = await c.content();
  ok(pc.includes("Arroz") && pc.includes("4.500"), "ve productos y precios");
  ok(!pc.includes("2777") && !pc.includes("2.777"), "el costo no llega a su navegador");
});

await caso("7. Desactivar a la cajera la saca de inmediato, y Salir cierra la sesión", async () => {
  await t.goto(`${BASE}/configuracion/usuarios`);
  await t.getByRole("button", { name: "Desactivar a Cajera", exact: true }).click();
  await t.getByRole("button", { name: "Activar a Cajera", exact: true }).waitFor();
  await c.goto(`${BASE}/panel`);
  ok(await llegaA(c, "/ingresar"), "la cajera desactivada queda fuera en su siguiente clic");
  await d.getByRole("button", { name: "Salir" }).click();
  await d.waitForURL((u) => u.pathname.startsWith("/ingresar"));
  await d.goto(`${BASE}/panel`);
  ok(await llegaA(d, "/ingresar"), "después de Salir, la sesión ya no sirve");
});

await caso("8. Sin desbordes a 375 px", async () => {
  const movil = await pagina(await contexto(375));
  await ingresar(movil, "tienda-e2e", "dueno@tienda-e2e.prueba");
  for (const destino of ["/panel", "/configuracion/usuarios", "/configuracion/marca", "/productos", "/inventario", "/productos/importar"]) {
    await movil.goto(`${BASE}${destino}`);
    ok(await sinDesborde(movil), `${destino} cabe en 375 px`);
  }
});

// ---------- Etapa 2 ----------

await caso("9. Importación: plantilla, errores por línea, revisión e importación real", async () => {
  const plantilla = await (await fetch(`${BASE}/plantilla-productos.csv`)).text();
  ok(plantilla.startsWith("producto;"), "la plantilla se descarga con sus columnas");
  await t.goto(`${BASE}/productos/importar`);
  await subir(t, [ENCABEZADO, "Malo;;IVA 99%;unidad;;;;1000;;;", "Otro malo;;IVA 19%;saco;;;;1000;;;"].join("\n"));
  await t.getByRole("button", { name: "Revisar archivo" }).click();
  await t.getByText("Línea 3").waitFor();
  ok((await texto(t)).includes("Línea 2"), "reporta cada línea con error");
  const valido = [ENCABEZADO, "Panela;Dulces;IVA 19%;unidad;;PAN;;2500;1800;2;10"].join("\n");
  await subir(t, valido);
  await t.getByRole("button", { name: "Revisar archivo" }).click();
  await t.getByText(/aún no se ha guardado/).waitFor();
  await t.goto(`${BASE}/productos?q=Panela`);
  ok(!(await texto(t)).includes("PAN"), "revisar no guarda nada");
  await t.goto(`${BASE}/productos/importar`);
  await subir(t, valido);
  await t.getByRole("button", { name: "Importar", exact: true }).click();
  await t.getByText(/Importación completa/).waitFor();
  await t.goto(`${BASE}/productos?q=Panela`);
  ok((await texto(t)).includes("Panela"), "importar crea el producto");
});

await caso("10. Crear y editar un producto, y agregarle una variante", async () => {
  await t.goto(`${BASE}/productos/nuevo`);
  await t.getByLabel("Nombre del producto").fill("Sal");
  await t.getByLabel("Precio con impuesto").fill("1200");
  await t.getByRole("button", { name: "Crear producto" }).click();
  await t.waitForURL(/productos\/[0-9a-f-]{36}/);
  ok(true, "crea el producto desde la pantalla");
  const variante = t.locator("article").first();
  await variante.getByLabel("Precio con impuesto").fill("1300");
  await variante.getByRole("button", { name: "Guardar variante" }).click();
  await variante.getByText("$ 1.300").first().waitFor();
  ok(true, "cambia el precio");
  const nueva = t.locator("form").last();
  await nueva.getByLabel(/Variante/).fill("Marina");
  await nueva.getByLabel("Precio con impuesto").fill("2000");
  await nueva.getByRole("button", { name: "Agregar variante" }).click();
  await t.getByRole("heading", { name: "Marina" }).waitFor();
  ok(true, "agrega una variante");
});

await caso("11. Búsqueda por código de barras y direcciones inválidas", async () => {
  await t.goto(`${BASE}/productos?q=7700000000017`);
  const r = await texto(t);
  ok(r.includes("Arroz") && !r.includes("Panela"), "encuentra por código de barras");
  const malo = await t.goto(`${BASE}/productos/no-es-un-id`);
  ok(malo.status() === 404, "un producto inválido responde 404");
});

await caso("12. Inventario: existencias bajas, salida sin existencias, entrada e historial", async () => {
  await t.goto(`${BASE}/inventario?bajos=1`);
  ok((await texto(t)).includes("Arroz"), "Arroz, con 3 y mínimo 5, aparece en existencias bajas");
  ok(!(await texto(t)).includes("Panela"), "Panela, con 10 y mínimo 2, no aparece");
  await t.getByRole("link", { name: "Ajustar Arroz" }).click();
  await t.getByLabel("Tipo").selectOption("salida");
  await t.getByLabel("Cantidad").fill("100");
  await t.getByLabel("Motivo").fill("Prueba de salida");
  await t.getByRole("button", { name: "Registrar movimiento" }).click();
  await aviso(t, "No hay existencias suficientes").waitFor();
  ok(true, "rechaza sacar más de lo que hay");
  await t.getByLabel("Tipo").selectOption("entrada");
  await t.getByLabel("Cantidad").fill("4");
  await t.getByLabel("Motivo").fill("Compra de prueba");
  await t.getByRole("button", { name: "Registrar movimiento" }).click();
  await t.getByText("Movimiento registrado.").waitFor();
  ok(!(await t.locator("main table").allInnerTexts()).join(" ").includes("Arroz"), "con el filtro activo, Arroz sale de la lista y el formulario sigue con su mensaje");
  await t.goto(`${BASE}/inventario?bajos=1`);
  ok(!(await texto(t)).includes("Arroz"), "con 7 ya no está entre las bajas");
  await t.goto(`${BASE}/inventario/movimientos`);
  ok((await texto(t)).includes("Compra de prueba"), "el historial muestra el movimiento con su motivo");
});

// ---------- Plataforma ----------

let temporal = "";
await caso("13. Plataforma: sesiones separadas y cookie propia", async () => {
  await t.goto(`${BASE}/plataforma`);
  ok(await llegaA(t, "/plataforma/ingresar"), "un dueño con sesión no entra a la plataforma");
  await a.goto(`${BASE}/plataforma/ingresar`);
  await a.getByLabel("Correo").fill("admin@e2e.prueba");
  await a.getByLabel("Contraseña").fill(clave);
  await a.getByRole("button", { name: "Ingresar" }).click();
  await a.waitForURL("**/plataforma/verificar");
  await a.goto(`${BASE}/plataforma`);
  await a.waitForURL((u) => u.pathname === "/plataforma/ingresar" || u.pathname === "/plataforma/verificar");
  ok(ruta(a) !== "/plataforma", "con la contraseña sola no se abre el panel");
  await a.goto(`${BASE}/plataforma/ingresar`);
  await a.waitForURL("**/plataforma/verificar");
  const claveApp = await a.getByLabel("Clave para la app").innerText();
  await a.setViewportSize({ width: 375, height: 800 });
  ok(await sinDesborde(a), "la activación del doble factor cabe en un celular de 375 px");
  await a.screenshot({ path: `${DIR}/plataforma-doble-factor-celular.png`, fullPage: true });
  await a.setViewportSize({ width: 1100, height: 900 });
  await a.getByLabel("Código de 6 dígitos").fill(codigoTotp(claveApp, -3));
  await a.getByRole("button", { name: "Activar y entrar" }).click();
  await a.locator("main").getByText("El código no es correcto").waitFor();
  ok(true, "un código viejo no activa el doble factor");
  await a.getByLabel("Código de 6 dígitos").fill(codigoTotp(claveApp));
  await a.getByRole("button", { name: "Activar y entrar" }).click();
  const lista = a.getByRole("list", { name: "Códigos de respaldo" }).getByRole("listitem");
  await lista.first().waitFor();
  const respaldo = await lista.allInnerTexts();
  ok(respaldo.length === 10 && respaldo.every((c) => /^[A-Z2-7]{5}-[A-Z2-7]{5}$/.test(c.trim())), "al activarlo muestra 10 códigos de respaldo");
  await a.screenshot({ path: `${DIR}/plataforma-doble-factor.png`, fullPage: true });
  await a.getByRole("link", { name: "Ya los guardé, continuar" }).click();
  await a.waitForURL((u) => u.pathname === "/plataforma");
  const cookie = (await ctxA.cookies()).find((x) => x.name === "pos_plataforma_sesion");
  const horas = (cookie.expires * 1000 - Date.now()) / 3600000;
  ok(cookie.httpOnly && cookie.sameSite === "Strict" && cookie.path === "/plataforma", "cookie httpOnly, Strict y limitada a /plataforma");
  ok(horas > 7.9 && horas <= 8.01, `dura 8 horas (${horas.toFixed(2)})`);
  await a.goto(`${BASE}/panel`);
  ok(await llegaA(a, "/ingresar"), "la sesión de plataforma no abre un negocio");
  await a.goto(`${BASE}/plataforma`);
});

await caso("14. Crear un negocio con contraseña temporal que no reaparece", async () => {
  const crear = async (codigo) => {
    await a.getByLabel("Nombre del negocio").fill("[PRUEBA] Nueva");
    await a.getByLabel(/Código de entrada/).fill(codigo);
    await a.getByLabel("Perfil").selectOption("tienda");
    await a.getByLabel("Nombre del dueño").fill("Nuevo dueño");
    await a.getByLabel("Correo del dueño").fill("dueno@nueva-e2e.prueba");
    await a.getByRole("button", { name: "Crear negocio" }).click();
  };
  await crear("tienda-e2e");
  await aviso(a, "Ya existe un negocio con el código tienda-e2e").waitFor();
  ok(true, "rechaza un código repetido");
  await crear("nueva-e2e");
  const creado = a.getByRole("status").filter({ hasText: "quedó creado" });
  await creado.waitFor();
  temporal = (await creado.locator("dd.font-mono").innerText()).trim();
  ok(temporal.length >= 10, "muestra la contraseña temporal una vez");
  await a.reload();
  ok(!(await a.content()).includes(temporal), "al recargar ya no aparece");
});

await caso("15. El dueño nuevo cambia la contraseña antes de usar su panel", async () => {
  await ingresar(n, "nueva-e2e", "dueno@nueva-e2e.prueba", temporal);
  await n.waitForURL("**/cambiar-contrasena");
  ok(true, "debe cambiar la contraseña temporal");
  await n.goto(`${BASE}/productos`);
  ok(await llegaA(n, "/cambiar-contrasena"), "no abre otra pantalla antes");
  await cambiarContrasena(n, temporal, `${clave}-dueno`);
  await n.goto(`${BASE}/productos`);
  ok((await texto(n)).includes("Varios"), "luego usa su panel, con el producto Varios ya creado");
});

await caso("16. Desactivar y reactivar un negocio con efecto inmediato", async () => {
  await a.getByRole("button", { name: "Desactivar [PRUEBA] Nueva", exact: true }).click();
  await a.getByRole("button", { name: "Activar [PRUEBA] Nueva", exact: true }).waitFor();
  await n.goto(`${BASE}/panel`);
  ok(await llegaA(n, "/ingresar"), "el negocio desactivado queda fuera de inmediato");
  await a.getByRole("button", { name: "Activar [PRUEBA] Nueva", exact: true }).click();
  await a.getByRole("button", { name: "Desactivar [PRUEBA] Nueva", exact: true }).waitFor();
  await ingresar(n, "nueva-e2e", "dueno@nueva-e2e.prueba", `${clave}-dueno`);
  ok(ruta(n) === "/panel", "al reactivarlo, el dueño vuelve a entrar");
});

await caso("17. Límite de intentos por dirección IP", async () => {
  // Sin proxy delante, la cabecera la pone el navegador: así se simulan dos direcciones distintas.
  const conIp = (ip) => b.newContext({ viewport: { width: 1100, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": ip } });
  const atacante = await pagina(await conIp("198.51.100.17"));
  const fallido = async (p, email, contrasena) => {
    await p.goto(`${BASE}/ingresar/nueva-e2e`);
    await p.getByLabel("Correo").fill(email);
    await p.getByLabel("Contraseña").fill(contrasena);
    await p.getByRole("button", { name: "Ingresar" }).click();
    await p.locator("main").getByText("No pudimos iniciar sesión").waitFor();
  };
  for (let i = 0; i < 20; i++) await fallido(atacante, `nadie${i}@x.prueba`, "incorrecta-123");
  await fallido(atacante, "dueno@nueva-e2e.prueba", `${clave}-dueno`);
  ok(ruta(atacante) === "/ingresar/nueva-e2e", "tras 20 fallos desde una IP, ni la contraseña correcta entra desde ella");
  const otra = await pagina(await conIp("203.0.113.40"));
  await ingresar(otra, "nueva-e2e", "dueno@nueva-e2e.prueba", `${clave}-dueno`);
  ok(ruta(otra) === "/panel", "desde otra IP el dueño entra con normalidad");
});

ok(consola.length === 0, `sin errores en la consola${consola.length ? ": " + consola.join(" | ") : ""}`);
console.log(`\n${aciertos} OK, ${fallos} fallos`);
await b.close();
detener();
process.exit(fallos ? 1 : 0);
