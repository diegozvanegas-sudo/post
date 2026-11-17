// Las fechas se muestran y los días se cuentan en la zona horaria del negocio, nunca en la del servidor,
// que en producción suele estar en UTC.

export const ZONA_PREDETERMINADA = "America/Bogota";

/** El día de hoy en esa zona, como "2026-11-16". */
export function hoyEn(zona: string, ahora = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: zona, year: "numeric", month: "2-digit", day: "2-digit" }).format(ahora);
}

export function formatearFechaHora(fecha: Date | string, zona: string) {
  return new Date(fecha).toLocaleString("es-CO", { timeZone: zona });
}

export function formatearHora(fecha: Date | string, zona: string) {
  return new Intl.DateTimeFormat("es-CO", { timeStyle: "short", timeZone: zona }).format(new Date(fecha));
}

/** Las zonas que conoce el navegador o el servidor, para elegir una. */
export function zonasDisponibles() {
  return Intl.supportedValuesOf("timeZone");
}
