# Arquitectura

## Tecnologías

| Pieza | Uso |
|---|---|
| Next.js 16 y React 19, con TypeScript | Interfaz y servidor, con Server Components y Server Actions |
| Tailwind CSS 4 | Estilos sobre variables de diseño |
| PostgreSQL 17 en Docker (puerto local 55432) | Datos y aislamiento entre negocios |
| `pg` | Acceso a la base con SQL parametrizado, sin ORM |
| Zod | Validación de entradas |
| Vitest y `tsx` | Pruebas y ejecución de scripts |

## Estructura

```text
db/migrations/          Cambios de la base, en SQL y en orden
scripts/                Comandos: migrar, crear negocio, demo, limpiar sesiones
src/lib/                Reglas puras, sin base de datos: marca, permisos, funciones, decimales, CSV
src/server/db/          Conexión, conTenant, conAdmin, migrador
src/server/auth/        Contraseñas, sesiones, su limpieza, límite por IP y contexto de la petición
src/server/negocio/     Servicios de cada negocio: marca, usuarios, estructura, catálogo, inventario, importación, caja, cajas, ventas
src/server/plataforma/  Administración de plataforma: sesiones, doble factor (TOTP), contexto y gestión de negocios
src/server/auditoria.ts Registro de auditoría
src/app/                Pantallas: ingresar, cambiar-contrasena, plataforma y, dentro de (app), las de cada negocio
src/app/acciones/       Server Actions: conectan los formularios con los servicios
src/app/api/caja/        Rutas JSON para la cola sin conexión: datos, rango y ventas
public/sw.js            Service worker: abre /caja sin conexión
tests/                  Pruebas contra la base pos_test
tests/navegador/        Recorrido de la caja en Chrome, con la base temporal pos_e2e
```

## Flujo de una petición

```text
Formulario → Server Action → exigirContexto() → Servicio → conTenant() → PostgreSQL
                              sesión → negocio   permiso     app.tenant_id   políticas RLS
                                                 y validación
```

1. La acción obtiene el contexto a partir de la cookie de sesión. Nunca recibe el negocio desde el navegador.
2. El servicio comprueba el permiso y valida los datos con Zod. Los permisos viven en el servidor; ocultar un enlace es solo comodidad.
3. `conTenant` abre una transacción y fija `app.tenant_id` solo para esa transacción.
4. Las políticas de PostgreSQL filtran cada fila por ese negocio.

## Tres roles de base de datos

| Rol | Quién lo usa | Alcance |
|---|---|---|
| `pos_app` | La aplicación (`DATABASE_URL`) | Sin privilegios y sujeto a las políticas |
| `pos_plataforma` | Pantallas de `/plataforma` (`DATABASE_PLATAFORMA_URL`) | Lee datos generales de los negocios y cambia su estado. No puede leer sus datos internos |
| `pos_admin` | Migraciones y comandos de terminal (`DATABASE_ADMIN_URL`) | Superusuario; nunca se usa al atender a un usuario |

Antes de iniciar sesión todavía no se conoce el negocio, así que `pos_app` solo dispone de dos funciones controladas: `marca_publica(slug)` y `sesion_por_token(hash)`.

`pos_plataforma` crea negocios únicamente mediante la función `crear_negocio`, que hace todo o nada. No tiene permisos directos sobre las tablas que esa función llena.

## Dos tipos de sesión

| | Negocio | Plataforma |
|---|---|---|
| Cookie | `pos_sesion` | `pos_plataforma_sesion`, limitada a `/plataforma` |
| Duración | 7 días | 8 horas |
| Tablas | `usuarios`, `sesiones` | `administradores_plataforma`, `sesiones_plataforma` |
| Control | `exigirContexto` | `exigirAdministrador` |
| Auditoría | `auditoria` | `auditoria_plataforma` |

Un token de un tipo no sirve en el otro. `exigirContexto` también envía a `/cambiar-contrasena` a quien tenga `debe_cambiar_contrasena`, así que cubre pantallas y acciones.

## Modelo de datos actual

```text
tenants ─┬─ usuarios ── sesiones
         ├─ sucursales ─┬─ bodegas
         │              └─ cajas
         ├─ auditoria (solo agregar y consultar)
         ├─ categorias
         ├─ impuestos
         └─ productos ── variantes ── movimientos_inventario (solo agregar y consultar)
                                      └─ también referencia bodegas y usuarios
```

Etapa 3:

