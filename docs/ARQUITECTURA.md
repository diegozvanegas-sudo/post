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
scripts/                Comandos: migrar, crear negocio, demo
src/lib/                Reglas puras, sin base de datos: marca, permisos, funciones, decimales, CSV
src/server/db/          Conexión, conTenant, conAdmin, migrador
src/server/auth/        Contraseñas, sesiones y contexto de la petición
src/server/negocio/     Servicios de cada negocio: marca, usuarios, estructura, catálogo, inventario, importación
src/server/plataforma/  Administración de plataforma: sesiones, contexto y gestión de negocios
src/server/auditoria.ts Registro de auditoría
src/app/                Pantallas: ingresar, cambiar-contrasena, plataforma y, dentro de (app), las de cada negocio
src/app/acciones/       Server Actions: conectan los formularios con los servicios
tests/                  Pruebas contra la base pos_test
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

La vista `existencias` suma los movimientos por bodega y variante, y respeta el aislamiento (`security_invoker`).

Las llaves foráneas incluyen `tenant_id`, de modo que un registro no puede apuntar a otro de un negocio distinto.

## Dinero y cantidades

- Los valores viajan como texto y se guardan como `numeric`. Nunca se convierten a `number` de JavaScript.
- Todo cálculo se hace en PostgreSQL. `pg` devuelve `numeric` como texto, y [src/lib/decimal.ts](../src/lib/decimal.ts) valida y da formato sin operar.
- `normalizarDecimal` rechaza valores ambiguos como `1.500`.
- El precio de la variante incluye impuesto.

## Inventario

- Lo que se vende y se cuenta es la variante; todo producto tiene al menos una.
- La existencia nunca se guarda: es la suma de los movimientos. Una corrección es otro movimiento.
- `insertarMovimiento` bloquea la fila de la variante (`for update`), de modo que las salidas simultáneas se atienden una a la vez y no dejan existencias negativas.
- `operacion_id` es único por negocio. Un reintento con el mismo identificador no se aplica dos veces. La pantalla genera uno por formulario, y lo renueva tras cada ajuste exitoso. La etapa 3 usará el mismo mecanismo para la venta sin internet.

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
