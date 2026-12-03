import { randomUUID } from "node:crypto";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Recibo } from "@/app/(app)/caja/recibo";
import { NOMBRE_MEDIO, restarCantidades } from "@/lib/calculo-venta";
import { esPositivo, formatearDinero } from "@/lib/decimal";
import { formatearFechaHora } from "@/lib/fechas";
import { funcionActiva } from "@/lib/funciones";
import { puede } from "@/lib/permisos";
import { exigirContexto } from "@/server/auth/contexto";
import { datosCambio, mediosActivos, obtenerVenta, reglasDevolucion } from "@/server/negocio/ventas";
import { BotonImprimir, BotonRevisada, FormularioAnular, FormularioDevolver } from "./formularios";

export default async function PaginaVenta({ params }: { params: Promise<{ id: string }> }) {
  const contexto = await exigirContexto();
  const { usuario, negocio } = contexto;
  if (!puede(usuario.rol, "ventas:ver") || !funcionActiva(negocio.funciones, "venta_mostrador")) notFound();
  const { id } = await params;
  const venta = await obtenerVenta(contexto, id);
  if (!venta) notFound();

  const anulada = venta.devoluciones.some((d) => d.tipo === "anulacion");
  const pendientes = venta.lineas
    .map((l) => ({ id: l.id, descripcion: l.descripcion, pendiente: restarCantidades(l.cantidad, l.devuelta) }))
    .filter((l) => esPositivo(l.pendiente));
  const porRevisar = venta.revisiones.filter((r) => !r.revisada_en);
  const devolucion = await reglasDevolucion(contexto, venta.id);
  const medios = await mediosActivos(contexto);
  const cambiable = puede(usuario.rol, "ventas:registrar") && (await datosCambio(contexto, venta.id)) !== null;

  return (
    <>
      <div className="no-imprimir flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Venta {venta.serie}-{venta.numero}</h1>
          <p className="text-suave">
            {venta.caja} · {venta.origen === "sin_conexion" ? "Registrada sin conexión" : "Registrada en línea"}
            {anulada && " · Anulada"}
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          {cambiable && !anulada && pendientes.length > 0 && (
            <Link href={`/caja?cambio=${venta.id}`} className="boton">Cambiar productos</Link>
          )}
          <BotonImprimir />
          <Link href="/ventas" className="boton-secundario">Volver a ventas</Link>
        </div>
      </div>

      {porRevisar.length > 0 && (
        <section aria-labelledby="titulo-revision" className="no-imprimir space-y-2 rounded-lg border border-linea p-4">
          <h2 id="titulo-revision" className="font-semibold text-error">Por revisar</h2>
          <ul className="list-disc ps-5">{porRevisar.map((r) => <li key={r.id}>{r.motivo}</li>)}</ul>
          {puede(usuario.rol, "ventas:revisar") && <BotonRevisada ventaId={venta.id} />}
        </section>
      )}

      <Recibo
        zona={negocio.zonaHoraria}
        marca={{ negocio: negocio.nombre, encabezado: negocio.marca.reciboEncabezado, pie: negocio.marca.reciboPie }}
        datos={{
          serie: venta.serie,
          numero: venta.numero,
          vendidaEn: venta.vendida_en.toISOString(),
          cajero: venta.usuario,
          lineas: venta.lineas.map((l) => ({
            descripcion: l.descripcion,
            cantidad: l.cantidad,
            precio: l.precio,
            descuento: l.descuento,
            total: l.total,
            unidad: l.unidad,
          })),
          base: venta.base,
          impuesto: venta.impuesto,
          descuento: venta.descuento,
          total: venta.total,
          cambio: venta.cambio,
          pagos: venta.pagos,
          ...(venta.cambio_de_recibo ? { cambioDe: venta.cambio_de_recibo } : {}),
        }}
      />

      {venta.motivo_descuento && <p className="no-imprimir">Motivo del descuento: {venta.motivo_descuento}</p>}
      {venta.cambio_de_venta && (
        <p className="no-imprimir">
          Viene de un cambio de la venta <Link href={`/ventas/${venta.cambio_de_venta}`} className="underline">{venta.cambio_de_recibo}</Link>.
        </p>
      )}

      {venta.devoluciones.length > 0 && (
        <section aria-labelledby="titulo-documentos" className="no-imprimir space-y-2">
          <h2 id="titulo-documentos" className="text-lg font-semibold">Anulaciones y devoluciones</h2>
          <ul className="divide-y divide-linea">
            {venta.devoluciones.map((d) => (
              <li key={d.id} className="py-2">
                <strong>{d.tipo === "anulacion" ? "Anulación" : "Devolución"} D{d.serie}-{d.numero}</strong> · {formatearDinero(d.total)} en {NOMBRE_MEDIO[d.medio_reembolso]}
                <br />
                {d.motivo} · {d.usuario} · {formatearFechaHora(d.creado_en, negocio.zonaHoraria)}
                {d.venta_cambio && (
                  <>
                    {" · "}
                    Se llevó: <Link href={`/ventas/${d.venta_cambio}`} className="underline">venta {d.recibo_cambio}</Link>
                  </>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {!anulada && pendientes.length > 0 && (
        <div className="no-imprimir grid gap-4 md:grid-cols-2">
          {devolucion.puede && (
            <section aria-labelledby="titulo-devolver" className="space-y-3 rounded-lg bg-superficie p-4">
              <h2 id="titulo-devolver" className="text-lg font-semibold">Devolver productos</h2>
              {devolucion.limites && (
                <p className="text-suave">
                  Puedes devolver {devolucion.limites.plazo}
                  {devolucion.limites.tope && `, hasta ${formatearDinero(devolucion.limites.tope)} por devolución`}.
                </p>
              )}
              <FormularioDevolver ventaId={venta.id} operacionId={randomUUID()} lineas={pendientes} medios={medios} />
            </section>
          )}
          {!devolucion.puede && "motivo" in devolucion && devolucion.motivo && (
            <p className="text-suave">{devolucion.motivo}</p>
          )}
          {puede(usuario.rol, "ventas:anular") && (
            <section aria-labelledby="titulo-anular" className="space-y-3 rounded-lg bg-superficie p-4">
              <h2 id="titulo-anular" className="text-lg font-semibold">Anular la venta</h2>
              <FormularioAnular ventaId={venta.id} operacionId={randomUUID()} medios={medios} />
            </section>
          )}
        </div>
      )}
    </>
  );
}
