// Única regla de redondeo e impuestos. La usan el navegador, para el recibo sin conexión, y el servidor.
// Trabaja con enteros exactos: centavos, milésimas de cantidad y centésimas de tasa.

const CERO = BigInt(0);

function aEntero(valor: string, decimales: number) {
  const [entero, fraccion = ""] = valor.split(".");
  if (/[1-9]/.test(fraccion.slice(decimales))) throw new RangeError(`Valor con demasiados decimales: ${valor}`);
  return BigInt(`${entero}${fraccion.slice(0, decimales).padEnd(decimales, "0")}`);
}

function deEntero(valor: bigint, decimales: number) {
  const signo = valor < CERO ? "-" : "";
  const texto = (valor < CERO ? -valor : valor).toString().padStart(decimales + 1, "0");
  return `${signo}${texto.slice(0, -decimales)}.${texto.slice(-decimales)}`;
}

/** Redondea la mitad hacia arriba. */
function dividir(a: bigint, b: bigint) {
  return (a * BigInt(2) + b) / (BigInt(2) * b);
}

const dinero = (valor: string) => aEntero(valor, 2);
const texto = (valor: bigint) => deEntero(valor, 2);

export const MEDIOS_PAGO = ["efectivo", "tarjeta", "transferencia", "otro"] as const;
export type MedioPago = (typeof MEDIOS_PAGO)[number];

/** "cambio" no se elige al cobrar: es el saldo a favor de un cambio de producto, que entra y sale en la misma operación. */
export type MedioRegistrado = MedioPago | "cambio";

export const NOMBRE_MEDIO: Record<MedioRegistrado, string> = {
  efectivo: "Efectivo",
  tarjeta: "Tarjeta",
  transferencia: "Transferencia",
  otro: "Otro",
  cambio: "Saldo a favor de un cambio",
};

export function mismoDinero(a: string, b: string) {
  return dinero(a) === dinero(b);
}

export function sumarDinero(valores: string[]) {
  return texto(valores.reduce((suma, v) => suma + dinero(v), CERO));
}

/** Si `parte` es más del `porcentaje` de `total`, comparado en enteros exactos. */
export function superaPorcentaje(parte: string, total: string, porcentaje: string) {
  return dinero(parte) * BigInt(10000) > dinero(total) * aEntero(porcentaje, 2);
}

/** "10.00" se lee "10" y "12.50", "12,5". */
export function textoPorcentaje(porcentaje: string) {
  return porcentaje.replace(/\.?0+$/, "").replace(".", ",");
}

export function restarDinero(a: string, b: string) {
  return texto(dinero(a) - dinero(b));
}

export function sumarCantidades(valores: string[]) {
  return deEntero(valores.reduce((suma, v) => suma + aEntero(v, 3), CERO), 3);
}

export function restarCantidades(a: string, b: string) {
  return deEntero(aEntero(a, 3) - aEntero(b, 3), 3);
}

export function cantidadMayor(a: string, b: string) {
  return aEntero(a, 3) > aEntero(b, 3);
}

export type EntradaLinea = { cantidad: string; precio: string; descuento: string; tasa: string };

/** El precio incluye impuesto. El impuesto se separa por línea, y lo que queda es la base. */
export function calcularLinea(linea: EntradaLinea) {
  const bruto = dividir(aEntero(linea.cantidad, 3) * dinero(linea.precio), BigInt(1000));
  const descuento = dinero(linea.descuento);
  if (descuento > bruto) throw new RangeError("El descuento no puede ser mayor que el valor de la línea.");
  const total = bruto - descuento;
  const base = dividir(total * BigInt(10000), BigInt(10000) + aEntero(linea.tasa, 2));
  return { bruto: texto(bruto), descuento: texto(descuento), base: texto(base), impuesto: texto(total - base), total: texto(total) };
}

export type EntradaPago = { medio: MedioRegistrado; valor: string };

/** `mediosConCambio`: de qué medios puede salir el cambio. En un cambio de producto, también del saldo a favor. */
export function calcularVenta(lineas: EntradaLinea[], pagos: EntradaPago[], mediosConCambio: MedioRegistrado[] = ["efectivo"]) {
  const calculadas = lineas.map(calcularLinea);
  const total = dinero(sumarDinero(calculadas.map((l) => l.total)));
  const pagado = pagos.reduce((suma, p) => suma + dinero(p.valor), CERO);
  const efectivo = pagos.filter((p) => mediosConCambio.includes(p.medio)).reduce((suma, p) => suma + dinero(p.valor), CERO);
  const cambio = pagado > total ? pagado - total : CERO;
  return {
    lineas: calculadas,
    base: sumarDinero(calculadas.map((l) => l.base)),
    impuesto: sumarDinero(calculadas.map((l) => l.impuesto)),
    descuento: sumarDinero(calculadas.map((l) => l.descuento)),
    total: texto(total),
    pagado: texto(pagado),
    faltante: texto(pagado < total ? total - pagado : CERO),
    cambio: texto(cambio),
    // Solo el efectivo se devuelve en billetes: una tarjeta no puede dar cambio.
    cambioValido: cambio <= efectivo,
  };
}

/**
 * Parte devuelta de una línea. Se calcula lo acumulado y se le resta lo ya devuelto:
 * así nunca sale negativo y, al devolver lo último, suma exactamente lo vendido.
 */
export function calcularDevolucionLinea(
  linea: { cantidad: string; total: string; impuesto: string },
  yaDevuelto: { cantidad: string; total: string; impuesto: string },
  cantidad: string,
) {
  const vendida = aEntero(linea.cantidad, 3);
  const acumulada = aEntero(yaDevuelto.cantidad, 3) + aEntero(cantidad, 3);
  const total = dividir(dinero(linea.total) * acumulada, vendida) - dinero(yaDevuelto.total);
  const impuesto = dividir(dinero(linea.impuesto) * acumulada, vendida) - dinero(yaDevuelto.impuesto);
  return { total: texto(total), impuesto: texto(impuesto), base: texto(total - impuesto) };
}