```text
cajas ─┬─ rangos_consecutivos
       └─ turnos_caja ─┬─ movimientos_caja
                       ├─ conteos_cierre
                       └─ ventas ─┬─ venta_lineas ── devolucion_lineas
                                  ├─ pagos_venta        │
                                  ├─ revisiones_venta   │
                                  └─ devoluciones ──────┘
```

`ventas`, `venta_lineas`, `pagos_venta`, `devoluciones`, `devolucion_lineas` y `conteos_cierre` solo admiten agregar y consultar para `pos_app`: el permiso lo impone la base. El estado de una venta se deriva de sus devoluciones. En un turno solo se actualizan las columnas del cierre, y en una revisión, su marca.

**Cierre por medio.** `conteos_cierre` guarda, por turno, una fila de efectivo, una de tarjeta y una de transferencia, con esperado, contado y diferencia. La base exige que la diferencia sea contado − esperado y una sola fila por medio. El cierre las escribe en la misma transacción que actualiza `turnos_caja`, con el turno bloqueado. Las columnas de efectivo de `turnos_caja` se conservan, para que los cierres anteriores se sigan leyendo igual.

**Precio libre.** `productos.precio_libre` permite que la línea traiga su precio y una nota, que se guarda en la descripción. `venta_lineas.precio_libre` copia la marca al vender. Cada negocio recibe **Varios** con `crear_producto_varios`, desde `crear_negocio`. Los ajustes viven en `tenants`, y `pos_app` solo puede cambiar esas columnas.

**Devoluciones del cajero.** Sin `ventas:devolver`, quien tiene `ventas:registrar` puede devolver si `tenants.cajero_devuelve` está activo. El permiso se comprueba antes de validar. El plazo y el valor máximo se comprueban dentro de la transacción, con la venta bloqueada, y la revisión se escribe en esa misma transacción.

**Cambio de producto.** `cambiarProductos` abre una sola transacción. Bloquea en orden todas las variantes, las devueltas y las nuevas, para que dos cambios no se traben entre sí. Luego aplica la devolución con el medio interno `cambio` y registra la venta nueva, que paga con ese saldo y apunta a la devolución en `ventas.cambio_de`. Si algo falla, no queda nada. El identificador de la devolución hace seguro reintentarlo. El saldo solo puede salir como efectivo cuando supera lo nuevo. El medio `cambio` no se acepta en una venta normal, y la página `/caja?cambio=` no la guarda el service worker.

**Medios y cierre.** `tenants.medios_pago` lista los medios activos; la base exige que incluya el efectivo. Una venta en línea con un medio apagado se rechaza y una sin conexión queda por revisar. El cierre exige un conteo por medio activo y escribe una fila por cada uno en `conteos_cierre`. Con `cierre_a_ciegas` apagado, `esperadoDelTurno` devuelve lo esperado de un turno abierto.

**Descuentos.** Sin `ventas:descontar`, quien vende puede descontar si `tenants.cajero_descuenta` está activo. El tope se compara en enteros exactos con `superaPorcentaje`, sobre el valor de la venta antes de descuentos. La caja aplica la misma regla antes de cobrar.

**Zona horaria.** `tenants.zona_horaria` viaja en la sesión como `negocio.zonaHoraria`. Las pantallas del servidor formatean las fechas con `src/lib/fechas.ts` en esa zona, nunca en la del servidor. Un disparador rechaza zonas que PostgreSQL no conoce.

**Resumen del día.** `src/server/negocio/reportes.ts` solo lee. Calcula los límites del día en la zona horaria del negocio (`tenants.zona_horaria`) dentro de PostgreSQL y suma ahí todo el dinero, sin pasar por números de JavaScript. Una venta cuenta por `vendida_en` y una devolución por `creado_en`. La ganancia solo se calcula para quien tiene `costos:ver`.

La vista `existencias` suma los movimientos por bodega y variante, y respeta el aislamiento (`security_invoker`).

Las llaves foráneas incluyen `tenant_id`, de modo que un registro no puede apuntar a otro de un negocio distinto.

## Dinero y cantidades

- Los valores viajan como texto y se guardan como `numeric`. Nunca se convierten a `number` de JavaScript.
- `pg` devuelve `numeric` como texto, y [src/lib/decimal.ts](../src/lib/decimal.ts) valida y da formato sin operar.
- Los totales de venta y devolución se calculan solo en [src/lib/calculo-venta.ts](../src/lib/calculo-venta.ts), con enteros `BigInt`. Corre en el navegador, para el recibo sin conexión, y en el servidor, que recalcula y nunca confía en un total enviado. Los acumulados, como el efectivo esperado, se calculan en PostgreSQL.
- `normalizarDecimal` rechaza valores ambiguos como `1.500`.
- El precio de la variante incluye impuesto.

