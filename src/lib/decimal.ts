import { z } from "zod";

// El dinero y las cantidades viajan como texto y se calculan en PostgreSQL. Nunca se convierten a number.

const MAX_DIGITOS_ENTEROS = 11;

/** Devuelve el valor en formato canónico ("1500.50"), o null si no es válido o resulta ambiguo. */
export function normalizarDecimal(texto: string, decimales: number) {
  const limpio = texto.trim();
  const partes = /^(\d+)(?:[.,](\d+))?$/.exec(limpio);
  if (!partes) return null;
  const [, entero, fraccion = ""] = partes;
  // "1.500" puede ser mil quinientos o uno y medio. Se rechaza antes que adivinar.
  if (fraccion.length === 3 && entero !== "0") return null;
  if (fraccion.length > decimales) return null;
  const sinCeros = entero.replace(/^0+(?=\d)/, "");
  if (sinCeros.length > MAX_DIGITOS_ENTEROS) return null;
  return fraccion ? `${sinCeros}.${fraccion}` : sinCeros;
}

/** En una cantidad, "1,250" solo puede ser un peso: la coma es decimal. "1.250" sigue siendo ambiguo. */
export function normalizarCantidad(texto: string) {
  const peso = /^(\d{1,11}),(\d{3})$/.exec(texto.trim());
  if (peso) return `${peso[1].replace(/^0+(?=\d)/, "")}.${peso[2]}`;
  return normalizarDecimal(texto, 3);
}

export function esPositivo(valor: string) {
  return /[1-9]/.test(valor);
}

const AYUDA = "sin separador de miles, por ejemplo 1500 o 1500,50";

export function campoDecimal(decimales: number, nombre: string) {
  return z.string(`Escribe ${nombre}`).transform((texto, ctx) => {
    const valor = normalizarDecimal(texto, decimales);
    if (valor === null) {
      ctx.addIssue({ code: "custom", message: `Escribe ${nombre} ${AYUDA}` });
      return z.NEVER;
    }
    return valor;
  });
}

export function campoCantidad(nombre: string) {
  return z.string(`Escribe ${nombre}`).transform((texto, ctx) => {
    const valor = normalizarCantidad(texto);
    if (valor === null) {
      ctx.addIssue({ code: "custom", message: `Escribe ${nombre} ${AYUDA}` });
      return z.NEVER;
    }
    return valor;
  });
}

/**
 * Da formato a un campo de pesos mientras se escribe: "500000" se ve "500.000" y "1500,5" se ve "1.500,5".
 * Aquí el punto es de miles, salvo si se escribe o se pega como decimal, como "1500.50".
 * Una regla distinta a normalizarDecimal porque aquí no hay ambigüedad: la persona ve el resultado.
 */
export function formatearEntradaDinero(texto: string, previo = "") {
  let limpio = texto.replace(/[^\d.,]/g, "");
  const esBorrado = previo.startsWith(limpio) || limpio.length === previo.length - 1;
  if (!esBorrado && !limpio.includes(",")) limpio = limpio.replace(/\.(\d{0,2})$/, ",$1");
  const [entero, ...resto] = limpio.split(",");
  const digitos = entero.replace(/\D/g, "").replace(/^0+(?=\d)/, "");
  const grupos = digitos.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  if (!limpio.includes(",")) return grupos;
  return `${grupos || "0"},${resto.join("").replace(/\D/g, "").slice(0, 2)}`;
}

/** Convierte lo que se ve en el campo al valor exacto que viaja al servidor: "1.500,50" pasa a "1500.50". */
export function dineroDeTexto(texto: string) {
  return texto.replace(/\./g, "").replace(",", ".").replace(/\.$/, "");
}

export function textoDeDinero(valor: string) {
  return formatearEntradaDinero(valor.replace(".", ","));
}

function formatear(valor: string) {
  const negativo = valor.startsWith("-");
  const [entero, fraccion = ""] = valor.replace("-", "").split(".");
  const grupos = entero.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  const decimales = fraccion.replace(/0+$/, "");
  return `${negativo ? "-" : ""}${grupos}${decimales ? `,${decimales}` : ""}`;
}

/** Sin centavos, el valor va en pesos enteros ($ 1.500). Con centavos, siempre dos cifras ($ 1.500,50). */
export function formatearDinero(valor: string) {
  const texto = formatear(valor);
  return `$ ${/,\d$/.test(texto) ? `${texto}0` : texto}`;
}

export function formatearCantidad(valor: string) {
  return formatear(valor);
}

/** Valor para volver a mostrar en un campo editable, sin ceros sobrantes. */
export function valorEditable(valor: string | null) {
  if (valor === null) return "";
  return valor.includes(".") ? valor.replace(/\.?0+$/, "") : valor;
}
