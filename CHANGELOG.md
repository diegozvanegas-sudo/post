# Cambios

## 2026-12-03 — Pantalla de cajas

**Añadido**

- **Administrar cajas** (`/configuracion/cajas`), para dueño y administrador: agregar, renombrar, desactivar y activar cajas, en celular y en PC. Cada caja nueva recibe la siguiente serie (C2, C3…), que no cambia. No se desactiva una caja con turno abierto ni la última activa. Queda en la auditoría. Sin migración.

**Cambiado**

- Abrir un turno bloquea la caja mientras lo hace, para que no se abra uno en una caja que se está desactivando.
- `test:minimercado` crea la Caja 2 desde la pantalla: 17 casos y 50 comprobaciones.

## 2026-12-03 — Redondeo de los productos por peso

**Cambiado**

- Las líneas con cantidad fraccionada, como 0,333 kg, bajan su valor al múltiplo de $ 50, a favor del cliente: $ 6.293,70 pasa a $ 6.250. Las cantidades enteras no cambian. El dueño lo elige en **Configurar ventas**: a $ 50, a $ 100, al peso o sin redondeo. Las devoluciones parciales de esas líneas también van en múltiplos. Migración `0017_redondeo_fraccion.sql`: ejecuta `npm run db:migrar`.
- Si el dueño cambia el redondeo con una venta en pantalla, la caja avisa y recalcula antes de cobrar. Una venta hecha sin conexión con el valor viejo se acepta y queda por revisar.
- El dinero con centavos se muestra con dos cifras: $ 6.293,70, no $ 6.293,7.
- El recibo dice la unidad de los productos por peso ("0,75 kg × $ 18.900/kg") y la fecha cabe en una línea en papel de 80 mm.
- `test:minimercado` recalculado con el redondeo: 16 casos y 44 comprobaciones.

## 2026-12-03 — Día real de un minimercado

**Añadido**

- `npm run test:minimercado`: recorre en Chrome un día con dos cajas a la vez, productos por peso, IVA de 0 %, 5 % y 19 %, corte de internet, devolución por peso, anulación, dos cierres y el resumen. También captura el recibo en pantalla, en modo de impresión y en PDF de 80 mm.
- Los hallazgos, sin corregir todavía, están en `docs/CASOS_REALES.md`: centavos en efectivo, dinero mostrado sin el cero final y la unidad que falta en el recibo.

## 2026-12-03 — Doble factor para los administradores de plataforma

**Añadido**

- `/plataforma` pide, además de la contraseña, un código de 6 dígitos de una app de autenticación. La primera vez se activa y entrega 10 códigos de respaldo. No usa dependencias nuevas.
- `npm run plataforma:restablecer-doble-factor -- correo` para quien perdió el celular.
- Variable de entorno `POS_CLAVE_DOBLE_FACTOR`, obligatoria en producción. Migración `0016_doble_factor_plataforma.sql`: ejecuta `npm run db:migrar`.

**Cambiado**

- Las sesiones de plataforma abiertas antes de esta versión deben verificarse con el código.

## 2026-12-03 — Límite de ingreso por dirección IP

**Añadido**

- Tras 20 fallos en 15 minutos desde una IP, esa IP no puede entrar a ningún negocio ni a la plataforma durante el resto de la ventana. Se configura con `POS_MAX_FALLOS_IP`, `POS_VENTANA_IP_MINUTOS`, `POS_CABECERA_IP` y `POS_LIMITE_IP`. Migración `0015_intentos_ip.sql`: ejecuta `npm run db:migrar`.

## 2026-12-03 — Borrado de sesiones vencidas

**Añadido**

- Las sesiones vencidas de todos los negocios y de la plataforma se borran al iniciar sesión, como máximo una vez por hora, y con `npm run sesiones:limpiar`. Migración `0014_limpieza_sesiones.sql`: ejecuta `npm run db:migrar`.

## 2026-12-03 — Ajuste de inventario con el filtro de existencias bajas

**Corregido**

- En **Inventario → Solo existencias bajas**, si un ajuste sacaba al producto de las bajas, el formulario y su mensaje desaparecían. Ahora siguen a la vista y la lista sigue filtrada.

## 2026-11-16 — Recorrido de las etapas 1 y 2 en el repositorio

**Añadido**

- `npm run test:etapas`: recorre en Chrome la entrada, la marca, los usuarios, el aislamiento entre negocios, la importación, los productos, el inventario y la administración de plataforma. Antes eran scripts temporales.

## 2026-11-16 — Encabezados de seguridad

