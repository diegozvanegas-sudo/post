# Decisiones

## 2026-11-01 — Colombia como primer país

- **Motivo:** decisión del dueño del proyecto.
- **Alternativas evaluadas:** México, Perú y Ecuador.
- **Consecuencias:** moneda COP e impuestos colombianos. Los requisitos de facturación electrónica de la DIAN están por confirmar antes de la etapa 3. Impuestos y moneda se mantienen como configuración para no cerrar otros países.

## 2026-11-01 — Tienda como primer piloto

- **Motivo:** el flujo de mostrador es la base del flujo de distribuidora.
- **Alternativas evaluadas:** empezar por distribuidora.
- **Consecuencias:** la distribuidora llega en la etapa 5. El modelo de datos no debe impedir pedidos, crédito ni despacho.

## 2026-11-01 — Venta sin internet desde el inicio

- **Motivo:** la caja no debe detenerse cuando falla la conexión.
- **Alternativas evaluadas:** preparar la arquitectura e implementar después; exigir conexión siempre.
- **Consecuencias:** más trabajo en la etapa 3. Se necesitan cola local, identificadores generados en el dispositivo, rangos de consecutivos por caja y revisión de existencias al sincronizar. Las existencias vistas sin conexión pueden estar desactualizadas.

## 2026-11-01 — Stack: PWA con Next.js, TypeScript y PostgreSQL

- **Motivo:** un solo lenguaje, un solo despliegue y uso en PC, tableta y celular. La seguridad a nivel de fila refuerza el aislamiento entre tenants.
- **Alternativas evaluadas:** ninguna en detalle; el dueño del proyecto aprobó la recomendación.
- **Consecuencias:** en un navegador, el acceso a periféricos como impresoras y cajones tiene límites que deben probarse con el hardware real del piloto.

## 2026-11-01 — SQL directo con `pg`, sin ORM

- **Motivo:** el aislamiento exige controlar cada transacción y sus políticas, que se expresan mejor en SQL.
- **Alternativas evaluadas:** Drizzle, que añade una capa sin resolver ese control.
- **Consecuencias:** las consultas se escriben a mano y siempre parametrizadas.

## 2026-11-01 — Sesiones y contraseñas propias, sin dependencias

- **Motivo:** cada cuenta pertenece a un negocio, y `node:crypto` ya ofrece scrypt.
- **Alternativas evaluadas:** bibliotecas de autenticación y proveedores externos.
- **Consecuencias:** somos responsables de mantener este código. Se reevaluará al necesitar recuperación de contraseñas por correo o inicio de sesión con terceros.

## 2026-11-01 — Entrada por código de negocio; subdominios después

- **Motivo:** funciona sin configurar DNS, en local y en producción.
- **Alternativas evaluadas:** subdominio por negocio desde el inicio.
- **Consecuencias:** cada caja debe guardar su dirección `/ingresar/<código>`. La sección 3 del superprompt prevé subdominios; quedan pendientes.

## 2026-11-01 — Desactivar `cacheComponents` y `partialPrefetching`

- **Motivo:** venían activos en la plantilla de Next.js. Casi todas las pantallas dependen de la sesión, así que no aportan y añaden complejidad.
- **Alternativas evaluadas:** mantenerlos y envolver cada pantalla en `Suspense`.
- **Consecuencias:** las pantallas con sesión se generan en cada petición, que es lo correcto para datos de un POS.

## 2026-11-01 — Fuentes del sistema, sin Google Fonts

- **Motivo:** no dependen de la red, algo acorde con la venta sin internet.
- **Alternativas evaluadas:** fuentes Geist de la plantilla.
- **Consecuencias:** el aspecto puede variar ligeramente según el dispositivo.

## 2026-11-01 — El precio de venta incluye el impuesto

- **Motivo:** es el valor que se exhibe y cobra en el mostrador.
- **Alternativas evaluadas:** guardar el precio sin impuesto y sumarlo al vender.
- **Consecuencias:** la etapa 3 debe desglosar la base y el impuesto a partir del precio. Hay que confirmar la regla de redondeo con un contador. Una distribuidora podría necesitar precios sin impuesto más adelante.

