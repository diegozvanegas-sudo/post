# Pruebas

## Cómo ejecutarlas

Con Docker abierto y la base encendida (`npm run db:subir`):

```powershell
npm test
npm run typecheck
npm run lint
npm run build
npm run test:navegador
npm run test:casos
```

`npm test` borra y vuelve a crear la base `pos_test`, y se niega a correr sobre otra base. No toca los datos de `pos`.

## Últimos resultados (2026-11-02)

| Verificación | Resultado |
|---|---|
| `npm test` | 178 de 178 superadas |
| `npm run typecheck` | Sin errores |
| `npm run lint` | Sin errores ni advertencias |
| `npm run build` | Compila |
| Recorrido en Chrome real, sin ventana: etapa 1 | Sin fallos, con los puntos de miles |
| Recorrido en Chrome real, sin ventana: etapa 2 | Sin fallos, con los puntos de miles. Se cambió la comprobación que esperaba rechazar `1.500` en el formulario |
| Recorrido en Chrome real, sin ventana: plataforma | 28 de 28 el 2026-11-01; no repetido tras la etapa 3 |
| Recorrido en Chrome real, sin ventana: caja | 60 de 60 comprobaciones superadas |
| Etapas 1 y 2 y plataforma en Chrome real, sin ventana | 58 de 58 comprobaciones superadas, cuatro veces seguidas |
| Día completo de una tienda de accesorios en Chrome real, sin ventana | 24 casos y 52 comprobaciones superadas, con 3.000 referencias. Ver [CASOS_REALES.md](CASOS_REALES.md) |
| Respaldo y restauración en base temporal, con la base local | Mismos conteos y políticas |

## Pruebas automatizadas

| Archivo | Qué cubre |
|---|---|
| [tests/aislamiento.test.ts](../tests/aislamiento.test.ts) | Rol sin privilegios, políticas en toda tabla con `tenant_id`, lectura, escritura y referencias entre negocios, auditoría inmutable |
| [tests/sesiones.test.ts](../tests/sesiones.test.ts) | Entrada, rechazo, entrada por otro negocio, bloqueo, vencimiento, cierre, usuarios y negocios desactivados |
| [tests/negocio.test.ts](../tests/negocio.test.ts) | Creación de negocios, marca, contraste, intentos de inyección, permisos, usuarios, contraseña inicial y auditoría |
| [tests/catalogo.test.ts](../tests/catalogo.test.ts) | Decimales exactos, CSV, productos, variantes, permisos y costos, movimientos, salidas simultáneas, reintentos e importación todo o nada |
| [tests/plataforma.test.ts](../tests/plataforma.test.ts) | Separación entre roles y sesiones, creación todo o nada, desactivación inmediata, contraseña temporal y cambio de contraseña |
| [tests/ventas.test.ts](../tests/ventas.test.ts) | Cálculo exacto, reintentos y envíos simultáneos, último producto, en línea contra sin conexión, consecutivos, anulación y devolución por partes, cierre de caja por medio de pago, resumen del día y ganancia, precio libre y Varios, devoluciones del cajero con plazo y tope, cambios de producto todo o nada, medios de pago y cierre configurables, descuentos del cajero con tope exacto, zona horaria del negocio, permisos, aislamiento e inmutabilidad en la base |

## Recorrido de la caja

Está en [tests/navegador/](../tests/navegador/) y usa una base temporal, `pos_e2e`, que se borra al terminar. Se ejecuta con `npm run build` y luego `npm run test:navegador`, con Docker encendido y Chrome instalado. Usa el puerto 3100. No corre con `npm test`.

Apaga el servidor de verdad para comprobar la venta sin conexión: abrir la caja desde la copia guardada, recibo con número, supervivencia a cerrar la pestaña, servidor caído con la red activa y sincronización automática. También cubre lector, cambio, impresión, revisión, anulación, devolución parcial, cierre con el valor exacto de efectivo, datáfono y transferencia, resumen del día, existencias, permisos del cajero, bloqueo del cierre con ventas pendientes y 375 px de ancho. También los encabezados de seguridad, y que la consola no tenga errores ni bloqueos de la política de contenido. Además, ventas rechazadas que se reintentan y se reabren, y restablecer contraseñas de cajero y dueño. El rechazo del servidor se simula en la prueba.

