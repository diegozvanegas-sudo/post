# Seguridad

## Credenciales

- Todo secreto vive en `.env`, que Git ignora. `.env.example` solo trae valores de muestra.
- `.demo-credenciales.txt` guarda accesos de prueba locales, incluido un administrador de plataforma de prueba, que no debe existir en producción, y Git también lo ignora.
- La base solo escucha en `127.0.0.1:55432`, no en la red.
- `DATABASE_ADMIN_URL` no debe estar disponible para la aplicación desplegada, salvo que se necesite para migrar o crear negocios.

## Aislamiento entre negocios

Hay varias capas, de modo que un error en una no expone datos:

1. El negocio sale de la sesión, nunca del navegador.
2. Toda consulta usa `conTenant`, con un valor que dura solo esa transacción.
3. Las políticas de PostgreSQL filtran las filas, y sin negocio definido no se ve ninguna.
4. La aplicación usa `pos_app`, sin superusuario ni `BYPASSRLS`.
5. Las llaves compuestas impiden referencias entre negocios.
6. Una prueba falla si una tabla con `tenant_id` queda sin políticas.

**Nunca conectes la aplicación con `pos_admin`:** un superusuario se salta las políticas.

## Administración de plataforma

- Los administradores solo se crean por terminal. No hay registro desde la web.
- `/plataforma` usa el rol `pos_plataforma`, que no puede leer usuarios, marca, productos, costos ni ventas. Las pruebas lo verifican tabla por tabla.
- Solo `pos_plataforma` puede ejecutar `crear_negocio`; `pos_app` no.
- La contraseña temporal se genera en el servidor, se muestra una vez y no se guarda en texto plano ni en la auditoría.
- Creaciones, activaciones, desactivaciones, entradas, salidas y bloqueos quedan en `auditoria_plataforma`, que no se puede modificar ni borrar desde la aplicación.
- **Falta doble factor.** Es necesario antes de publicar, porque esta cuenta controla el acceso de todos los negocios.

## Cuentas y sesiones

- Las contraseñas se guardan con scrypt y sal propia.
- La sesión es un token aleatorio de 32 bytes en una cookie `httpOnly`, `SameSite=Lax` y `secure` en producción. La base solo guarda su hash.
- Tras 5 intentos fallidos, la cuenta se bloquea 15 minutos, y queda registrado.
- Los mensajes de error no revelan si un correo o negocio existe. La pantalla de entrada sí indica si un código de negocio existe, porque debe mostrar su marca.
- Desactivar un usuario borra sus sesiones.

## Auditoría

Se registran entrada, salida, bloqueo, creación del negocio, cambios de marca; creación, activación y desactivación de usuarios; creación y cambios de productos y variantes, cambios de precio y costo con sus valores, ajustes de inventario e importaciones. Los movimientos de inventario tampoco se pueden modificar ni borrar.

Todavía no se registra la creación ni desactivación de categorías, ni la desactivación de impuestos. La aplicación solo puede agregar y consultar: `pos_app` no tiene permiso para modificar ni borrar.

## Costos

El costo solo se entrega a quienes tienen el permiso `costos:ver`. Se retira en el servidor, de modo que no llega al navegador de un cajero.

## Validación

Las entradas pasan por Zod en el servidor y el SQL siempre es parametrizado. La marca no admite CSS libre, y el logo debe ser `https`.

## Pendiente antes de producción

- Revisar los avisos de `npm audit` en dependencias de desarrollo. `npm audit --omit=dev` reporta 0 vulnerabilidades en lo que se despliega (2026-11-01).
- Añadir doble factor a los administradores de plataforma.
- No ejecutar `npm run demo` en producción; el script ya lo impide con `NODE_ENV=production`.
- Añadir encabezados de seguridad (CSP y otros).
- Limitar intentos por dirección IP. Hoy el límite es por cuenta, así que se puede bloquear a alguien a propósito conociendo su correo.
- Restablecer contraseñas de forma segura, y obligar a cambiar la contraseña inicial de los usuarios creados por un dueño o administrador. Hoy solo se obliga al dueño de un negocio nuevo.
- Definir respaldos y su restauración, y una política de retención de datos personales conforme a la ley colombiana.
- Borrar periódicamente sesiones vencidas. Hoy solo se limpian cuando ese usuario vuelve a entrar.
