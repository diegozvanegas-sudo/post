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
- Doble factor obligatorio con códigos TOTP (RFC 6238), sin dependencias externas. La contraseña correcta solo crea una sesión sin verificar, que dura 10 minutos y no abre ninguna pantalla del panel. Cada código sirve una vez y se acepta un paso de 30 segundos de tolerancia. Los códigos fallidos suman al bloqueo de la cuenta y al límite por IP.
- El secreto se guarda cifrado con AES-256-GCM y la clave `POS_CLAVE_DOBLE_FACTOR` del entorno. En producción, sin esa clave, la plataforma no deja entrar. Si la clave cambia o se pierde, los secretos guardados dejan de servir y cada administrador debe restablecerlo por terminal.
- Los 10 códigos de respaldo se muestran una vez y se guardan solo como hash. `pos_app` no puede leerlos.
- Restablecer el doble factor solo se hace por terminal, con `npm run plataforma:restablecer-doble-factor`, y queda en la auditoría.

## Cuentas y sesiones

- Las contraseñas se guardan con scrypt y sal propia.
- La sesión es un token aleatorio de 32 bytes en una cookie `httpOnly`, `SameSite=Lax` y `secure` en producción. La base solo guarda su hash.
- Tras 5 intentos fallidos, la cuenta se bloquea 15 minutos, y queda registrado.
- Además, tras 20 fallos en 15 minutos desde una misma dirección IP, esa IP no puede entrar a ningún negocio ni a la plataforma durante el resto de la ventana. El mensaje es el mismo de cualquier fallo. La IP sale de la última entrada de `x-forwarded-for`, que es la que agrega el proxy: **sin un proxy delante, el navegador puede escribirla**, evitar el límite o hacer que bloquee otra IP. Se guarda solo un hash, en una tabla a la que la web no tiene acceso, y se borra al día siguiente. El hash no oculta la IP ante quien tenga la base y quiera probarlas todas. `POS_LIMITE_IP=desactivado` lo apaga.
- Los mensajes de error no revelan si un correo o negocio existe. La pantalla de entrada sí indica si un código de negocio existe, porque debe mostrar su marca.
- Desactivar un usuario borra sus sesiones.
- Las sesiones vencidas de todos los negocios y de la plataforma se borran como máximo una vez por hora, al iniciar sesión, y con `npm run sesiones:limpiar`. La función `limpiar_sesiones_vencidas` no recibe ni devuelve datos de ningún negocio, solo cuántas filas borró.

## Ventas y caja

- `pos_app` no puede modificar ni borrar ventas, líneas, pagos, devoluciones ni conteos de cierre: lo impone la base, y las pruebas lo verifican.
- `pos_plataforma` no tiene acceso a ninguna tabla de ventas o caja.
- Las rutas `/api/caja` exigen sesión, que la petición venga del mismo origen, y una cabecera con el usuario de la pantalla. Esa cabecera impide que una pestaña vieja de otra persona u otro negocio suba su cola con la sesión actual.
- El identificador de venta se valida dentro del negocio. El mismo identificador en otro negocio es otra venta y no revela la primera.
- Los datos que la caja guarda en el dispositivo no incluyen costos.
- Un cajero solo devuelve si el negocio lo activó, dentro del plazo y el valor máximo configurados. Las pruebas cubren el reintento, el plazo, el tope, el aislamiento y que no pueda anular.
- El medio interno `cambio` solo lo usa el servidor dentro de un cambio. Una venta normal no lo acepta, y el saldo solo sale como dinero si supera lo nuevo.
- Un cajero solo descuenta si el negocio lo activó, y hasta su porcentaje. En línea, superarlo se rechaza.
- Los usuarios nuevos deben cambiar la contraseña inicial al primer ingreso. Solo el dueño puede desactivarlo, y queda en la auditoría.
- El resumen del día exige `reportes:ver_dia`, que solo tienen dueño y administrador. La fecha se valida antes de consultar y viaja como parámetro.

