import { calcularDevolucionLinea, cantidadMayor, restarCantidades, sumarDinero } from "@/lib/calculo-venta";
import { esPositivo, formatearCantidad, normalizarCantidad } from "@/lib/decimal";

export type LineaCambio = {
  id: string;
  descripcion: string;
  cantidad: string;
  precio: string;
  total: string;
  impuesto: string;
  devuelta: string;
  devuelto_total: string;
  devuelto_impuesto: string;
};

export type DatosCambio = {
  ventaId: string;
  serie: string;
  numero: string;
  /** El múltiplo con que se redondeó la venta original: se devuelve con la misma cuenta. */
  redondeo: number;
  lineas: LineaCambio[];
  devuelveDinero: boolean;
  limites: { plazo: string; tope: string | null } | null;
};

/** El saldo a favor con la misma cuenta que hace el servidor al devolver. */
export function calcularSaldo(lineas: LineaCambio[], escritas: Record<string, string>, redondeo = 0) {
  const devolver: { lineaId: string; cantidad: string }[] = [];
  const totales: string[] = [];
  for (const l of lineas) {
    const texto = escritas[l.id]?.trim();
    if (!texto) continue;
    const cantidad = normalizarCantidad(texto);
    if (cantidad === null) return { problema: `Revisa cuánto devuelve de ${l.descripcion}.` };
    if (!esPositivo(cantidad)) continue;
    const pendiente = restarCantidades(l.cantidad, l.devuelta);
    if (cantidadMayor(cantidad, pendiente)) return { problema: `De ${l.descripcion} solo quedan ${formatearCantidad(pendiente)} por devolver.` };
    devolver.push({ lineaId: l.id, cantidad });
    totales.push(
      calcularDevolucionLinea(l, { cantidad: l.devuelta, total: l.devuelto_total, impuesto: l.devuelto_impuesto }, cantidad, redondeo).total,
    );
  }
  return { devolver, saldo: sumarDinero(totales) };
}