## Inventario

- Lo que se vende y se cuenta es la variante; todo producto tiene al menos una.
- La existencia nunca se guarda: es la suma de los movimientos. Una corrección es otro movimiento.
- `insertarMovimiento` bloquea la fila de la variante (`for update`), de modo que las salidas simultáneas se atienden una a la vez y no dejan existencias negativas.
- `operacion_id` es único por negocio. Un reintento con el mismo identificador no se aplica dos veces. La pantalla genera uno por formulario, y lo renueva tras cada ajuste exitoso. 
## Venta y venta sin internet

1. El navegador genera el identificador de la venta y toma un número de su rango, en la misma escritura de IndexedDB con que guarda la venta. Hay una base local por negocio y usuario.
2. Con conexión la envía como `en_linea` y espera hasta 8 segundos. Si se rechaza, la quita de la cola y el cajero corrige, porque aún no entregó recibo.
3. Si no hay respuesta, el recibo sale igual y la venta queda en la cola como `sin_conexion`. Se reintenta al volver la conexión y cada 30 segundos.
4. `registrarVenta` aplica cada identificador una sola vez, con llave `(tenant_id, id)`. Una repetida responde con el número ya asignado.

| Situación | `en_linea` | `sin_conexion` |
|---|---|---|
| Precio o impuesto cambió, producto inactivo, caja cerrada, descuento sin motivo | Rechaza | Acepta y marca para revisión |
| Descuento sin permiso | Rechaza | Acepta y marca para revisión |
| Faltan existencias | Según `vender_sin_existencias` | Acepta y marca para revisión |
| Pago insuficiente, cambio sin efectivo, caja, turno o producto de otro negocio | Rechaza | Rechaza y queda visible en el equipo |

**Numeración.** Cada dispositivo pide bloques de 200 números por caja, y el contador nunca retrocede. Un número ajeno al rango o ya usado se reemplaza y queda para revisión. Sin rango, el recibo dice "Número pendiente" y el servidor lo asigna al sincronizar. Puede haber saltos.

**Concurrencia.** Una venta bloquea sus variantes en orden, y luego la caja si necesita número. Una devolución sigue ese mismo orden. Vender toma el turno `for share` y cerrar `for update`, de modo que un cierre espera a las ventas en curso. Como las ventas no admiten bloqueos de fila, las devoluciones de una misma venta se turnan con un bloqueo consultivo.

**Service worker.** Guarda solo la página `/caja` y los archivos de `/_next/static`. Nunca guarda `/api`. Las ventas y el catálogo sin costos viven en IndexedDB. La copia de la página se borra al llegar a las pantallas de entrada. Solo se registra en producción.

## Marca por negocio

- La marca es un JSON en `tenants.marca`, validado por `marcaSchema` en [src/lib/marca.ts](../src/lib/marca.ts).
- `tokensDeMarca` la convierte en variables CSS (`--marca-primario`, `--fuente` y otras) que se aplican al contenedor junto con `data-tema`.
- Los componentes usan esas variables mediante clases como `bg-marca`, y son iguales para todos los negocios.
- No se admite CSS libre: los colores deben ser hexadecimales y la tipografía sale de una lista cerrada.

## Funciones por negocio

`tenants.funciones` guarda qué está activo; el perfil solo define el valor inicial. En el código se pregunta `funcionActiva(funciones, "credito_clientes")`, nunca por un negocio concreto. Hoy ningún módulo depende de estas funciones, y las definidas son una hipótesis por validar.

## Cómo añadir un módulo

1. **Migración:** crea un archivo nuevo en `db/migrations/`. Nunca edites uno ya aplicado; el migrador lo detecta y se detiene.
2. **Tabla:** incluye `tenant_id`, llaves compuestas, `enable` y `force row level security`, la política `aislamiento_tenant` y solo los permisos necesarios para `pos_app`.
3. **Servicio:** créalo en `src/server/negocio/`, recibiendo un `Actor`. Valida permisos y datos, usa `conTenant` y registra en auditoría lo sensible.
4. **Acción y pantalla:** usa `exigirContexto` y muestra solo los mensajes de `ErrorNegocio`.
5. **Pruebas:** añade casos de aislamiento y permisos. La prueba de catálogo falla sola si una tabla con `tenant_id` queda sin políticas.
6. **Documentación:** actualiza la guía de uso, este archivo y el estado del proyecto.
