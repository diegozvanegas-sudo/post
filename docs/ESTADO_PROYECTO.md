# Estado del proyecto

**Actualizado:** 2026-11-16

**Etapa actual:** 3 construida y probada. Falta el criterio de cierre: que una tienda piloto opere un día completo y su caja cuadre.

## Qué funciona (verificado, ver [PRUEBAS.md](PRUEBAS.md))

- Creación de negocios por terminal, con sucursal, bodega y caja automáticas.
- Entrada y salida con la marca de cada negocio, y bloqueo tras intentos fallidos.
- Aislamiento de datos entre negocios en la base de datos.
- Roles y permisos en el servidor.
- Marca por negocio: colores, tema, tipografía, logo por enlace y textos del recibo.
- Usuarios: crear, activar y desactivar.
- Auditoría de acciones sensibles, sin pantalla de consulta.
- Productos, variantes, categorías e impuestos, con búsqueda por nombre, SKU o código de barras.
- Importación de catálogo por CSV, con revisión previa y aplicación todo o nada.
- Inventario por movimientos: ajustes con motivo, historial y existencias bajas.
- Costos visibles solo para dueño y administrador.
- Administración de plataforma en `/plataforma`: crear, buscar, activar y desactivar negocios, y restablecer la contraseña del dueño.
- Restablecer contraseñas de usuarios desde **Usuarios**.
- Cambio obligatorio de la contraseña temporal del dueño.
- Caja en `/caja`: lector de códigos, varios medios de pago, cambio, descuentos con motivo y recibo imprimible.
- Venta sin internet: cola local, recibo con rangos de numeración por dispositivo y sincronización sin duplicados.
- Turnos en `/caja/turno`: apertura, retiros, ingresos y cierre a ciegas que cuadra efectivo, datáfono y transferencias por separado.
- Resumen del día en `/ventas/resumen` para dueño y administrador: ventas, devoluciones, neto, dinero por medio, cierres y ganancia.
- Ventas en `/ventas`: consulta, anulación, devolución parcial y revisión de ventas marcadas.
- Producto **Varios** y precio libre en cualquier producto, con descripción obligatoria y tope de revisión configurables.
- Devoluciones del cajero cuando el dueño lo activa, con plazo, valor máximo y revisión configurables.
- Cambio de producto en un solo paso desde la venta, con la diferencia cobrada o entregada en efectivo.
- Configuración de ventas en `/configuracion/ventas`: medios de pago, cierre a ciegas, descuentos, existencias, precio libre, devoluciones del cajero y cambios.

## Entorno

- Node 24.7.0, npm 11.6.0, Docker 28.4.0 y PostgreSQL 17 en Docker.
- La base usa el puerto local 55432 porque el 5432 está ocupado en este equipo.
- Git está en uso, sin repositorio remoto. Los commits y pushes requieren autorización.

## Pendiente

**Decisiones del dueño**

1. Confirmar con un contador los requisitos de facturación electrónica en Colombia. La etapa 3 se hizo genérica por decisión del dueño: el recibo no es factura electrónica, el IVA se redondea por línea y la numeración puede tener saltos. Son provisionales.
2. Confirmar con el contador si el costo del catálogo se escribe sin IVA. La ganancia del resumen lo supone.
3. Definir el modelo comercial. Hay una propuesta sin aprobar en [PLAN_COMERCIAL.md](PLAN_COMERCIAL.md).

**Límites de la etapa 3**

- Abrir y cerrar caja requiere conexión.
- Las ventas pendientes de un usuario solo suben cuando ese usuario vuelve a entrar en ese dispositivo.
- Sin conexión, quien ya tenía la caja guardada puede seguir usándola aunque su sesión venza, hasta que vuelva la conexión.
- Las existencias de la caja no incluyen, sin conexión, lo vendido desde la última actualización.
- Un número de recibo se pierde si la venta en línea se rechaza.
- El service worker solo se activa en producción (`npm run build` y `npm start`), no con `npm run dev`.
- Sin pruebas con lector de códigos ni impresora físicos. La impresión se revisó en el modo de impresión de Chrome y en PDF de 80 mm.
- Los ajustes de inventario y la importación siguen sin aceptar pesos como `1,250`.
- Nequi y Daviplata se registran y se cuadran juntos como Transferencia. El medio Otro no se cuadra en el cierre.
- El resumen usa siempre la hora de Colombia.
- El cambio de producto requiere conexión.
- Las acciones de caja no verifican la función `venta_mostrador`, solo las pantallas y las rutas `/api/caja`. No es un riesgo entre negocios, porque los datos siguen aislados.

**Deuda conocida**

- Cambiar roles.
- Pantallas para crear sucursales, bodegas y cajas, ajustar funciones y consultar la auditoría.
- Subdominios por negocio y carga de logos.
- Pruebas de interfaz automatizadas en el repositorio: la de la caja ya está. Faltan las de las etapas 1 y 2 y plataforma.
- Traslados entre bodegas y actualización de productos por importación.
- Fotos de productos.
- Doble factor y restablecimiento de contraseña para administradores de plataforma.
- Pantalla para consultar la auditoría de plataforma.
- Los puntos de "Pendiente antes de producción" en [SEGURIDAD.md](SEGURIDAD.md).

**Lo que falta para una tienda real, según [CASOS_REALES.md](CASOS_REALES.md)**


## Problemas conocidos

- En este equipo, `npm install` sobre un lockfile existente borra del `package-lock.json` los componentes nativos opcionales (error npm/cli#4828), y `npm test` deja de funcionar. Después de agregar una dependencia, revisa que el diff del lockfile solo tenga lo nuevo. Para instalar, usa `npm ci`.
- `npm audit` reporta avisos de severidad moderada solo en dependencias de desarrollo; las de producción tienen 0 desde que Next.js pasó a 16.4.6 (2026-11-16).
- En Windows, `npm test` desde `c:\` en minúscula falla con "Vitest failed to find the runner" sin correr pruebas. Desde `C:\` funciona.

## Próximo paso

Hacer el piloto de un día siguiendo [PILOTO.md](PILOTO.md), y confirmar con un contador las reglas provisionales. Publicar según [DESPLIEGUE.md](DESPLIEGUE.md) solo si va a vender más de un equipo.

Última verificación (2026-11-16): 225 de 225 pruebas automatizadas, tipos y lint sin errores, compilación correcta, 59 de 59 comprobaciones de la caja en Chrome y 52 de 52 en el día de la tienda de accesorios. Las etapas 1 y 2 en Chrome no se repiten desde el 2026-11-02. El recorrido completo de plataforma no se repite desde el 2026-11-01. Respaldo y restauración probados en la base local. El recorrido de la caja corre desde el repositorio con `npm run test:navegador`.
