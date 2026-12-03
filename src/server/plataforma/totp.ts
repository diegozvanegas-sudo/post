import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Códigos de un solo uso por tiempo (RFC 6238), compatibles con Google Authenticator, Microsoft Authenticator y similares.
// Solo usa node:crypto: no requiere dependencias.

const ALFABETO = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const PASO_SEGUNDOS = 30;
const DIGITOS = 6;

export function aBase32(datos: Buffer) {
  let bits = 0, valor = 0, salida = "";
  for (const byte of datos) {
    valor = (valor << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      salida += ALFABETO[(valor >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) salida += ALFABETO[(valor << (5 - bits)) & 31];
  return salida;
}

export function deBase32(texto: string) {
  const limpio = texto.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0, valor = 0;
  const bytes: number[] = [];
  for (const letra of limpio) {
    const indice = ALFABETO.indexOf(letra);
    if (indice < 0) throw new Error("Clave en base32 inválida");
    valor = (valor << 5) | indice;
    bits += 5;
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export const pasoActual = (ahoraMs = Date.now()) => Math.floor(ahoraMs / 1000 / PASO_SEGUNDOS);

/** El código de un paso de tiempo (HOTP, RFC 4226, con HMAC-SHA1). */
export function codigoTotp(secreto: Buffer, paso: number, digitos = DIGITOS) {
  const contador = Buffer.alloc(8);
  contador.writeBigUInt64BE(BigInt(paso));
  const hmac = createHmac("sha1", secreto).update(contador).digest();
  const desplazamiento = hmac[hmac.length - 1] & 15;
  const numero = hmac.readUInt32BE(desplazamiento) & 0x7fffffff;
  return String(numero % 10 ** digitos).padStart(digitos, "0");
}

/**
 * Devuelve el paso del código si es válido, con un paso de tolerancia por si el reloj del celular se adelanta o atrasa.
 * Rechaza los pasos iguales o anteriores a `ultimoPaso`, para que un código ya usado no sirva otra vez.
 */
export function verificarTotp(secreto: Buffer, codigo: string, ultimoPaso: number | null, ahoraMs = Date.now()) {
  const limpio = codigo.replace(/\s/g, "");
  if (!/^\d{6}$/.test(limpio)) return null;
  const actual = pasoActual(ahoraMs);
  for (const paso of [actual - 1, actual, actual + 1]) {
    if (ultimoPaso !== null && paso <= ultimoPaso) continue;
    if (timingSafeEqual(Buffer.from(codigoTotp(secreto, paso)), Buffer.from(limpio))) return paso;
  }
  return null;
}

export const generarSecreto = () => randomBytes(20);

export function uriOtpauth(email: string, secreto: Buffer) {
  const emisor = "POS plataforma";
  const etiqueta = encodeURIComponent(`${emisor}:${email}`);
  return `otpauth://totp/${etiqueta}?secret=${aBase32(secreto)}&issuer=${encodeURIComponent(emisor)}&algorithm=SHA1&digits=${DIGITOS}&period=${PASO_SEGUNDOS}`;
}

/** Diez códigos de respaldo de un solo uso, como `K7QM2-XH4PA`. Se muestran una vez y se guarda solo su hash. */
export function generarCodigosRespaldo(cantidad = 10) {
  return Array.from({ length: cantidad }, () => {
    const texto = aBase32(randomBytes(7)).slice(0, 10);
    return `${texto.slice(0, 5)}-${texto.slice(5)}`;
  });
}

export const normalizarCodigoRespaldo = (codigo: string) => codigo.toUpperCase().replace(/[\s-]/g, "");
export const hashCodigoRespaldo = (codigo: string) => createHash("sha256").update(`pos-respaldo:${normalizarCodigoRespaldo(codigo)}`).digest("hex");

let avisoClave = false;
function clave() {
  const valor = process.env.POS_CLAVE_DOBLE_FACTOR;
  if (!valor) {
    if (process.env.NODE_ENV === "production") throw new Error("Falta POS_CLAVE_DOBLE_FACTOR en el entorno: la plataforma no puede verificar el doble factor.");
    if (!avisoClave) console.warn("POS_CLAVE_DOBLE_FACTOR no está definida: se usa una clave de desarrollo. No la uses en producción.");
    avisoClave = true;
  }
  return createHash("sha256").update(valor || "pos-desarrollo-doble-factor").digest();
}

/** El secreto se guarda cifrado con AES-256-GCM, para que una copia de la base no baste para generar códigos. */
export function cifrarSecreto(secreto: Buffer) {
  const iv = randomBytes(12);
  const cifrador = createCipheriv("aes-256-gcm", clave(), iv);
  const cifrado = Buffer.concat([cifrador.update(secreto), cifrador.final()]);
  return `v1.${iv.toString("base64url")}.${cifrador.getAuthTag().toString("base64url")}.${cifrado.toString("base64url")}`;
}

export function descifrarSecreto(texto: string) {
  const [version, iv, etiqueta, cifrado] = texto.split(".");
  if (version !== "v1" || !iv || !etiqueta || !cifrado) throw new Error("Secreto de doble factor con formato desconocido");
  const descifrador = createDecipheriv("aes-256-gcm", clave(), Buffer.from(iv, "base64url"));
  descifrador.setAuthTag(Buffer.from(etiqueta, "base64url"));
  return Buffer.concat([descifrador.update(Buffer.from(cifrado, "base64url")), descifrador.final()]);
}
