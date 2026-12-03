"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AlmacenLocal, type DatosCaja, type DatosRecibo, type ProductoCaja, type Rango, type VentaEnCola } from "@/lib/almacen-local";
import { calcularSaldo, type DatosCambio } from "@/lib/cambio";
import { ZONA_PREDETERMINADA } from "@/lib/fechas";
import {
  calcularVenta,
  cantidadMayor,
  MEDIOS_PAGO,
  NOMBRE_MEDIO,
  restarCantidades,
  restarDinero,
  sumarCantidades,
  sumarDinero,
  superaPorcentaje,
  textoPorcentaje,
  type EntradaPago,
  type MedioPago,
} from "@/lib/calculo-venta";
import { esPositivo, formatearCantidad, formatearDinero, normalizarCantidad, normalizarDecimal, valorEditable } from "@/lib/decimal";
import { CampoDinero } from "../campo-dinero";
import { Recibo } from "./recibo";

type Props = {
  tenantId: string;
  usuarioId: string;
  cajero: string;
  puedeDescontar: boolean;
  marca: { negocio: string; encabezado: string; pie: string };
  /** Con un cambio de producto, la caja cobra la diferencia entre lo que se lleva y lo que devuelve. */
  cambio: DatosCambio | null;
};

/** `precio` y `nota` solo se usan en productos con precio libre, que el cajero escribe al vender. */
type Linea = { clave: string; producto: ProductoCaja; cantidad: string; descuento: string; precio: string; nota: string };
type Envio = { resultado: "aplicada"; serie: string; numero: string } | { resultado: "rechazada"; mensaje: string } | { resultado: "sesion" } | { resultado: "red" };

const MINIMO_RANGO = 50;
const TIEMPO_ESPERA_MS = 8000;

const nombreDe = (p: ProductoCaja) => (p.variante === "Única" ? p.producto : `${p.producto} · ${p.variante}`);

const textoExistencia = (p: ProductoCaja) =>
  esPositivo(p.existencia) && !p.existencia.startsWith("-") ? `Quedan ${formatearCantidad(p.existencia)}` : "Sin existencias";

function suscribirConexion(aviso: () => void) {
  window.addEventListener("online", aviso);
  window.addEventListener("offline", aviso);
  return () => {
    window.removeEventListener("online", aviso);
    window.removeEventListener("offline", aviso);
  };
}

async function enviarVenta(venta: VentaEnCola["venta"], usuarioId: string): Promise<Envio> {
  try {
    const respuesta = await fetch("/api/caja/ventas", {
      method: "POST",
      headers: { "content-type": "application/json", "x-pos-usuario": usuarioId },
      body: JSON.stringify(venta),
      signal: AbortSignal.timeout(TIEMPO_ESPERA_MS),
    });
    if (respuesta.status === 401) return { resultado: "sesion" };
    const cuerpo = await respuesta.json().catch(() => null);
    if (respuesta.ok) return { resultado: "aplicada", serie: cuerpo.serie, numero: cuerpo.numero };
    if (respuesta.status === 403 || respuesta.status === 422) return { resultado: "rechazada", mensaje: cuerpo?.error ?? "Venta rechazada." };
    return { resultado: "red" };
  } catch {
    return { resultado: "red" };
  }
}

/** Todo el cálculo sale de la misma función que usa el servidor. */
function armarCobro(
  lineas: Linea[],
  pagos: { medio: MedioPago; valor: string }[],
  notaObligatoria: boolean,
  redondeo: number,
  saldo?: string,
) {
  const entradas = [];
  for (const l of lineas) {
    const nombre = nombreDe(l.producto);
    const cantidad = normalizarCantidad(l.cantidad);
    const descuento = normalizarDecimal(l.descuento || "0", 2);
    if (!cantidad || !esPositivo(cantidad)) return { problema: `Revisa la cantidad de ${nombre}.` };
    if (descuento === null) return { problema: `Revisa el descuento de ${nombre}.` };
    let precio = l.producto.precio;
    let nota = "";
    if (l.producto.precio_libre) {
      const escrito = normalizarDecimal(l.precio, 2);
      if (!escrito || !esPositivo(escrito)) return { problema: `Escribe el precio de ${nombre}.` };
      nota = l.nota.trim();
      if (!nota && notaObligatoria) return { problema: `Escribe qué se vendió en ${nombre}.` };
      precio = escrito;
    }
    entradas.push({ varianteId: l.producto.variante_id, cantidad, descuento, precio, tasa: l.producto.tasa, nota });
  }
  const llenos: { medio: MedioPago; valor: string }[] = [];
  for (const p of pagos) {
    if (!p.valor.trim()) continue;
    const valor = normalizarDecimal(p.valor, 2);
    if (!valor || !esPositivo(valor)) return { problema: `Revisa el valor de ${NOMBRE_MEDIO[p.medio]}.` };
    llenos.push({ medio: p.medio, valor });
  }
  try {
    const sinPago = calcularVenta(entradas, [], undefined, redondeo);
    if (saldo === undefined) {
      // Sin valor escrito, se entiende que paga exacto con el medio elegido.
      const finales = llenos.length || !esPositivo(sinPago.total) ? llenos : [{ medio: pagos[0].medio, valor: sinPago.total }];
      return { entradas, pagos: finales as EntradaPago[], reales: finales, porPagar: sinPago.total, resultado: calcularVenta(entradas, finales, undefined, redondeo) };
    }
    // En un cambio, el saldo a favor paga primero. Si alcanza, no se cobra nada más y lo que sobra sale en efectivo.
    const cubre = !cantidadMayor(sinPago.total, saldo);
    const porPagar = cubre ? "0.00" : restarDinero(sinPago.total, saldo);
    const reales = cubre ? [] : llenos.length ? llenos : [{ medio: pagos[0].medio, valor: porPagar }];
    const finales: EntradaPago[] = [...(esPositivo(saldo) ? [{ medio: "cambio" as const, valor: saldo }] : []), ...reales];
    const conCambio = cantidadMayor(saldo, sinPago.total) ? (["efectivo", "cambio"] as const) : (["efectivo"] as const);
    return { entradas, pagos: finales, reales, porPagar, resultado: calcularVenta(entradas, finales, [...conCambio], redondeo) };
  } catch (e) {
    if (e instanceof RangeError) return { problema: e.message };
    throw e;
  }
}

