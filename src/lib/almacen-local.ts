import type { MedioPago, MedioRegistrado } from "@/lib/calculo-venta";

// Lo que debe sobrevivir a cerrar el navegador o apagar el equipo. Cada usuario de cada negocio
// tiene su propia base, para que una venta nunca se sincronice a nombre de otra persona.

export type ProductoCaja = {
  variante_id: string;
  producto: string;
  variante: string;
  sku: string | null;
  codigo_barras: string | null;
  precio: string;
  tasa: string;
  unidad: string;
  controla_inventario: boolean;
  /** El cajero escribe el precio y qué vendió, como en "Varios". Puede faltar en datos guardados antes de existir. */
  precio_libre?: boolean;
  /** Dato de la última descarga: sin conexión no incluye lo vendido después. */
  existencia: string;
};

export type CajaLocal = { id: string; nombre: string; serie: string; turno_id: string | null };
/** `medios` puede faltar en datos guardados antes de que existiera: entonces se usan todos. */
export type AjustesCaja = {
  notaPrecioLibreObligatoria: boolean;
  medios?: MedioPago[];
  cajeroDescuenta?: boolean;
  descuentoMaximoCajero?: string | null;
  motivoDescuentoObligatorio?: boolean;
  zonaHoraria?: string;
  /** Múltiplo para redondear las líneas por peso. Falta en datos guardados antes de esta regla: entonces 0. */
  redondeoFraccion?: number;
};
export type DatosCaja = { cajas: CajaLocal[]; catalogo: ProductoCaja[]; ajustes?: AjustesCaja };
export type Rango = { cajaId: string; serie: string; siguiente: number; hasta: number };

export type DatosRecibo = {
  serie: string;
  numero: string | null;
  vendidaEn: string;
  cajero: string;
  /** `unidad` falta en recibos guardados antes de mostrarla: entonces no se escribe. */
  lineas: { descripcion: string; cantidad: string; precio: string; descuento: string; total: string; unidad?: string }[];
  base: string;
  impuesto: string;
  descuento: string;
  total: string;
  cambio: string;
  pagos: { medio: MedioRegistrado; valor: string }[];
  /** En un cambio de producto: la devolución que originó esta venta. */
  cambioDe?: string;
};

export type VentaEnviable = {
  id: string;
  dispositivoId: string;
  cajaId: string;
  turnoId: string;
  numero: number | null;
  origen: "en_linea" | "sin_conexion";
  /** Con qué múltiplo se calculó. Una venta guardada antes de esta regla no lo trae y el servidor la toma como 0. */
  redondeo?: number;
  vendidaEn: string;
  motivoDescuento: string;
  lineas: { varianteId: string; cantidad: string; precio: string; descuento: string; tasa: string; nota?: string }[];
  pagos: { medio: MedioPago; valor: string }[];
};

export type VentaEnCola = { venta: VentaEnviable; recibo: DatosRecibo; rechazo: string | null };

const GENERAL = "general";
const COLA = "cola";

export class AlmacenLocal {
  private conexion: Promise<IDBDatabase>;

  constructor(tenantId: string, usuarioId: string) {
    this.conexion = new Promise((resolver, rechazar) => {
      const pedido = indexedDB.open(`pos-${tenantId}-${usuarioId}`, 1);
      pedido.onupgradeneeded = () => {
        pedido.result.createObjectStore(GENERAL);
        pedido.result.createObjectStore(COLA, { keyPath: "venta.id" });
      };
      pedido.onsuccess = () => resolver(pedido.result);
      pedido.onerror = () => rechazar(pedido.error);
    });
  }

  private async transaccion<T>(tablas: string[], modo: IDBTransactionMode, trabajo: (tx: IDBTransaction) => IDBRequest<T> | void) {
    const base = await this.conexion;
    return new Promise<T | undefined>((resolver, rechazar) => {
      const tx = base.transaction(tablas, modo);
      let pedido: IDBRequest<T> | void;
      try {
        pedido = trabajo(tx);
      } catch (error) {
        tx.abort();
        rechazar(error);
        return;
      }
      // Solo se confirma cuando el navegador escribió de verdad en el disco.
      tx.oncomplete = () => resolver(pedido ? pedido.result : undefined);
      tx.onerror = () => rechazar(tx.error);
      tx.onabort = () => rechazar(tx.error);
    });
  }

  leer<T>(clave: string) {
    return this.transaccion<T>([GENERAL], "readonly", (tx) => tx.objectStore(GENERAL).get(clave));
  }

  async escribir(clave: string, valor: unknown) {
    await this.transaccion([GENERAL], "readwrite", (tx) => {
      tx.objectStore(GENERAL).put(valor, clave);
    });
  }

  /** El identificador con que el servidor reconoce los rangos de este dispositivo. */
  async dispositivoId() {
    const guardado = await this.leer<string>("dispositivo");
    if (guardado) return guardado;
    const nuevo = crypto.randomUUID();
    await this.escribir("dispositivo", nuevo);
    return nuevo;
  }

  /**
   * Toma el número y guarda la venta en una sola escritura, así que dos pestañas no repiten
   * número y un corte de luz no deja una venta a medias. Sin rango, la venta queda con
   * número provisional y el servidor le asigna uno al sincronizar.
   */
  async guardarVenta(cajaId: string, armar: (numero: number | null) => VentaEnCola) {
    let guardada: VentaEnCola | undefined;
    await this.transaccion([GENERAL, COLA], "readwrite", (tx) => {
      const general = tx.objectStore(GENERAL);
      const clave = `rango-${cajaId}`;
      const pedido = general.get(clave);
      pedido.onsuccess = () => {
        const rango = pedido.result as Rango | undefined;
        const numero = rango && rango.siguiente <= rango.hasta ? rango.siguiente : null;
        if (rango && numero !== null) general.put({ ...rango, siguiente: numero + 1 }, clave);
        guardada = armar(numero);
        tx.objectStore(COLA).add(guardada);
      };
    });
    return guardada!;
  }

  async listarCola() {
    const filas = await this.transaccion<VentaEnCola[]>([COLA], "readonly", (tx) => tx.objectStore(COLA).getAll());
    return (filas ?? []).sort((a, b) => a.venta.vendidaEn.localeCompare(b.venta.vendidaEn));
  }

  async quitarDeCola(id: string) {
    await this.transaccion([COLA], "readwrite", (tx) => {
      tx.objectStore(COLA).delete(id);
    });
  }

  async actualizarEnCola(fila: VentaEnCola) {
    await this.transaccion([COLA], "readwrite", (tx) => {
      tx.objectStore(COLA).put(fila);
    });
  }
}