## Recorrido en navegador

Está en [tests/navegador/etapas.mjs](../tests/navegador/etapas.mjs) y se ejecuta con `npm run build` y luego `npm run test:etapas`, con una base temporal que se borra al terminar. Usa dos negocios de perfiles distintos y un administrador de plataforma. Son 16 casos y 58 comprobaciones. Comprueba, en la etapa 1:

- Redirección sin sesión y negocio inexistente.
- Dos negocios con color, tipografía y tema distintos, sin ver datos del otro.
- Cookie `httpOnly` y `SameSite=Lax`.
- Rechazo de colores ilegibles, y que un error conserva lo escrito salvo la contraseña.
- Creación de un cajero, que no puede entrar a configuración ni por enlace directo.
- Expulsión inmediata al desactivar un usuario, y cierre de sesión.
- Sin desbordes a 375 px de ancho.

En la etapa 2:

- Plantilla, importación con errores, revisión e importación real.
- Crear y editar productos, cambiar precios y agregar variantes.
- Búsqueda por código de barras, y error 404 con direcciones inválidas.
- Ajustes, rechazo de salidas sin existencias, historial y filtro de existencias bajas.
- La distribuidora no ve ni abre productos de la tienda.
- El cajero ve precios, pero los costos no llegan a su navegador, y no entra a edición ni a inventario.
- Sin desbordes a 375 px y sin errores en la consola.

En la administración de plataforma:

- Un dueño con sesión no entra a `/plataforma`, y una sesión de plataforma no abre un negocio.
- Cookie `httpOnly`, `Strict`, limitada a `/plataforma` y de 8 horas.
- Crear un negocio, con código repetido rechazado, y contraseña temporal que no reaparece al recargar.
- El dueño no puede abrir ninguna pantalla hasta cambiarla, y luego usa su panel.
- Desactivar y reactivar un negocio con efecto inmediato.

Estos recorridos encontraron errores que las pruebas de servicio no veían, todos corregidos:

- Etapa 1: desborde de la tabla de usuarios en celular, y pérdida de lo escrito en un formulario tras un error.
- Etapa 2: **no se podían crear productos desde la pantalla**, porque el formulario no enviaba un campo que el validador exigía.

La revisión del código de la etapa 3 encontró errores que ni las pruebas ni el primer recorrido vieron; están en el [CHANGELOG](../CHANGELOG.md). Cubren el caso con prueba automática los centavos y los pesos, y con recorrido el resultado del cierre y la cabecera de usuario. **Sin prueba que los reproduzca:** el reenvío de una venta rechazada y el bloqueo entre venta y devolución, que dependen de la coincidencia exacta en el tiempo.

Al llevar el recorrido al repositorio, el 2026-11-16, la prueba encontró que esperar el botón **Activar** se cumplía con **Desactivar**, porque Playwright compara nombres como texto contenido: parecía que un negocio desactivado seguía entrando. No era un error de la app. Esos botones se buscan con nombre exacto. También mostró que el anunciador de rutas de Next.js tiene rol `alert` y está vacío: los avisos se buscan dentro de la página.

## Sin verificar

- Tabletas, navegadores distintos de Chrome y lectores de pantalla.
- Carga real de un logo.
- Lector de códigos de barras e impresora físicos. El lector se simuló escribiendo el código y Enter, y la impresión con el modo de impresión de Chrome y un PDF de 80 mm.
- Un día de operación real en una tienda.
- Instalar la aplicación como PWA en un equipo. El archivo existe, pero no se probó la instalación.
- Dos equipos reales vendiendo en una misma caja.
- Catálogos grandes en la caja: se descargan completos al dispositivo.
- Un CSV guardado directamente desde Excel. Se probaron el formato de la plantilla y la lectura de Windows-1252, pero no un archivo real de Excel.
- Archivos cercanos al límite de 1 MB o 5.000 filas.
- Rendimiento con muchos negocios o usuarios simultáneos.
- Despliegue en producción y cookie `secure` sobre HTTPS real.
- Pruebas automatizadas de interfaz: añadir Playwright al proyecto queda pendiente.
