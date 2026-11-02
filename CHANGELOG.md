# Cambios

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
