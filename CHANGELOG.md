# Cambios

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