## 2026-11-01 — Todo producto vende mediante variantes

- **Motivo:** un solo modelo sirve para productos simples y con tallas o presentaciones.
- **Alternativas evaluadas:** productos simples y variables por separado, que duplica la lógica de ventas e inventario.
- **Consecuencias:** un producto simple tiene una variante oculta llamada Única.

## 2026-11-01 — Importación de todo o nada, y solo de productos nuevos

- **Motivo:** una importación parcial deja difícil saber qué entró. Repetir el archivo no debe duplicar datos.
- **Alternativas evaluadas:** importar las filas válidas e informar el resto; actualizar productos existentes.
- **Consecuencias:** un archivo con errores debe corregirse completo. Actualizar precios en bloque queda pendiente.

## 2026-11-01 — Rechazar valores como `1.500`

- **Motivo:** en Colombia `1.500` suele significar mil quinientos, mientras que un sistema puede leerlo como 1,5. Un error así dañaría precios sin que nadie lo note.
- **Alternativas evaluadas:** interpretar el punto como separador de miles, que falla con los archivos que usan punto decimal.
- **Consecuencias:** quien digita debe escribir `1500`. El mensaje de error lo explica.

## 2026-11-01 — Sin traslados entre bodegas en esta etapa

- **Motivo:** el piloto es una tienda con una sola bodega, y aún no hay pantalla para crear otras.
- **Alternativas evaluadas:** construirlos ahora.
- **Consecuencias:** se añadirán cuando se pueda crear más de una bodega.

## 2026-11-01 — Administrador de plataforma separado, con su propio rol de base de datos

- **Motivo:** crear negocios requiere un usuario por encima de todos, pero la web no debe tener una conexión que pueda leer cualquier negocio.
- **Alternativas evaluadas:** usar la conexión `pos_admin` desde la web, que expondría todos los negocios ante un fallo; ampliar el rol Administrador de cada negocio, que rompería el aislamiento.
- **Consecuencias:** hay una tercera conexión, `DATABASE_PLATAFORMA_URL`. Crear negocios pasa por la función `crear_negocio`. Dar soporte dentro de un negocio requerirá una función aparte y auditada.

## 2026-11-01 — Contraseña temporal para el dueño de un negocio nuevo

- **Motivo:** quien crea el negocio no debe conocer la contraseña definitiva del dueño.
- **Alternativas evaluadas:** enlace de activación por correo, que requiere un servicio de correo que aún no existe.
- **Consecuencias:** hay que entregar la contraseña por un medio seguro. Los negocios creados por terminal también la exigen, salvo los de `npm run demo`. Las cuentas existentes no cambian.

## 2026-11-01 — Etapa 3 genérica, con reglas fiscales provisionales

- **Motivo:** el dueño decidió avanzar sin esperar al contador y ajustar los detalles después.
- **Alternativas evaluadas:** esperar la respuesta del contador antes de construir la caja.
- **Consecuencias:** **provisional:** el recibo no es factura electrónica; el IVA se separa y se redondea por línea, la mitad hacia arriba; la numeración va por serie de caja y puede tener saltos, y un número se pierde si la venta en línea se rechaza. Hay que confirmar todo esto antes de operar con clientes reales. El cambio de reglas de cálculo se concentra en `calculo-venta.ts`.

## 2026-11-01 — Cálculo de la venta en un solo módulo, compartido por navegador y servidor

- **Motivo:** sin conexión el recibo se calcula en el navegador, y debe coincidir exactamente con lo que después registra el servidor.
- **Alternativas evaluadas:** calcular solo en PostgreSQL, que no existe sin conexión; usar una librería decimal, que es una dependencia innecesaria para estas operaciones.
- **Consecuencias:** se usa `BigInt` con enteros de centavos. El servidor recalcula siempre.

## 2026-11-01 — Una venta sin conexión se acepta y se revisa

- **Motivo:** el dinero ya se recibió y el cliente ya tiene su recibo. Rechazarla dejaría la caja sin explicar.
- **Alternativas evaluadas:** rechazarla al sincronizar, como se hace en línea.
- **Consecuencias:** un usuario con acceso técnico podría declarar una venta como `sin_conexion` para evitar un rechazo. Queda marcada para revisión y con su autor, pero la revisión es la barrera: no la impide.