**Riesgos conocidos**

- Las ventas pendientes, el catálogo y los precios quedan sin cifrar en el navegador del equipo.
- Sin conexión, el servidor no puede verificar la sesión: quien tenga el equipo abierto en la caja puede seguir registrando ventas hasta que vuelva la conexión.
- Declarar una venta como `sin_conexion` evita un rechazo de precio o de descuento. No la oculta: queda por revisar y con su autor.
- Borrar los datos del navegador pierde las ventas no sincronizadas.

## Restablecer contraseñas

La contraseña temporal se muestra una sola vez y no queda en texto plano ni en la auditoría. Restablecer cierra las sesiones de esa persona, levanta su bloqueo y la obliga a cambiarla. Quien restablece conoce la temporal, pero no la definitiva.

`pos_plataforma` sigue sin acceso a la tabla de usuarios. Solo puede ejecutar `restablecer_contrasena_dueno`, que actúa únicamente sobre el dueño, devuelve solo su correo y queda en ambas auditorías. Con esto, un administrador de plataforma podría entrar a un negocio con la temporal, y el dueño lo notaría al no poder entrar con su contraseña. Es un poder real: por eso esa cuenta exige doble factor.

## Auditoría

Se registran apertura y cierre de caja, retiros e ingresos, descuentos, anulaciones, devoluciones, revisiones y cambios de la configuración de ventas. También entrada, salida, bloqueo, creación del negocio, cambios de marca; creación, activación y desactivación de usuarios; creación y cambios de productos y variantes, cambios de precio y costo con sus valores, ajustes de inventario e importaciones. Los movimientos de inventario tampoco se pueden modificar ni borrar.

Todavía no se registra la creación ni desactivación de categorías, ni la desactivación de impuestos. La aplicación solo puede agregar y consultar: `pos_app` no tiene permiso para modificar ni borrar.

## Costos

El costo solo se entrega a quienes tienen el permiso `costos:ver`. Se retira en el servidor, de modo que no llega al navegador de un cajero. La ganancia del resumen del día ni siquiera se calcula sin ese permiso.

## Validación

Las entradas pasan por Zod en el servidor y el SQL siempre es parametrizado. La marca no admite CSS libre, y el logo debe ser `https`.

## Encabezados

Todas las respuestas llevan una política de contenido (`Content-Security-Policy`) que solo permite recursos del propio sitio, imágenes por https para el logo, y prohíbe que la app se muestre dentro de otro sitio. También `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy` y `Permissions-Policy`, y en producción `Strict-Transport-Security`. Next.js ya no anuncia su nombre. Los scripts y estilos en línea siguen permitidos: Next.js los necesita para arrancar y la marca usa atributos `style`. El recorrido de la caja comprueba los encabezados y que el navegador no reporte bloqueos.

## Pendiente antes de producción

- Revisar los avisos de `npm audit` en dependencias de desarrollo. `npm audit --omit=dev` reporta 0 vulnerabilidades en lo que se despliega (2026-11-01).
- Definir `POS_CLAVE_DOBLE_FACTOR` en el servidor, con 32 bytes aleatorios, y guardar una copia fuera del servidor.
- Confirmar que la comprobación de origen de `/api/caja` funciona detrás del proxy de producción, porque compara con la cabecera `host`.
- No ejecutar `npm run demo` en producción; el script ya lo impide con `NODE_ENV=production`.
- Reemplazar `'unsafe-inline'` en los scripts de la política de contenido por un nonce por petición. Requiere un middleware y que las páginas se rendericen siempre en el servidor.
- Confirmar que el proxy de producción agrega la IP real al final de `x-forwarded-for`. Si no, el límite por IP no protege.
- Programar los respaldos en el servidor real y probar allí su restauración. En la base local ya se probaron (2026-11-02, ver [DESPLIEGUE.md](DESPLIEGUE.md)). Falta también una política de retención de datos personales conforme a la ley colombiana.
