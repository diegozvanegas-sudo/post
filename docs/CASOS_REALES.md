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
3. **Devoluciones con el dueño ausente:** resuelto el 2026-11-16. El dueño puede permitirlas, con plazo, valor máximo y revisión.
4. **Cambios de producto:** resuelto el 2026-11-16. Un solo paso desde la venta, con la diferencia calculada.
5. **Producto que no está creado:** resuelto el 2026-11-16 con **Varios** y el precio libre. Un producto nuevo aparece en la caja solo al recargar o al empezar otra venta.
6. **Garantías:** no se guarda a quién se le vendió ni la fecha de vencimiento de la garantía. El cliente debe traer el recibo.
7. **Medios de pago:** Nequi y Daviplata entran como "Transferencia", sin separarlos.
8. **Productos sin código de barras:** con muchos modelos parecidos, buscar por nombre es más lento. No se probó con un cajero real.

## Qué no cubre esta prueba

Lector e impresora físicos, un cajero real con clientes esperando, varias horas de uso, varios equipos en una red real, y si la tienda está obligada a facturar electrónicamente.

---

# Casos reales: un día en un minimercado de barrio

Se ejecuta con `npm run build` y luego `npm run test:minimercado`, sobre una base temporal. Es un minimercado con dos cajas abiertas al mismo tiempo, productos por peso, tres tarifas de IVA (0 %, 5 % y 19 %) y un corte de internet. Cada valor esperado se calculó a mano, en centavos, con el redondeo por defecto: las líneas por peso bajan al múltiplo de $ 50.

**Resultado (2026-12-03):** 15 casos y 38 comprobaciones sin fallos, en Chrome. Fue con datos de prueba, no en una tienda real. Luis trabaja con la pantalla de un celular (390 px).

## Antes de empezar

- Catálogo: queso campesino ($ 18.900/kg, sin IVA), tomate ($ 4.000/kg, sin IVA), arroz ($ 2.900, IVA 5 %), gaseosa ($ 2.500, IVA 19 %), pan tajado ($ 6.200, IVA 19 %), huevos ($ 16.500, sin IVA) y leche ($ 4.300, IVA 5 %).
- Ana abre la **Caja 1** con $ 100.000 y Luis la **Caja 2** con $ 50.000. La dueña crea la Caja 2 desde **Administrar cajas**, en su celular.

## Los casos

| # | Situación | Esperado |
|---|---|---|
| 0 | La dueña crea la Caja 2 y una de prueba que desactiva, en 375 px | Series C2 y C3; un nombre repetido se rechaza; la caja desactivada no aparece para abrir turno |
| 1 | Abren las dos cajas al tiempo | Dos turnos abiertos. La caja cabe en 390 px. La Caja 2 no se puede desactivar con el turno abierto |
| 2 | 0,750 kg de queso y dos gaseosas por código de barras, con billete de $ 20.000 | $ 14.175 baja a $ 14.150; total $ 19.150, cambio $ 850, IVA $ 798,32. El recibo dice "0,75 kg × $ 18.900/kg" |
| 3 | 1,235 kg de tomate y 3 arroces; $ 10.000 en efectivo y $ 3.640 por transferencia | $ 4.940 baja a $ 4.900; total $ 13.600 con $ 3.600 por transferencia, IVA del 5 % $ 414,29 |
| 4 | 0,333 kg de queso, con $ 6.300 | $ 6.293,70 baja a $ 6.250, cambio $ 50 |
| 5 | Luis: pan buscado por nombre y huevos, con tarjeta | $ 22.700 por datáfono |
| 6 | Doble clic en Cobrar | Una sola venta |
| 7 | Las dos cajas cobran en el mismo instante | Dos ventas, cada una con la serie de su caja (C1 y C2) |
| 8 | Se va el internet después de agregar el tomate; se cobran dos ventas sin conexión | Recibos C1-4 y C1-5; al volver, suben exactamente 2 ventas y conservan su número |
| 9 | Devolución de 0,250 kg del queso del caso 2 | 0,250 de 0,750 kg vendidos en $ 14.150 son $ 4.716,67: se devuelven $ 4.700, el múltiplo más cercano, de la Caja 1 |
| 10 | Bolsa de hielo como **Varios** | $ 3.000, y el recibo dice qué se vendió |
| 10b | Con 0,333 kg de queso en pantalla, la dueña cambia el redondeo a $ 100 | La caja no cobra con el valor viejo: avisa, recalcula a $ 6.200 y cobra. La configuración cabe en 375 px |
| 11 | La dueña anula la leche del caso 6 | $ 4.300 salen de la Caja 2 y la leche vuelve al inventario |
| 12 | Cierre de la Caja 1 con $ 1.000 de más | Esperado $ 149.800, sin centavos; solo se señala el sobrante |
| 13 | Cierre de la Caja 2 con $ 500 de menos | Esperado $ 52.500; solo se señala el faltante |
| 14 | Resumen del día | Vendido $ 87.600, devuelto $ 9.000, neto $ 78.600 |
| 15 | Existencias al final | Queso 3,834 kg, tomate 18,265 kg, arroz 36, gaseosa 19, pan 9, huevos 5 y leche 12 |

## Lo que la prueba encontró

Los hallazgos 1 a 5 quedaron resueltos el 2026-12-03 (ver el [CHANGELOG](../CHANGELOG.md)). La regla de redondeo es provisional hasta que la confirme el contador.

1. **Resuelto. Centavos en efectivo.** Un peso como 0,333 kg deja totales con centavos ($ 6.293,70). En Colombia no circulan monedas de centavos, así que el cajero no puede entregar $ 6,30, y el cierre espera centavos que nadie puede contar. Opciones: redondear el total en efectivo a los $ 50 o $ 100 más cercanos, o redondear el valor de cada línea por peso al peso entero. Conviene decidirlo con el contador. *Se decidió redondear hacia abajo cada línea por peso, por defecto a $ 50, configurable por negocio. Ver [DECISIONES.md](DECISIONES.md).*
2. **Resuelto. Los centavos se muestran sin el cero final:** $ 6.293,7 en lugar de $ 6.293,70, en la caja, el recibo, el cierre y el resumen. Es a propósito en el código, pero en un recibo se lee como un error. *Ahora se muestran con dos cifras.*
3. **Resuelto. El recibo no dice la unidad:** muestra "0,75 × $ 18.900" en lugar de "0,75 kg × $ 18.900/kg". En la pantalla de la caja sí aparece "/ kg". *Ahora el recibo la muestra.*
4. **Resuelto. La hora del recibo se parte en dos líneas** en papel angosto ("12:58:27" y "p. m." abajo). *Ahora cabe en una línea en 80 mm.*
5. **Resuelto. Crear una segunda caja** todavía requiere tocar la base. *Ahora se hace en **Administrar cajas** (2026-12-03).*

Funcionó como se esperaba: el cálculo por peso con tres decimales, el IVA por tarifa y por línea, el pago mixto, la tarjeta, el doble clic, las dos cajas a la vez, la venta sin internet sin duplicados, la devolución parcial por peso, la anulación en la caja correcta, los dos cierres y el resumen.

