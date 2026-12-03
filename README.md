# POS multi-tenant para pymes

Punto de venta en la nube para tiendas y distribuidoras. Una sola aplicación atiende a muchos negocios, cada uno con su marca, sus datos aislados y sus funciones.

**Estado:** etapas 1 y 2 terminadas (negocios, usuarios, marca, productos e inventario), con administración de plataforma. La etapa 3 (caja, ventas, turnos con cierre por medio de pago, devoluciones, venta sin internet y resumen del día) está construida y falta el piloto en una tienda. El detalle está en [docs/ESTADO_PROYECTO.md](docs/ESTADO_PROYECTO.md).

## Qué necesitas

- Node.js 24
- Docker Desktop abierto

## Instalación

Solo la primera vez, en PowerShell, desde la carpeta del proyecto:

```powershell
npm install
Copy-Item .env.example .env
```

Abre `.env` y reemplaza las contraseñas de ejemplo por tres claves distintas. `POS_DB_ADMIN_PASSWORD` debe coincidir con la clave que aparece en `DATABASE_ADMIN_URL`. Usa solo letras y números.

```powershell
npm run db:subir
npm run db:migrar
npm run demo
```

`npm run demo` crea dos negocios de prueba y un administrador de plataforma, y guarda sus accesos en `.demo-credenciales.txt`, un archivo que no se sube a Git.

## Uso diario

```powershell
npm run db:subir
npm run dev
```

Abre <http://localhost:3000>, escribe el código del negocio (por ejemplo `prueba-tienda`) y entra con los datos de `.demo-credenciales.txt`.

Para vender, entra a **Caja**. Para crear y gestionar negocios, abre <http://localhost:3000/plataforma>.

La venta sin internet solo funciona con la versión compilada: `npm run build` y `npm start`. Ver la [guía de uso](docs/GUIA_DE_USO.md#vender-en-la-caja).

Si el puerto 3000 está ocupado, usa `npx next dev -p 3100` y abre <http://localhost:3100>.

## Comandos

| Comando | Para qué sirve |
|---|---|
| `npm run dev` | Inicia la aplicación en modo desarrollo |
| `npm run build` y `npm start` | Compila e inicia la versión de producción |
| `npm run db:subir` / `npm run db:bajar` | Enciende o apaga la base de datos, sin borrar datos |
| `npm run db:migrar` | Aplica los cambios pendientes de la base. Ejecútalo después de actualizar el código |
| `npm run plataforma:crear-admin -- ...` | Crea un administrador de plataforma (ver la [guía de uso](docs/GUIA_DE_USO.md)) |
| `npm run plataforma:restablecer-doble-factor -- correo` | Restablece el doble factor de un administrador que perdió el celular |
| `npm run negocio:crear -- ...` | Crea un negocio por terminal, como respaldo de `/plataforma` |
| `npm run demo` | Crea los negocios y el administrador de prueba |
| `npm run sesiones:limpiar` | Borra las sesiones vencidas. Prográmalo una vez al día en el servidor |
| `npm test` | Ejecuta las pruebas, en una base aparte llamada `pos_test`. En Windows, córrelo desde `C:\` en mayúscula: con `c:\` Vitest falla sin ejecutar ninguna prueba |
| `npm run test:navegador` | Recorre la caja en Chrome con una base temporal. Requiere `npm run build` |
| `npm run test:casos` | Simula un día completo de una tienda de accesorios en Chrome. Requiere `npm run build` |
| `npm run test:etapas` | Recorre las etapas 1 y 2 y la administración de plataforma en Chrome. Requiere `npm run build` |
| `npm run test:minimercado` | Recorre en Chrome un día de un minimercado con dos cajas, productos por peso y corte de internet. Requiere `npm run build` |
| `npm run typecheck` / `npm run lint` | Revisan tipos y estilo del código |

## Documentación

| Documento | Contenido |
|---|---|
| [docs/GUIA_DE_USO.md](docs/GUIA_DE_USO.md) | Cómo usar el sistema, por tarea |
| [docs/ARQUITECTURA.md](docs/ARQUITECTURA.md) | Cómo está construido y cómo añadir módulos |
| [docs/CASOS_REALES.md](docs/CASOS_REALES.md) | Paso a paso de un día real en una tienda de accesorios |
| [docs/PLAN_COMERCIAL.md](docs/PLAN_COMERCIAL.md) | Propuesta de cómo venderlo y cómo funcionaría |
| [docs/PILOTO.md](docs/PILOTO.md) | Cómo hacer el piloto de un día en una tienda |
| [docs/DESPLIEGUE.md](docs/DESPLIEGUE.md) | Plan de publicación y respaldos |
| [docs/PRUEBAS.md](docs/PRUEBAS.md) | Qué se prueba y últimos resultados |
| [docs/SEGURIDAD.md](docs/SEGURIDAD.md) | Aislamiento, credenciales y pendientes de seguridad |
| [docs/DECISIONES.md](docs/DECISIONES.md) | Decisiones técnicas y sus motivos |
| [docs/ESTADO_PROYECTO.md](docs/ESTADO_PROYECTO.md) | Qué funciona, qué falta y próximo paso |
| [SUPERPROMPT.md](SUPERPROMPT.md) | Visión del producto y reglas de trabajo |
| [CHANGELOG.md](CHANGELOG.md) | Cambios relevantes |

## Si algo falla

| Síntoma | Solución |
|---|---|
| `Falta POS_DB_ADMIN_PASSWORD` o `Faltan DATABASE_...` | Crea el archivo `.env` como se indica arriba. Si ya lo tenías, agrega las variables nuevas de `.env.example` |
| Error de conexión a Docker o `ECONNREFUSED 127.0.0.1:55432` | Abre Docker Desktop y ejecuta `npm run db:subir` |
| `password authentication failed` | Cambiaste las claves de `.env` después de crear la base. Vuelve a las anteriores o reinicia la base, como se indica abajo |
| `Cannot find native binding` | Borra `node_modules` y `package-lock.json`, y ejecuta `npm install` |
| No puedes entrar tras varios intentos | La cuenta se bloquea 15 minutos tras 5 intentos fallidos. Espera y vuelve a intentar |

**Reiniciar la base local.** Esto **borra todos sus datos**, así que úsalo solo en tu equipo de desarrollo: `docker compose down -v`, y luego repite `db:subir`, `db:migrar` y `demo`.
