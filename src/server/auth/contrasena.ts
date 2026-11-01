import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const scrypt = promisify<string, Buffer, number, { N: number; r: number; p: number; maxmem: number }, Buffer>(scryptCb);

const N = 2 ** 15;
const R = 8;
const P = 1;
const LARGO = 32;
const MAXMEM = 128 * N * R * 2;

export const LARGO_MINIMO_CONTRASENA = 10;

export async function hashContrasena(contrasena: string) {
  const sal = randomBytes(16);
  const hash = await scrypt(contrasena, sal, LARGO, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${N}$${R}$${P}$${sal.toString("base64url")}$${hash.toString("base64url")}`;
}

export async function verificarContrasena(contrasena: string, guardado: string) {
  const [, n, r, p, sal, hash] = guardado.split("$");
  const esperado = Buffer.from(hash, "base64url");
  const calculado = await scrypt(contrasena, Buffer.from(sal, "base64url"), esperado.length, {
    N: Number(n),
    r: Number(r),
    p: Number(p),
    maxmem: MAXMEM,
  });
  return timingSafeEqual(calculado, esperado);
}

export function generarContrasena() {
  return randomBytes(12).toString("base64url");
}