**Añadido**

- Política de contenido, `nosniff`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` y, en producción, `Strict-Transport-Security`. Next.js ya no envía `X-Powered-By`.

## 2026-11-16 — Cambio de la contraseña inicial

**Añadido**

- Los usuarios nuevos deben cambiar la contraseña inicial al primer ingreso. El dueño puede desactivarlo en **Usuarios → Ajustes de usuarios**. Migración `0013_contrasena_inicial.sql`: ejecuta `npm run db:migrar`.

## 2026-11-16 — Pesos con coma y verificación de la venta en mostrador

**Cambiado**

- Los ajustes de inventario, el stock mínimo y la importación aceptan pesos como `1,250`, igual que la caja.
- Las acciones de caja, turnos, devoluciones y configuración de ventas rechazan la operación si el negocio no tiene activa la venta en mostrador. Antes solo lo exigían las pantallas y las rutas `/api/caja`.

## 2026-11-16 — Zona horaria por negocio

**Añadido**

- En **Configurar ventas**: la zona horaria del negocio. Migración `0012_zona_horaria.sql`: ejecuta `npm run db:migrar`.

**Corregido**

- Listados de ventas, turnos, devoluciones y el recibo de una venta mostraban la hora del servidor. En un servidor en UTC salían con cinco horas de diferencia. Ahora usan la zona del negocio.

## 2026-11-16 — Descuentos configurables

**Añadido**

- En **Configurar ventas**: permitir que el cajero descuente, con un porcentaje máximo, y decidir si el motivo es obligatorio. Migración `0011_descuentos.sql`: ejecuta `npm run db:migrar`.

## 2026-11-16 — Medios de pago y cierre configurables

**Añadido**

- En **Configurar ventas**: qué medios de pago recibe el negocio y si el cierre es a ciegas. Migración `0010_medios_y_cierre.sql`: ejecuta `npm run db:migrar`.
- Sin cierre a ciegas, la pantalla de turnos muestra lo esperado de cada caja abierta.

**Cambiado**

- El cierre cuenta cada medio activo, también **Otro**. El historial muestra la diferencia de cada medio.
- La caja y los formularios de devolución solo ofrecen los medios activos.

## 2026-11-16 — Cambio de producto en un solo paso

**Añadido**

- **Cambiar productos** en cada venta: la caja devuelve lo que trae el cliente, cobra o entrega la diferencia y registra todo junto. Migración `0009_cambios.sql`: ejecuta `npm run db:migrar`.
- En **Configurar ventas**: permitir cambios y decidir si la diferencia a favor del cliente se entrega en efectivo.
- El recibo y la venta muestran de qué venta viene un cambio.

**Corregido durante la construcción**

- Una prueba encontró que el saldo a favor podía salir como efectivo aunque el cliente pagara de más con tarjeta. Ahora solo sale cuando supera lo nuevo.

## 2026-11-16 — Devoluciones con el dueño ausente

**Añadido**

- En **Configurar ventas**: permitir que el cajero devuelva, con plazo en días, valor máximo y revisión de cada devolución. Migración `0008_devoluciones_cajero.sql`: ejecuta `npm run db:migrar`.
- La venta muestra al cajero su plazo y su valor máximo.

**Cambiado**

- La configuración de ventas solo cambia los ajustes que recibe.

## 2026-11-16 — Varios y precio libre

**Añadido**

- Producto **Varios** en cada negocio: el cajero escribe el precio y qué vendió, también sin internet. Migración `0007_precio_libre.sql`: ejecuta `npm run db:migrar`.
- Casilla **Precio libre en la caja** en cualquier producto.
- En **Configurar ventas**: exigir la descripción y revisar las ventas de precio libre por encima de un valor.
- El resumen del día muestra lo vendido con precio libre.

## 2026-11-16 — Cierre por medio de pago y resumen del día

**Añadido**

- El cierre de caja pide efectivo, total del datáfono y total de transferencias, y muestra esperado, contado y diferencia de cada uno. Migración `0006_conteos_cierre.sql`: ejecuta `npm run db:migrar`.
- El historial de cierres muestra la diferencia de tarjeta y transferencia.
- **Resumen del día** en `/ventas/resumen`, para dueño y administrador: ventas, devoluciones, neto, dinero por medio de pago, cierres y ganancia. Permiso nuevo `reportes:ver_dia`.

**Cambiado**

- Cerrar la caja exige los tres conteos, aunque sean 0.
- En el día de la tienda de accesorios, la pantalla vieja puede mostrar la caja cerrada en vez del aviso al cobrar. La prueba acepta los dos, porque ninguno deja vender.

**Seguridad**

- Next.js y `eslint-config-next` pasan de 16.4.3 a 16.4.6 por el aviso GHSA-mfr8-8qww-v76h, de severidad moderada. La app no usa `use cache` ni `unstable_cache`, así que no estaba expuesta.

**Provisional**

- La ganancia supone que el costo del catálogo es sin IVA.

## 2026-11-02 — Preparación del piloto

**Añadido**

- Restablecer contraseñas desde **Usuarios**, y la del dueño desde `/plataforma`. Migración `0005_restablecer_contrasena.sql`: ejecuta `npm run db:migrar`.
- Existencias visibles en la caja.
- **Reintentar** y **Reabrir** para las ventas que el servidor no aceptó.
- Puntos de miles al escribir dinero en pantalla: precio, costo, caja, pagos y descuentos.
- Casos reales de una tienda de accesorios con `npm run test:casos`, y propuesta de plan comercial.
- Guía del piloto en `docs/PILOTO.md`, y plan de publicación y respaldos en `docs/DESPLIEGUE.md`.

**Corregido en la preparación del piloto**

- Si cambiaba un precio con una venta abierta, la caja se quedaba con el valor viejo y no se podía cobrar sin rehacerla.

## 2026-11-02 — Etapa 3: venta en mostrador y caja

**Añadido**

- Caja en `/caja`: lector de códigos, varios medios de pago, cambio, descuentos con motivo y recibo imprimible.
- Venta sin internet: cola local, numeración por rangos, sincronización sin duplicados y archivo de instalación como PWA, sin probar la instalación.
- Turnos: apertura, retiros, ingresos y cierre a ciegas con diferencia.
- Ventas: consulta, anulación, devolución parcial y revisión de ventas señaladas.
- Configuración para permitir o no vender sin existencias.
- Migración `0004_ventas_caja.sql`: ejecuta `npm run db:migrar`.
- Recorrido de la caja con `npm run test:navegador`, y la dependencia de desarrollo `playwright-core`.

**Provisional**

- El recibo no es factura electrónica. El IVA por línea y la numeración están por confirmar con un contador.

**Corregido durante la revisión**

- Una devolución parcial de una línea muy barata podía fallar por centavos negativos.
- No se podían vender pesos como 1,250 kg, y una venta así hecha sin conexión quedaba rechazada.
- Quien cerraba la caja no veía el resultado del cierre.
- Una venta rechazada podía volver a enviarse por la sincronización en segundo plano.
- Una venta y una devolución simultáneas podían trabarse entre sí.
- Una pestaña vieja podía subir su cola con la sesión de otra persona.

## 2026-11-01 — Administración de plataforma

**Añadido**

- Pantallas en `/plataforma` para crear, buscar, activar y desactivar negocios.
- Administradores de plataforma, creados por terminal con `plataforma:crear-admin`.
- Rol de base de datos `pos_plataforma` y variable `DATABASE_PLATAFORMA_URL`.
- Contraseña temporal con cambio obligatorio para el dueño de un negocio nuevo.

**Cambiado**

- Crear un negocio ahora pasa por la función `crear_negocio`. La migración `0003_plataforma.sql` es necesaria: ejecuta `npm run db:migrar`.

## 2026-11-01 — Etapa 2: catálogo e inventario

**Añadido**

- Productos, variantes, categorías e impuestos, con IVA 19%, IVA 5% y Sin IVA como valores iniciales.
- Búsqueda por nombre, SKU y código de barras.
- Importación por CSV, con plantilla, revisión previa y aplicación todo o nada.
- Inventario por movimientos, con ajustes, historial y existencias bajas.
- Permisos de catálogo, costos e inventario.

**Cambiado**

- El proyecto usa módulos ESM (`"type": "module"`).

## 2026-11-01 — Etapa 1: base multi-tenant

**Añadido**

- Base de datos con aislamiento por negocio a nivel de fila y auditoría de solo agregar.
- Entrada con la marca del negocio, sesiones y bloqueo por intentos fallidos.
- Roles y permisos: dueño, administrador, cajero, bodeguero y vendedor.
- Pantallas de panel, marca y usuarios.
- Comandos para migrar, crear negocios y generar datos de prueba.
- Pruebas automatizadas y documentación.

## 2026-11-01 — Etapa 0: definición

**Añadido**

- `SUPERPROMPT.md`, decisiones iniciales y esqueleto de Next.js.