## 2026-11-01 — Vender sin existencias viene permitido

- **Motivo:** una tienda que empieza rara vez tiene el inventario exacto, y la caja no debe detenerse.
- **Alternativas evaluadas:** rechazar por defecto.
- **Consecuencias:** las existencias pueden quedar negativas, y cada caso queda por revisar. Cada negocio puede cambiarlo.

## 2026-11-01 — Cierre de caja a ciegas

- **Motivo:** contar sin conocer el valor esperado hace útil la diferencia.
- **Alternativas evaluadas:** mostrar el esperado todo el tiempo.
- **Consecuencias:** quien cierra ve el resultado solo después de cerrar. Un cierre no se puede editar ni reabrir.

## 2026-11-01 — Abrir y cerrar caja requieren conexión

- **Motivo:** es lo más sencillo y evita dos turnos abiertos en una misma caja o un arqueo sin todas las ventas.
- **Alternativas evaluadas:** abrir turnos sin conexión, con conflictos que resolver al sincronizar.
- **Consecuencias:** si un día amanece sin internet y la caja está cerrada, no se puede vender desde el sistema. Es el límite a validar en el piloto.

## 2026-11-02 — Los pesos con coma y tres decimales son válidos en la caja

- **Motivo:** la regla que rechaza `1.500` también impedía vender 1,250 kg, incluso ventas ya cobradas sin conexión.
- **Alternativas evaluadas:** eliminar la regla, que reabriría el riesgo con los precios.
- **Consecuencias:** en cantidades de caja y devoluciones se acepta `1,250`, y `1.250` se sigue rechazando. Los ajustes de inventario y la importación conservan la regla anterior.

## 2026-11-02 — La plataforma puede restablecer la contraseña del dueño

- **Motivo:** si el dueño olvida su contraseña, nadie dentro del negocio puede recuperarla, y el negocio queda sin administración.
- **Alternativas evaluadas:** hacerlo por terminal, que no sirve una vez publicado; enlace por correo, que requiere un servicio de correo que aún no existe.
- **Consecuencias:** un administrador de plataforma podría usar la temporal para entrar a un negocio. Queda auditado y el dueño pierde el acceso con su contraseña, así que se nota. Cuando exista correo, conviene reemplazarlo por un enlace al dueño.

## 2026-11-02 — Reabrir una venta rechazada usa los precios actuales

- **Motivo:** una venta rechazada nunca se aplicó, así que registrarla de nuevo no la duplica, y el servidor exige el precio vigente cuando hay conexión.
- **Alternativas evaluadas:** descartarla, que perdería el rastro de un dinero ya recibido.
- **Consecuencias:** el total puede diferir de lo que el cliente pagó si el precio cambió. La original sigue guardada hasta que la nueva queda registrada. Reabrir no deja rastro en el servidor.

## 2026-11-02 — Puntos de miles al escribir dinero en pantalla

- **Motivo:** el dueño pidió ver los pesos como se usan en Colombia. `500000` es difícil de leer y de verificar al contar dinero.
- **Alternativas evaluadas:** mostrar el valor con puntos solo debajo del campo, que obliga a mirar dos lugares.
- **Consecuencias:** cambia en parte la decisión de rechazar `1.500`. En un campo de dinero, el punto es de miles y la persona ve el resultado mientras escribe. Un valor como `1500.50` se toma como decimal. El servidor recibe el valor exacto sin puntos y mantiene su regla, igual que los archivos CSV y las cantidades.

## 2026-11-16 — El cierre cuadra efectivo, tarjeta y transferencia por separado

- **Motivo:** las tiendas de los pilotos cobran mucho por Nequi y datáfono. Comparar solo el efectivo no prueba que la caja cuadre.
- **Alternativas evaluadas:** conteos opcionales, que permiten saltarse el cierre del datáfono. Separar Nequi y Daviplata de Transferencia, que cambia la venta y la venta sin internet; queda para después.
- **Consecuencias:** quien cierra escribe tres valores, aunque sean 0, y sigue sin ver lo esperado antes de cerrar. El medio **Otro** no se cuadra. Nequi y Daviplata se cuentan sumados.