/** Sin esto, la pantalla no abriría al recargar sin conexión. */
async function prepararSinConexion() {
  if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
  await navigator.serviceWorker.register("/sw.js");
  const listo = await navigator.serviceWorker.ready;
  const recursos = performance.getEntriesByType("resource").map((r) => r.name).filter((n) => n.includes("/_next/static/"));
  listo.active?.postMessage({ tipo: "guardar", recursos });
}

export function PuntoDeVenta({ tenantId, usuarioId, cajero, puedeDescontar, marca, cambio }: Props) {
  const router = useRouter();
  const almacen = useMemo(() => (typeof indexedDB === "undefined" ? null : new AlmacenLocal(tenantId, usuarioId)), [tenantId, usuarioId]);
  const navegadorEnLinea = useSyncExternalStore(suscribirConexion, () => navigator.onLine, () => true);
  const [falloRed, setFalloRed] = useState(false);
  const [sesionVencida, setSesionVencida] = useState(false);
  const [datos, setDatos] = useState<DatosCaja | null>(null);
  const [cargando, setCargando] = useState(true);
  const [cajaId, setCajaId] = useState<string | null>(null);
  const [cola, setCola] = useState<VentaEnCola[]>([]);
  const [busqueda, setBusqueda] = useState("");
  const [lineas, setLineas] = useState<Linea[]>([]);
  const [pagos, setPagos] = useState<{ medio: MedioPago; valor: string }[]>([{ medio: "efectivo", valor: "" }]);
  const [motivoDescuento, setMotivoDescuento] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [cobrando, setCobrando] = useState(false);
  const [recibo, setRecibo] = useState<DatosRecibo | null>(null);
  const [reabiertaId, setReabiertaId] = useState<string | null>(null);
  // Cambio de producto. Los identificadores se conservan entre intentos: reintentar no lo repite.
  const [devolverCant, setDevolverCant] = useState<Record<string, string>>({});
  const [motivoCambio, setMotivoCambio] = useState("");
  const [reingresaCambio, setReingresaCambio] = useState(true);
  const [idsCambio] = useState(() => ({ operacion: crypto.randomUUID(), venta: crypto.randomUUID() }));
  const sincronizando = useRef(false);
  const cobrandoId = useRef<string | null>(null);
  const buscador = useRef<HTMLInputElement>(null);

  const enLinea = navegadorEnLinea && !falloRed;
  const caja = datos?.cajas.find((c) => c.id === cajaId) ?? null;
  const pendientes = cola.filter((f) => !f.rechazo);
  const rechazadas = cola.filter((f) => f.rechazo);

  const asegurarRango = useCallback(
    async (id: string) => {
      if (!almacen) return;
      const rango = await almacen.leer<Rango>(`rango-${id}`);
      if (rango && rango.hasta - rango.siguiente >= MINIMO_RANGO) return;
      const respuesta = await fetch("/api/caja/rango", {
        method: "POST",
        headers: { "content-type": "application/json", "x-pos-usuario": usuarioId },
        body: JSON.stringify({ cajaId: id, dispositivoId: await almacen.dispositivoId() }),
      });
      if (respuesta.ok) await almacen.escribir(`rango-${id}`, await respuesta.json());
    },
    [almacen, usuarioId],
  );

  const cargarDatos = useCallback(async () => {
    if (!almacen) return;
    let nuevos: DatosCaja | undefined;
    try {
      const respuesta = await fetch("/api/caja/datos", { headers: { "x-pos-usuario": usuarioId }, signal: AbortSignal.timeout(TIEMPO_ESPERA_MS) });
      if (respuesta.status === 401) setSesionVencida(true);
      if (respuesta.ok) {
        nuevos = (await respuesta.json()) as DatosCaja;
        await almacen.escribir("datos", nuevos);
        setFalloRed(false);
        setSesionVencida(false);
      }
    } catch {
      setFalloRed(true);
    }
    nuevos ??= await almacen.leer<DatosCaja>("datos");
    setCargando(false);
    if (!nuevos) return;
    setDatos(nuevos);
    // La venta en pantalla toma el precio vigente: si no, el servidor la rechazaría una y otra vez.
    const catalogo = nuevos.catalogo;
    setLineas((actuales) => actuales.map((l) => ({ ...l, producto: catalogo.find((p) => p.variante_id === l.producto.variante_id) ?? l.producto })));

    const guardada = await almacen.leer<string>("caja");
    const elegida =
      nuevos.cajas.find((c) => c.id === guardada) ?? nuevos.cajas.find((c) => c.turno_id) ?? nuevos.cajas[0];
    if (!elegida) return;
    setCajaId(elegida.id);
    await asegurarRango(elegida.id).catch(() => undefined);
  }, [almacen, asegurarRango, usuarioId]);

  /** Envía en orden. Ante un fallo de red se detiene sin perder nada, y lo vuelve a intentar más tarde. */
  const sincronizar = useCallback(async () => {
    if (!almacen || sincronizando.current) return;
    sincronizando.current = true;
    try {
      let aplicadas = 0;
      for (const fila of await almacen.listarCola()) {
        // La venta que se está cobrando ahora la envía cobrar(): enviarla también aquí podría revivirla si se rechaza.
        if (fila.rechazo || fila.venta.id === cobrandoId.current) continue;
        const envio = await enviarVenta(fila.venta, usuarioId);
        if (envio.resultado === "aplicada") {
          await almacen.quitarDeCola(fila.venta.id);
          aplicadas++;
        } else if (envio.resultado === "rechazada") {
          await almacen.actualizarEnCola({ ...fila, rechazo: envio.mensaje });
        } else if (envio.resultado === "sesion") {
          setSesionVencida(true);
          break;
        } else {
          setFalloRed(true);
          break;
        }
        setCola(await almacen.listarCola());
      }
      if (aplicadas > 0) setFalloRed(false);
      setCola(await almacen.listarCola());
    } finally {
      sincronizando.current = false;
    }
  }, [almacen, usuarioId]);

  useEffect(() => {
    if (!almacen) return;
    const intentar = () => {
      void cargarDatos().then(sincronizar);
    };
    intentar();
    prepararSinConexion().catch(() => undefined);
    window.addEventListener("online", intentar);
    const repetir = setInterval(() => void sincronizar(), 30000);
    const repetirDatos = setInterval(() => void cargarDatos(), 300000);
    return () => {
      window.removeEventListener("online", intentar);
      clearInterval(repetir);
      clearInterval(repetirDatos);
    };
  }, [almacen, cargarDatos, sincronizar]);

  const resultados = useMemo(() => {
    const texto = busqueda.trim().toLowerCase();
    if (!texto || !datos) return [];
    return datos.catalogo
      .filter((p) => nombreDe(p).toLowerCase().includes(texto) || p.sku?.toLowerCase() === texto || p.codigo_barras === texto)
      .slice(0, 8);
  }, [busqueda, datos]);

  function agregar(producto: ProductoCaja) {
    setLineas((actuales) => {
      // Cada "Varios" es una línea aparte, porque cada uno tiene su precio y su descripción.
      const existente = producto.precio_libre ? undefined : actuales.find((l) => l.producto.variante_id === producto.variante_id);
      if (!existente) return [...actuales, { clave: crypto.randomUUID(), producto, cantidad: "1", descuento: "", precio: "", nota: "" }];
      const cantidad = normalizarCantidad(existente.cantidad);
      if (!cantidad) return actuales;
      return actuales.map((l) => (l === existente ? { ...l, cantidad: valorEditable(sumarCantidades([cantidad, "1"])) } : l));
    });
    setBusqueda("");
    setError(null);
    buscador.current?.focus();
  }

  /** El lector de códigos escribe el código y envía Enter. */
  function alEnviarBusqueda(evento: React.FormEvent) {
    evento.preventDefault();
    const texto = busqueda.trim().toLowerCase();
    const exacto = datos?.catalogo.find((p) => p.codigo_barras === busqueda.trim() || p.sku?.toLowerCase() === texto);
    const elegido = exacto ?? (resultados.length === 1 ? resultados[0] : null);
    if (elegido) agregar(elegido);
    else if (texto && resultados.length === 0) setError(`No encontramos "${busqueda.trim()}".`);
  }

  function cambiarLinea(clave: string, cambios: Partial<Linea>) {
    setLineas((actuales) => actuales.map((l) => (l.clave === clave ? { ...l, ...cambios } : l)));
  }

  // Datos guardados antes de configurar los medios: se ofrecen todos.
  const mediosActivos = datos?.ajustes?.medios ?? [...MEDIOS_PAGO];
  // El dueño y el administrador descuentan sin tope; el cajero, si el negocio lo permite.
  const conDescuento = puedeDescontar || Boolean(datos?.ajustes?.cajeroDescuenta);
  const topeDescuento = puedeDescontar ? null : (datos?.ajustes?.descuentoMaximoCajero ?? null);
  const motivoObligatorio = datos?.ajustes?.motivoDescuentoObligatorio ?? true;
  const redondeo = datos?.ajustes?.redondeoFraccion ?? 0;
  const saldoCambio = cambio ? calcularSaldo(cambio.lineas, devolverCant, cambio.redondeo ?? 0) : null;
  const problemaCambio = saldoCambio && "problema" in saldoCambio ? saldoCambio.problema : null;
  const saldo = saldoCambio && "saldo" in saldoCambio ? saldoCambio.saldo : cambio ? "0.00" : undefined;
  const calculo = armarCobro(lineas, pagos, datos?.ajustes?.notaPrecioLibreObligatoria ?? true, redondeo, saldo);
  const saldoCubre = saldo !== undefined && Boolean(calculo.resultado) && !cantidadMayor(calculo.resultado!.total, saldo);

  function datosDelRecibo(serie: string, numero: string | null, vendidaEn: string): DatosRecibo | null {
    if (!calculo.resultado) return null;
    const { entradas, pagos: finales, resultado } = calculo;
    return {
      serie,
      numero,
      vendidaEn,
      cajero,
      lineas: lineas.map((l, i) => ({
        descripcion: entradas[i].nota ? `${nombreDe(l.producto)}: ${entradas[i].nota}` : nombreDe(l.producto),
        cantidad: entradas[i].cantidad,
        precio: entradas[i].precio,
        descuento: resultado.lineas[i].descuento,
        total: resultado.lineas[i].total,
        unidad: l.producto.unidad,
      })),
      base: resultado.base,
      impuesto: resultado.impuesto,
      descuento: resultado.descuento,
      total: resultado.total,
      cambio: resultado.cambio,
      pagos: finales,
      ...(cambio ? { cambioDe: `${cambio.serie}-${cambio.numero}` } : {}),
    };
  }

  function revisarDescuento(resultado: NonNullable<typeof calculo.resultado>) {
    if (!esPositivo(resultado.descuento)) return null;
    if (topeDescuento && superaPorcentaje(resultado.descuento, sumarDinero(resultado.lineas.map((l) => l.bruto)), topeDescuento)) {
      return `El descuento supera el ${textoPorcentaje(topeDescuento)}% que puede dar el cajero.`;
    }
    if (motivoObligatorio && motivoDescuento.trim().length === 0) return "Escribe el motivo del descuento.";
    return null;
  }

  /** El cambio no pasa por la cola sin conexión: la devolución y la venta nueva se confirman juntas en el servidor. */
  async function registrarCambio() {
    setError(null);
    if (!almacen || !cambio || !caja?.turno_id || !calculo.resultado || cobrando || !saldoCambio || "problema" in saldoCambio) return;
    const { entradas, reales, resultado } = calculo;
    if (saldoCambio.devolver.length === 0) return setError("Escribe cuánto devuelve el cliente.");
    if (entradas.length === 0) return setError("Agrega lo que se lleva el cliente.");
    if (motivoCambio.trim().length < 3) return setError("Escribe el motivo del cambio.");
    if (esPositivo(resultado.faltante)) return setError(`Falta ${formatearDinero(resultado.faltante)} para cubrir la diferencia.`);
    if (!resultado.cambioValido) return setError("El cambio solo se puede dar en efectivo.");
    if (!cambio.devuelveDinero && cantidadMayor(saldoCambio.saldo, resultado.total)) {
      return setError("Lo nuevo debe valer al menos lo devuelto: este negocio no devuelve dinero en los cambios.");
    }
    const problemaDescuento = revisarDescuento(resultado);
    if (problemaDescuento) return setError(problemaDescuento);
    if (!navigator.onLine) return setError("El cambio necesita internet. Conéctate e inténtalo de nuevo.");

    setCobrando(true);
    try {
      const vendidaEn = new Date().toISOString();
      const cuerpo = {
        operacionId: idsCambio.operacion,
        ventaId: cambio.ventaId,
        motivo: motivoCambio.trim(),
        reingresa: reingresaCambio,
        devolver: saldoCambio.devolver,
        venta: {
          id: idsCambio.venta,
          dispositivoId: await almacen.dispositivoId(),
          cajaId: caja.id,
          turnoId: caja.turno_id,
          numero: null,
          origen: "en_linea",
          redondeo,
          vendidaEn,
          motivoDescuento: motivoDescuento.trim(),
          lineas: entradas,
          pagos: reales,
        },
      };
      let respuesta: Response;
      try {
        respuesta = await fetch("/api/caja/cambios", {
          method: "POST",
          headers: { "content-type": "application/json", "x-pos-usuario": usuarioId },
          body: JSON.stringify(cuerpo),
          signal: AbortSignal.timeout(TIEMPO_ESPERA_MS),
        });
      } catch {
        return setError("No se pudo confirmar el cambio. Revisa la conexión y pulsa otra vez Registrar cambio: no se repetirá.");
      }
      if (respuesta.status === 401) {
        setSesionVencida(true);
        return setError("Tu sesión venció. Vuelve a ingresar para registrar el cambio.");
      }
      const r = await respuesta.json().catch(() => null);
      if (!respuesta.ok || !r) return setError(r?.error ?? "No se pudo registrar el cambio.");
      setRecibo(datosDelRecibo(r.serie, String(r.numero), vendidaEn));
    } finally {
      setCobrando(false);
    }
  }

  async function cobrar() {
    setError(null);
    if (!almacen || !caja?.turno_id || !calculo.resultado || cobrando) return;
    const { entradas, reales: finales, resultado } = calculo;
    if (entradas.length === 0) return setError("Agrega al menos un producto.");
    if (esPositivo(resultado.faltante)) return setError(`Falta ${formatearDinero(resultado.faltante)} para cubrir el total.`);
    if (!resultado.cambioValido) return setError("El cambio solo se puede dar en efectivo.");
    const problemaDescuento = revisarDescuento(resultado);
    if (problemaDescuento) return setError(problemaDescuento);

    setCobrando(true);
    try {
      const vendidaEn = new Date().toISOString();
      const id = crypto.randomUUID();
      cobrandoId.current = id;
      const dispositivoId = await almacen.dispositivoId();
      // Primero queda guardada: si algo falla de aquí en adelante, la venta no se pierde.
      const guardada = await almacen.guardarVenta(caja.id, (numero) => ({
        rechazo: null,
        venta: {
          id,
          dispositivoId,
          cajaId: caja.id,
          turnoId: caja.turno_id!,
          numero,
          origen: "sin_conexion",
          redondeo,
          vendidaEn,
          motivoDescuento: motivoDescuento.trim(),
          lineas: entradas,
          pagos: finales,
        },
        recibo: {
          serie: caja.serie,
          numero: numero === null ? null : String(numero),
          vendidaEn,
          cajero,
          lineas: lineas.map((l, i) => ({
            descripcion: entradas[i].nota ? `${nombreDe(l.producto)}: ${entradas[i].nota}` : nombreDe(l.producto),
            cantidad: entradas[i].cantidad,
            precio: entradas[i].precio,
            descuento: resultado.lineas[i].descuento,
            total: resultado.lineas[i].total,
            unidad: l.producto.unidad,
          })),
          base: resultado.base,
          impuesto: resultado.impuesto,
          descuento: resultado.descuento,
          total: resultado.total,
          cambio: resultado.cambio,
          pagos: finales,
        },
      }));

      let datosRecibo = guardada.recibo;
      if (navigator.onLine) {
        const envio = await enviarVenta({ ...guardada.venta, origen: "en_linea" }, usuarioId);
        if (envio.resultado === "rechazada") {
          // Aún no se ha entregado recibo: se corrige y se vuelve a cobrar.
          await almacen.quitarDeCola(id);
          setCola(await almacen.listarCola());
          setError(envio.mensaje);
          void cargarDatos();
          return;
        }
        if (envio.resultado === "aplicada") {
          await almacen.quitarDeCola(id);
          datosRecibo = { ...datosRecibo, serie: envio.serie, numero: envio.numero };
          setFalloRed(false);
        } else if (envio.resultado === "sesion") {
          setSesionVencida(true);
        } else {
          setFalloRed(true);
        }
      }
      if (reabiertaId) {
        await almacen.quitarDeCola(reabiertaId);
        setReabiertaId(null);
      }
      setCola(await almacen.listarCola());
      setRecibo(datosRecibo);
      setLineas([]);
      setPagos([{ medio: "efectivo", valor: "" }]);
      setMotivoDescuento("");
    } catch {
      setError("No se pudo guardar la venta en este dispositivo. No la entregues como cobrada e inténtalo de nuevo.");
    } finally {
      cobrandoId.current = null;
      setCobrando(false);
    }
  }

  async function reintentar(fila: VentaEnCola) {
    if (!almacen) return;
    await almacen.actualizarEnCola({ ...fila, rechazo: null });
    setCola(await almacen.listarCola());
    await sincronizar();
  }

  /**
   * Una venta rechazada nunca se aplicó, así que cobrarla de nuevo no la duplica. Lleva sus productos
   * a la venta actual, y la original sigue guardada hasta que la nueva quede registrada.
   */
  function reabrir(fila: VentaEnCola) {
    const productos = fila.venta.lineas.map((l) => ({ linea: l, producto: datos?.catalogo.find((p) => p.variante_id === l.varianteId) }));
    if (productos.some((p) => !p.producto)) {
      setError("Uno de sus productos ya no está activo. Avísale al administrador.");
      return;
    }
    setLineas(
      productos.map(({ linea, producto }) => ({
        clave: crypto.randomUUID(),
        producto: producto!,
        cantidad: valorEditable(linea.cantidad).replace(".", ","),
        descuento: conDescuento && esPositivo(linea.descuento) ? valorEditable(linea.descuento) : "",
        precio: producto!.precio_libre ? valorEditable(linea.precio) : "",
        nota: linea.nota ?? "",
      })),
    );
    setPagos(fila.venta.pagos.length ? fila.venta.pagos.map((p) => ({ medio: p.medio, valor: valorEditable(p.valor) })) : [{ medio: "efectivo", valor: "" }]);
    setMotivoDescuento(fila.venta.motivoDescuento);
    setReabiertaId(fila.venta.id);
    setError(null);
  }

  function nuevaVenta() {
    // Terminado un cambio, la caja vuelve a vender normal.
    if (cambio) return router.replace("/caja");
    setRecibo(null);
    void cargarDatos().then(sincronizar);
    setTimeout(() => buscador.current?.focus(), 0);
  }

  const estado = (
    <div role="status" className="no-imprimir flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-superficie p-3">
      <span className="font-semibold">
        <span aria-hidden="true">{enLinea ? "● " : "○ "}</span>
        {enLinea ? "Con conexión" : "Sin conexión"}
      </span>
      <span>{pendientes.length === 0 ? "Todo sincronizado" : `${pendientes.length} por sincronizar`}</span>
      {sesionVencida && (
        <span className="font-semibold text-error">
          Tu sesión venció. <Link href="/ingresar" className="underline">Vuelve a ingresar</Link> para sincronizar.
        </span>
      )}
    </div>
  );

  if (recibo) {
    return (
      <div className="space-y-4">
        {estado}
        <h1 className="no-imprimir text-2xl font-bold">
          {cambio ? "Cambio registrado" : "Venta registrada"}
          {esPositivo(recibo.cambio) && ` · ${cambio ? "Entrega" : "Cambio"}: ${formatearDinero(recibo.cambio)}`}
        </h1>
        <Recibo datos={recibo} marca={marca} zona={datos?.ajustes?.zonaHoraria ?? ZONA_PREDETERMINADA} />
        <div className="no-imprimir flex flex-wrap gap-3">
          <button className="boton" onClick={nuevaVenta} autoFocus>Nueva venta</button>
          <button className="boton-secundario" onClick={() => window.print()}>Imprimir recibo</button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {estado}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{cambio ? "Cambio de productos" : "Caja"}</h1>
        <div className="flex flex-wrap items-center gap-3">
          {datos && datos.cajas.length > 1 && (
            <label className="flex items-center gap-2 font-medium">
              Caja
              <select
                value={cajaId ?? ""}
                className="campo mt-0"
                onChange={(e) => {
                  setCajaId(e.target.value);
                  void almacen?.escribir("caja", e.target.value);
                  void asegurarRango(e.target.value).catch(() => undefined);
                }}
              >
                {datos.cajas.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
              </select>
            </label>
          )}
          <Link href="/caja/turno" className="boton-secundario">Abrir o cerrar caja</Link>
        </div>
      </div>

      {rechazadas.length > 0 && (
        <section aria-labelledby="titulo-rechazadas" className="rounded-lg border border-linea p-3">
          <h2 id="titulo-rechazadas" className="font-semibold text-error">Ventas que el servidor no aceptó</h2>
          <p>
            Siguen guardadas en este dispositivo y no cuentan en la caja. <strong>Reintentar</strong> la envía de nuevo si ya se resolvió el problema.
            <strong> Reabrir</strong> lleva sus productos a la venta actual para registrarla otra vez, sin volver a cobrarle al cliente.
          </p>
          <ul className="mt-2 divide-y divide-linea">
            {rechazadas.map((f) => {
              const nombre = f.recibo.numero ? `${f.recibo.serie}-${f.recibo.numero}` : "sin número";
              return (
                <li key={f.venta.id} className="flex flex-wrap items-center justify-between gap-3 py-2">
                  <span>
                    {nombre} · {formatearDinero(f.recibo.total)}: {f.rechazo}
                    {f.venta.id === reabiertaId && <strong> (reabierta en la venta actual)</strong>}
                  </span>
                  <span className="flex gap-2">
                    <button className="boton-secundario" aria-label={`Reintentar venta ${nombre}`} onClick={() => reintentar(f)}>Reintentar</button>
                    <button className="boton-secundario" aria-label={`Reabrir venta ${nombre}`} onClick={() => reabrir(f)}>Reabrir</button>
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {cargando ? (
        <p>Cargando…</p>
      ) : !datos ? (
        <p role="alert" className="text-error">Conéctate a internet una vez para descargar los productos a este dispositivo.</p>
      ) : !caja?.turno_id ? (
        <section className="space-y-3 rounded-lg bg-superficie p-4">
          <h2 className="text-lg font-semibold">Esta caja está cerrada</h2>
          <p>Ábrela para empezar a vender. Abrir la caja requiere conexión.</p>
          <Link href="/caja/turno" className="boton">Abrir caja</Link>
        </section>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
          <section aria-label="Productos de la venta" className="space-y-3">
            {cambio && (
              <section aria-labelledby="titulo-cambio" className="space-y-3 rounded-lg border border-linea p-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 id="titulo-cambio" className="text-lg font-semibold">Lo que devuelve, de la venta {cambio.serie}-{cambio.numero}</h2>
                  <Link href={`/ventas/${cambio.ventaId}`} className="underline">Cancelar el cambio</Link>
                </div>
                <p className="text-suave">
                  Escribe cuánto devuelve y luego agrega abajo lo que se lleva.
                  {cambio.limites && ` Puedes cambiar ${cambio.limites.plazo}`}
                  {cambio.limites?.tope && `, y entregar hasta ${formatearDinero(cambio.limites.tope)} en dinero`}
                  {cambio.limites && "."}
                  {!cambio.devuelveDinero && " Lo nuevo debe valer al menos lo devuelto."}
                </p>
                <ul className="divide-y divide-linea">
                  {cambio.lineas.map((l) => (
                    <li key={l.id} className="flex flex-wrap items-end justify-between gap-3 py-2">
                      <span>
                        {l.descripcion}
                        <span className="block text-suave tabular-nums">
                          {formatearDinero(l.precio)} · quedan {formatearCantidad(restarCantidades(l.cantidad, l.devuelta))}
                        </span>
                      </span>
                      <label className="w-28 font-medium">
                        Devuelve
                        <input
                          aria-label={`Devuelve ${l.descripcion}`}
                          value={devolverCant[l.id] ?? ""}
                          onChange={(e) => setDevolverCant((a) => ({ ...a, [l.id]: e.target.value }))}
                          inputMode="decimal"
                          className="campo"
                        />
                      </label>
                    </li>
                  ))}
                </ul>
                <label className="block font-medium">
                  Motivo del cambio
                  <input value={motivoCambio} onChange={(e) => setMotivoCambio(e.target.value)} maxLength={300} className="campo" />
                </label>
                <label className="flex min-h-11 items-center gap-2">
                  <input type="checkbox" checked={reingresaCambio} onChange={(e) => setReingresaCambio(e.target.checked)} className="size-5" />
                  Lo devuelto vuelve al inventario
                </label>
              </section>
            )}
            <form role="search" onSubmit={alEnviarBusqueda}>
              <label className="block font-medium">
                Buscar o escanear un producto
                <input
                  ref={buscador}
                  value={busqueda}
                  onChange={(e) => setBusqueda(e.target.value)}
                  type="search"
                  autoFocus
                  autoComplete="off"
                  className="campo"
                />
              </label>
            </form>
            {resultados.length > 0 && (
              <ul aria-label="Resultados" className="divide-y divide-linea rounded-lg border border-linea">
                {resultados.map((p) => (
                  <li key={p.variante_id}>
                    <button onClick={() => agregar(p)} className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 p-2 text-left">
                      <span>
                        {nombreDe(p)}
                        {p.controla_inventario && <span className="block text-suave">{textoExistencia(p)}</span>}
                      </span>
                      <span className="tabular-nums">{p.precio_libre ? "Precio libre" : formatearDinero(p.precio)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {lineas.length === 0 ? (
              <p className="text-suave">Aún no hay productos en esta venta.</p>
            ) : (
              <ul className="divide-y divide-linea">
                {lineas.map((l) => {
                  const nombre = nombreDe(l.producto);
                  return (
                    <li key={l.clave} className="flex flex-wrap items-end gap-3 py-3">
                      <div className="min-w-40 grow">
                        <p className="font-medium">{nombre}</p>
                        {l.producto.precio_libre ? (
                          <label className="mt-1 block font-medium">
                            Qué se vendió
                            <input
                              aria-label={`Qué se vendió en ${nombre}`}
                              value={l.nota}
                              maxLength={80}
                              onChange={(e) => cambiarLinea(l.clave, { nota: e.target.value })}
                              className="campo"
                            />
                          </label>
                        ) : (
                          <p className="text-suave tabular-nums">
                            {formatearDinero(l.producto.precio)} / {l.producto.unidad}
                            {l.producto.controla_inventario && ` · ${textoExistencia(l.producto)}`}
                          </p>
                        )}
                      </div>
                      {l.producto.precio_libre && (
                        <label className="w-32 font-medium">
                          Precio
                          <CampoDinero aria-label={`Precio de ${nombre}`} valor={l.precio} alCambiar={(precio) => cambiarLinea(l.clave, { precio })} />
                        </label>
                      )}
                      <label className="w-24 font-medium">
                        Cantidad
                        <input
                          aria-label={`Cantidad de ${nombre}`}
                          value={l.cantidad}
                          onChange={(e) => cambiarLinea(l.clave, { cantidad: e.target.value })}
                          inputMode="decimal"
                          className="campo"
                        />
                      </label>
                      {conDescuento && (
                        <label className="w-28 font-medium">
                          Descuento
                          <CampoDinero
                            aria-label={`Descuento de ${nombre}`}
                            valor={l.descuento}
                            alCambiar={(descuento) => cambiarLinea(l.clave, { descuento })}
                          />
                        </label>
                      )}
                      <button
                        className="min-h-11 cursor-pointer underline"
                        aria-label={`Quitar ${nombre}`}
                        onClick={() => setLineas((a) => a.filter((x) => x !== l))}
                      >
                        Quitar
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-label="Cobro" className="space-y-3 rounded-lg bg-superficie p-4">
            <p className="flex items-baseline justify-between">
              <span className="text-lg font-semibold">Total</span>
              <output aria-label="Total de la venta" className="text-3xl font-bold tabular-nums">
                {formatearDinero(calculo.resultado?.total ?? "0")}
              </output>
            </p>
            {calculo.resultado && (
              <p className="text-suave tabular-nums">Incluye impuesto por {formatearDinero(calculo.resultado.impuesto)}</p>
            )}
            {saldo !== undefined && (
              <dl className="grid grid-cols-2 gap-x-2 tabular-nums">
                <dt>Saldo a favor</dt>
                <dd className="text-right">
                  <output aria-label="Saldo a favor">{formatearDinero(saldo)}</output>
                </dd>
                <dt className="text-lg font-semibold">Por pagar</dt>
                <dd className="text-right text-lg font-semibold">
                  <output aria-label="Por pagar">{formatearDinero(calculo.porPagar ?? "0")}</output>
                </dd>
              </dl>
            )}
            {!saldoCubre && pagos.map((p, i) => (
              <div key={i} className="grid grid-cols-2 gap-3">
                <label className="block font-medium">
                  Medio de pago
                  <select
                    value={p.medio}
                    className="campo"
                    onChange={(e) => setPagos((a) => a.map((x, j) => (j === i ? { ...x, medio: e.target.value as MedioPago } : x)))}
                  >
                    {mediosActivos.map((m) => <option key={m} value={m}>{NOMBRE_MEDIO[m]}</option>)}
                  </select>
                </label>
                <label className="block font-medium">
                  {p.medio === "efectivo" ? "Recibido" : "Valor"}
                  <CampoDinero
                    valor={p.valor}
                    placeholder={i === 0 ? "Exacto" : ""}
                    alCambiar={(valor) => setPagos((a) => a.map((x, j) => (j === i ? { ...x, valor } : x)))}
                  />
                </label>
              </div>
            ))}
            <div className={`flex gap-4 ${saldoCubre ? "hidden" : ""}`}>
              {pagos.length < 4 && (
                <button className="min-h-11 cursor-pointer underline" onClick={() => setPagos((a) => [...a, { medio: mediosActivos.find((m) => m !== "efectivo") ?? "efectivo", valor: "" }])}>
                  Agregar otro medio
                </button>
              )}
              {pagos.length > 1 && (
                <button className="min-h-11 cursor-pointer underline" onClick={() => setPagos((a) => a.slice(0, -1))}>
                  Quitar el último
                </button>
              )}
            </div>
            {calculo.resultado && esPositivo(calculo.resultado.descuento) && (
              <label className="block font-medium">
                Motivo del descuento
                <input value={motivoDescuento} onChange={(e) => setMotivoDescuento(e.target.value)} maxLength={300} className="campo" />
              </label>
            )}
            {calculo.resultado && esPositivo(calculo.resultado.cambio) && (
              <p className="flex items-baseline justify-between text-lg font-semibold">
                <span>{saldoCubre ? "Entregar al cliente en efectivo" : "Cambio"}</span>
                <span className="tabular-nums">{formatearDinero(calculo.resultado.cambio)}</span>
              </p>
            )}
            {(problemaCambio || calculo.problema || error) && (
              <p role="alert" className="text-error">{problemaCambio ?? calculo.problema ?? error}</p>
            )}
            {cambio ? (
              <button className="boton w-full text-lg" onClick={registrarCambio} disabled={cobrando || Boolean(calculo.problema || problemaCambio)}>
                {cobrando ? "Registrando…" : "Registrar cambio"}
              </button>
            ) : (
              <button className="boton w-full text-lg" onClick={cobrar} disabled={cobrando || Boolean(calculo.problema)}>
                {cobrando ? "Registrando…" : "Cobrar"}
              </button>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
