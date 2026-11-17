# Casos reales: un día en una tienda de accesorios

Sirve para probar el sistema como si fuera un día normal de una tienda de accesorios para celular. Se hace de corrido, porque las cuentas se acumulan.

**Resultado de la última prueba automática (2026-11-02):** 21 casos y 42 comprobaciones sin fallos, en Chrome, con `npm run test:casos`. Fue con una base temporal y datos de prueba, no en una tienda real, y sin lector ni impresora físicos.

## Antes de empezar

Usa una tienda de prueba con estos productos y existencias:

| Producto | SKU o código | Precio | Hay |
|---|---|---|---|
| Forro silicona · iPhone 13 negro | FOR-N | $ 25.000 | 8 |
| Forro silicona · iPhone 13 azul | FOR-A | $ 25.000 | 5 |
| Forro silicona · Samsung A15 negro | FOR-S | $ 22.000 | 6 |
| Cargador 20W | 7709990000011 | $ 45.000 | 10 |
| Cable USB-C | 7709990000028 | $ 15.000 | 1 |
| Audífonos Bluetooth · Negro | AUD-N | $ 89.000 | 4 |
| Vidrio templado · iPhone 13 | VID-I | $ 12.000 | 15 |
| Vidrio templado · Samsung A15 | VID-S | $ 12.000 | 12 |
| Instalación de vidrio, sin IVA y sin inventario | SERV-I | $ 5.000 | No aplica |

Abre dos ventanas: el cajero en una normal y el dueño en una de incógnito.

## Los casos

La última columna es el efectivo que debería haber en la caja después de cada caso.

| # | Qué pasa | Qué hacer | Qué debe pasar | Efectivo |
|---|---|---|---|---|
| 1 | Abre el turno | Cajero: abrir caja con `200000` | Se ve `200.000` y la caja abre | 200.000 |
| 2 | Forro y vidrio, paga con billete de 50 mil | Forro iPhone 13 negro + vidrio iPhone 13. Recibido `50000` | Total 37.000, cambio 13.000 | 237.000 |
| 3 | Cargador con lector, paga por Nequi | Escribe `7709990000011` y Enter. Medio: Transferencia | Total 45.000 | 237.000 |
| 4 | Audífonos: parte efectivo, parte Nequi | Recibido `50000` y Cobrar: avisa que faltan 39.000. Agrega Transferencia por `39000` | Recibo con los dos medios | 287.000 |
| 5 | Paga con tarjeta | Forro Samsung. Tarjeta por `30000`: rechaza. Deja el valor vacío y cobra | No se da cambio con tarjeta | 287.000 |
| 6 | Se arrepiente de un producto | Vidrio + cargador. Quitar cargador | Total baja a 12.000 | 299.000 |
| 7 | Vidrio con instalación | Vidrio + `SERV-I` | Total 17.000, IVA $ 1.915,97 | 316.000 |
| 8 | Descuento por combo | El cajero no ve el campo. Dueño: forro azul, descuento `3000`, motivo obligatorio | Total 22.000 | 338.000 |
| 9 | Doble clic con afán | Vidrio Samsung, doble clic en Cobrar | Una sola venta | 350.000 |
| 10 | Se llevó el forro equivocado | Dueño: en **Ventas**, devuelve el forro negro de la venta de 37.000. Cajero: vende forro Samsung | El cliente recibe 3.000 de diferencia | 347.000 |
| 11 | Garantía: cargador dañado | Dueño: devuelve el cargador por Transferencia y desmarca "vuelven al inventario" | No suma al inventario | 347.000 |
| 12 | Venta por error | Dueño: anula una venta de 12.000 | La venta sigue visible, como anulada | 335.000 |
| 13 | Pago al proveedor, entran monedas | Retiro `100000`, ingreso `20000` | Quedan con su motivo | 255.000 |
| 14 | Dos personas, último cable | Desactiva vender sin existencias. Ambos agregan el cable. Cobra el cajero y luego el dueño | Al segundo le dice que no hay; quita el cable y vuelve a activar la opción | 270.000 |
| 15 | Sube un precio con la venta abierta | Cajero: cargador en pantalla. Dueño: lo sube a 48.000. Cajero: Cobrar | Avisa, actualiza a 48.000 y deja cobrar | 318.000 |
| 16 | Se va el internet | Dueño: sube el cargador a 50.000. Cajero, sin red: cargador a 48.000, cierra y abre el navegador, vende un vidrio Samsung. Reconecta | Se sincroniza solo. La del cargador queda **Por revisar** | 378.000 |
| 17 | Llega mercancía y un producto nuevo | Dueño: entrada de 10 cables y crea "Soporte para carro" | El cajero lo encuentra al recargar | 378.000 |
| 18 | Cierre con faltante | Cajero, sin ventas pendientes: cuenta `376000`, datáfono `22000`, transferencia `39000` y cierra | Esperado 378.000, diferencia -2.000 | Cerrada |
| 19 | Pantalla vieja | En otra pestaña con la caja abierta antes del cierre, intenta cobrar | Avisa que la caja ya está cerrada | Cerrada |
| 20 | Conteo final | Revisa **Inventario** | Ver la tabla de abajo | Cerrada |
| 21 | Turno siguiente | Abre con `150000` y busca en **Ventas** el recibo de 89.000 | Se consulta y se imprime | 150.000 |

**Inventario final esperado:**

| Producto | Debe quedar |
|---|---|
| Forro iPhone 13 negro | 8 |
| Forro iPhone 13 azul | 4 |
| Forro Samsung A15 | 4 |
| Cargador 20W | 7 |
| Cable USB-C | 10 |
| Audífonos Negro | 3 |
| Vidrio iPhone 13 | 13 |
| Vidrio Samsung A15 | 10 |

## Lo que la prueba encontró

**Corregido:** cuando cambiaba un precio con una venta abierta, la pantalla se quedaba con el valor viejo y la venta no se podía cobrar sin rehacerla.

**Funciona, pero estorba en una tienda real.** Están ordenados por lo que más afectaría a esta tienda:

1. **Cuadrar Nequi y tarjeta:** resuelto el 2026-11-16. El cierre cuadra efectivo, datáfono y transferencias por separado.
2. **Ventas del día y ganancia:** resuelto el 2026-11-16 con **Resumen del día**. Los reportes de varios días siguen en la etapa 4.
3. **Devoluciones con el dueño ausente:** el cajero no puede devolver. Es más seguro, pero en una tienda con un solo empleado detiene un cambio de producto.
4. **Cambios de producto:** son dos pasos, devolución y venta nueva, y la diferencia se calcula a mano.
5. **Producto que no está creado:** el cajero no puede venderlo. Falta una forma de registrar un producto "varios". Un producto nuevo aparece en la caja solo al recargar o al empezar otra venta.
6. **Garantías:** no se guarda a quién se le vendió ni la fecha de vencimiento de la garantía. El cliente debe traer el recibo.
7. **Medios de pago:** Nequi y Daviplata entran como "Transferencia", sin separarlos.
8. **Productos sin código de barras:** con muchos modelos parecidos, buscar por nombre es más lento. No se probó con un cajero real.

## Qué no cubre esta prueba

Lector e impresora físicos, un cajero real con clientes esperando, varias horas de uso, varios equipos en una red real, y si la tienda está obligada a facturar electrónicamente.