## 2026-11-16 — Resumen del día solo para dueño y administrador

- **Motivo:** el resumen muestra lo vendido de todo el negocio y, con la ganancia, información de costos.
- **Alternativas evaluadas:** dárselo al cajero sin la ganancia.
- **Consecuencias:** permiso nuevo `reportes:ver_dia`. La ganancia solo aparece con `costos:ver`.

## 2026-11-16 — Ganancia provisional: venta sin IVA menos costo

- **Motivo:** el dueño quiere saber cuánto ganó en el día, y cada línea vendida ya guarda el costo del momento.
- **Alternativas evaluadas:** restar el costo del total con IVA, que mezcla el impuesto con la ganancia.
- **Consecuencias:** se supone que el costo del catálogo se escribe sin IVA. Las líneas sin costo se excluyen y se avisan. Es provisional hasta revisarlo con un contador, junto con el redondeo del IVA.

## 2026-11-16 — Varios es un producto con precio libre

- **Motivo:** el cajero no podía vender lo que no estaba creado, y crear productos durante la venta detiene la fila.
- **Alternativas evaluadas:** una línea suelta sin producto, que rompe el vínculo con el catálogo y con los impuestos.
- **Consecuencias:** "precio libre" es una propiedad de cualquier producto, y Varios viene creado. Funciona sin internet. El negocio decide si la descripción es obligatoria y desde qué valor se revisa. Sin costo, no cuenta en la ganancia.

## 2026-11-16 — El cajero puede devolver si el dueño lo activa

- **Motivo:** en una tienda con un solo empleado, un cambio de producto se detenía hasta que llegara el dueño.
- **Alternativas evaluadas:** una clave del dueño en la caja, que obliga a dársela al cajero o a estar presente.
- **Consecuencias:** viene apagado. El dueño fija plazo, valor máximo y si cada devolución queda por revisar. Anular sigue siendo solo de dueño y administrador. El plazo se cuenta en días de Colombia sobre la fecha de la venta.

## 2026-11-16 — El cambio es una devolución y una venta en una sola transacción

- **Motivo:** el cajero calculaba la diferencia a mano y hacía dos operaciones, con riesgo de dejar una sin la otra.
- **Alternativas evaluadas:** una nota de crédito que el cliente usa después, que pide guardar saldos por cliente.
- **Consecuencias:** el saldo a favor viaja con un medio interno que se compensa solo y no se cuenta en el cierre. La diferencia a favor del cliente sale en efectivo, y el negocio puede prohibirla. Requiere conexión. Los cambios usan los permisos y límites de las devoluciones.

## 2026-11-16 — Medios de pago y cierre a ciegas por negocio

- **Motivo:** no todas las tiendas tienen datáfono o reciben transferencias, y pedir contar un medio que no usan confunde.
- **Alternativas evaluadas:** dejar los cuatro medios fijos y aceptar 0 en los que no se usan.
- **Consecuencias:** el efectivo no se puede apagar. El cierre cuenta también **Otro**, que antes no se cuadraba. Apagar un medio no cambia las ventas pasadas. El cierre a ciegas sigue siendo lo recomendado y viene activado.

## 2026-11-16 — El cajero puede descontar si el dueño lo activa

- **Motivo:** en mostrador es común redondear o dar un descuento al cliente frecuente, y esperar al dueño detiene la venta.
- **Alternativas evaluadas:** un tope en pesos, que no escala con el valor de la venta.
- **Consecuencias:** viene apagado. El tope es un porcentaje del valor antes de descuentos. Sin conexión, un descuento mayor se acepta y queda por revisar, porque ya se cobró. El motivo puede dejar de ser obligatorio.

## 2026-11-16 — Cada negocio tiene su zona horaria

- **Motivo:** el día del resumen y el plazo de devoluciones dependían de una zona fija, y varias pantallas mostraban la hora del servidor, que en producción suele estar en UTC: cinco horas de diferencia en Colombia.
- **Alternativas evaluadas:** fijar el servidor en hora de Colombia, que no sirve para negocios en otro país y es fácil de olvidar al desplegar.
- **Consecuencias:** viene en `America/Bogota`. Cambiarla cambia qué ventas caen en cada día del resumen, no las ventas.

