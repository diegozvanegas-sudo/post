# Plan de publicación y respaldos

**Estado:** es un plan. El sistema nunca se ha publicado, y solo los comandos de respaldo se probaron.

## Qué se necesita

| Pieza | Para qué | Nota |
|---|---|---|
| Servidor que ejecute Node 24 | La aplicación | Debe tener proceso continuo. |
| PostgreSQL 17 administrado o propio | Los datos | Debe permitir crear los roles `pos_app` y `pos_plataforma`, sin `BYPASSRLS`. |
| Dominio con HTTPS | Acceso seguro | Sin HTTPS no funcionan la sesión ni la venta sin conexión fuera de `localhost`. |
| Almacenamiento externo | Respaldos | En otro proveedor o cuenta distinta a la del servidor. |

## Decisiones del dueño

1. **Proveedor y presupuesto.** Recomendación para el piloto: un solo servidor pequeño con Docker, PostgreSQL y un proxy con HTTPS automático. Es lo más parecido a como ya corre, y es fácil de mover después. Requiere que alguien se encargue de sus actualizaciones.
2. **Dominio.** Puede ser uno solo, porque se entra con el código del negocio.

Los datos de clientes y ventas quedarán con ese proveedor: revisa la política de tratamiento de datos personales aplicable en Colombia.

## Antes de publicar

**Obligatorio**

- [ ] Contraseñas nuevas y únicas para los tres roles de la base. La web solo recibe `DATABASE_URL` y `DATABASE_PLATAFORMA_URL`.
- [ ] `DATABASE_ADMIN_URL` solo para las migraciones. No la dejes en el proceso web.
- [ ] La base no debe ser accesible desde internet.
- [ ] `NODE_ENV=production`, y no ejecutar `npm run demo`.
- [ ] Respaldo automático diario, y una restauración probada en ese entorno.
- [ ] Confirmar que el proxy conserva la cabecera `host`. Si no, `/api/caja` rechaza las ventas con "Origen no permitido": ejecuta `npm run test:navegador` o una venta real para comprobarlo.
- [ ] Confirmar que la venta sin conexión funciona sobre el dominio real.
- [ ] Publicar detrás de un proxy que agregue la IP real al final de `x-forwarded-for` (Caddy y Nginx con `proxy_add_x_forwarded_for` lo hacen). Sin proxy, el límite por IP se puede evitar. Si el proxy usa otra cabecera, configúrala en `POS_CABECERA_IP`.

- [ ] Definir `POS_CLAVE_DOBLE_FACTOR` con 32 bytes aleatorios (por ejemplo, `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`) y guardar una copia fuera del servidor. Sin ella, `/plataforma` no deja entrar.

**Muy recomendado**

- [ ] Encabezados de seguridad (CSP y otros).
- [ ] Registro de errores y aviso si el sitio se cae.
- [ ] Programar `npm run sesiones:limpiar` una vez al día. La web también limpia al iniciar sesión, pero un sitio con pocos ingresos acumula sesiones vencidas.

El resto está en [SEGURIDAD.md](SEGURIDAD.md).

## Publicar

```powershell
npm ci
npm run db:migrar
npm run build
npm start
```

`db:migrar` necesita `DATABASE_ADMIN_URL`, y debe ejecutarse antes de arrancar cada versión nueva. Antes de migrar, haz un respaldo.

## Respaldos

Probado el 2026-11-02 con la base local: respaldo y restauración en una base temporal, con los mismos conteos en las tablas revisadas y las mismas políticas de seguridad.

Un respaldo contiene **todos los datos de todos los negocios**, incluidos los hashes de contraseñas. La carpeta `respaldos/` está excluida de Git. Guárdalo cifrado y fuera del equipo.

**Hacer un respaldo** (PowerShell, en la carpeta del proyecto):

```powershell
$f = "pos-$(Get-Date -Format yyyy-MM-dd-HHmm).dump"
New-Item -ItemType Directory -Force respaldos | Out-Null
docker compose exec -T db pg_dump -U pos_admin -d pos -Fc -f /tmp/$f
docker compose cp db:/tmp/$f respaldos/$f
docker compose exec -T db rm /tmp/$f
```

No uses `pg_dump ... > archivo` en Windows PowerShell 5.1: cambia la codificación y daña el archivo.

**Comprobar un respaldo**, restaurándolo en una base aparte:

```powershell
docker compose exec -T db psql -U pos_admin -d postgres -c "create database pos_restaurada"
docker compose cp respaldos/$f db:/tmp/$f
docker compose exec -T db pg_restore -U pos_admin -d pos_restaurada --exit-on-error /tmp/$f
docker compose exec -T db rm /tmp/$f
```

Compara algunos conteos con la base real y borra `pos_restaurada`. Para volver a usar un respaldo en la base `pos`, detén primero la aplicación y hazlo con un respaldo reciente a la mano.

**Restaurar en otro servidor:** los roles `pos_app` y `pos_plataforma` no viajan en este respaldo. Sin crearlos antes, `--exit-on-error` detiene la restauración. **No se ha probado este caso.**

**Límite:** un respaldo diario puede perder hasta un día de ventas. Las que sigan en los equipos sin sincronizar no están en ningún respaldo.
