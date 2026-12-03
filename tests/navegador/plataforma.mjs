// Ingreso a la plataforma con doble factor para los recorridos de Chrome.
// Calcula el código TOTP con una implementación propia, independiente de la del servidor, para comprobarla.
import { createHmac } from "node:crypto";

const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const deBase32 = (texto) => {
  let bits = 0, valor = 0;
  const bytes = [];
  for (const letra of texto.replace(/\s/g, "").toUpperCase()) {
    valor = ((valor << 5) | ALFABETO.indexOf(letra)) & 0xffff;
    bits += 5;
    if (bits >= 8) { bytes.push((valor >> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(bytes);
};
export const codigoTotp = (clave, desfase = 0) => {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + desfase));
  const h = createHmac("sha1", deBase32(clave)).update(contador).digest();
  return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1e6).padStart(6, "0");
};

const claves = new Map();
let ultimoDesfase = -2;

/**
 * Entra con contraseña y código. La primera vez activa el doble factor y devuelve los códigos de respaldo.
 * Como cada código sirve una vez, las entradas siguientes usan el código del paso siguiente.
 */
export async function entrarPlataforma(p, base, email, contrasena) {
  await p.goto(`${base}/plataforma/ingresar`);
  await p.getByLabel("Correo").fill(email);
  await p.getByLabel("Contraseña").fill(contrasena);
  await p.getByRole("button", { name: "Ingresar" }).click();
  await p.waitForURL("**/plataforma/verificar");
  const claveVisible = p.getByLabel("Clave para la app");
  if (await claveVisible.count()) {
    claves.set(email, await claveVisible.innerText());
    await p.getByLabel("Código de 6 dígitos").fill(codigoTotp(claves.get(email)));
    await p.getByRole("button", { name: "Activar y entrar" }).click();
    const lista = p.getByRole("list", { name: "Códigos de respaldo" }).getByRole("listitem");
    await lista.first().waitFor();
    const respaldo = (await lista.allInnerTexts()).map((c) => c.trim());
    await p.getByRole("link", { name: "Ya los guardé, continuar" }).click();
    await p.waitForURL((u) => u.pathname === "/plataforma");
    ultimoDesfase = 0;
    return { activado: true, respaldo };
  }
  ultimoDesfase = Math.min(ultimoDesfase + 1, 1);
  await p.getByLabel("Código").fill(codigoTotp(claves.get(email), ultimoDesfase));
  await p.getByRole("button", { name: "Verificar" }).click();
  await p.waitForURL((u) => u.pathname === "/plataforma");
  return { activado: false };
}