## 2026-11-16 — Los usuarios nuevos cambian la contraseña inicial

- **Motivo:** quien crea la cuenta conoce la contraseña inicial. Hasta ahora solo se obligaba al dueño de un negocio nuevo y a quien se le restablecía.
- **Alternativas evaluadas:** enviar una invitación por correo, que requiere un servicio de correo que aún no existe.
- **Consecuencias:** viene activado. Solo el dueño puede desactivarlo, por ejemplo en una tienda donde él mismo usa la cuenta del cajero. No cambia las cuentas que ya existen.

## 2026-11-16 — Política de contenido con scripts en línea permitidos

- **Motivo:** cerrar lo más común, como mostrar la app dentro de otro sitio o cargar recursos de terceros, sin romper el arranque de Next.js ni la marca de cada negocio.
- **Alternativas evaluadas:** un nonce por petición, que es más estricto pero obliga a renderizar todo en el servidor y complica la copia sin conexión de `/caja`.
- **Consecuencias:** la política ya protege contra marcos y orígenes ajenos. Un nonce queda pendiente antes de producción.

## 2026-12-03 — Límite de ingreso por dirección IP, configurado por servidor y no por negocio

- **Motivo:** el límite por cuenta permite bloquear a alguien a propósito conociendo su correo, y no frena a quien prueba muchas cuentas o negocios desde un mismo equipo.
- **Alternativas evaluadas:** configurarlo por negocio, como las demás reglas. No sirve: una misma IP prueba contra todos los negocios, y quien ataca ni siquiera necesita un negocio que exista.
- **Consecuencias:** 20 fallos en 15 minutos por IP, para negocios y plataforma, ajustables con `POS_MAX_FALLOS_IP` y `POS_VENTANA_IP_MINUTOS`. La IP es la última entrada de `x-forwarded-for` (o de `POS_CABECERA_IP`). Solo es confiable detrás de un proxy: sin él, el navegador escribe esa cabecera. Sin IP no se aplica. Se guarda su hash y se borra al día siguiente.

## 2026-12-03 — Doble factor de plataforma con TOTP y sin dependencias

- **Motivo:** la cuenta de plataforma controla el acceso a todos los negocios y puede restablecer la contraseña de cualquier dueño.
- **Alternativas evaluadas:** una librería con código QR, que es más cómoda pero suma una dependencia que hay que mantener; y códigos por correo o SMS, que requieren un servicio que no existe.
- **Consecuencias:** la clave se escribe a mano en la app o se abre con un enlace `otpauth://` desde el mismo celular. No hay QR. Es obligatorio para todo administrador de plataforma, sin opción de apagarlo: no es una regla de un negocio sino de la cuenta que los controla a todos.

## 2026-12-03 — Las líneas por peso se redondean hacia abajo a $ 50 (provisional)

- **Motivo:** 0,333 kg a $ 18.900 cuestan $ 6.293,70. En Colombia no circulan monedas de centavos ni menores de $ 50: ese cambio no se puede entregar, y el cierre esperaría centavos que nadie puede contar.
- **Alternativas evaluadas:** redondear solo el pago en efectivo y guardar la diferencia aparte. Es más preciso para la contabilidad, pero toca cobros, devoluciones, cambios, cierres y el resumen.
- **Consecuencias:**
  - Solo se redondean las líneas con cantidad fraccionada (0,750 kg, 1,5 m). Las cantidades enteras conservan su precio exacto.
  - El valor baja al múltiplo, a favor del cliente, y el IVA se separa del valor ya redondeado. Si quedaría en cero, no se redondea.
  - Las devoluciones parciales de esas líneas van al múltiplo más cercano, y la última completa exactamente lo vendido.
  - Cada venta guarda su múltiplo. En línea, una caja con otro múltiplo se rechaza; sin conexión, se respeta y queda por revisar.
  - Viene en $ 50 para todos los negocios, también los existentes. Las ventas anteriores no cambian.
  - **Debe confirmarlo un contador.**

