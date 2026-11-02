# Estado del proyecto

**Actualizado:** 2026-11-01

**Etapa actual:** 2 terminada. La etapa 3 no ha empezado y requiere aprobación.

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
- Administración de plataforma en `/plataforma`: crear, buscar, activar y desactivar negocios.
- Cambio obligatorio de la contraseña temporal del dueño.

## Entorno

- Node 24.7.0, npm 11.6.0, Docker 28.4.0 y PostgreSQL 17 en Docker.
- La base usa el puerto local 55432 porque el 5432 está ocupado en este equipo.
- Git está en uso, sin repositorio remoto. Los commits y pushes requieren autorización.

## Pendiente

**Decisiones del dueño**

1. Confirmar con un contador los requisitos de facturación electrónica en Colombia, antes de la etapa 3.
2. Definir el modelo comercial.

**Deuda conocida**

- Cambiar roles y restablecer contraseñas.
- Pantallas para crear sucursales, bodegas y cajas, ajustar funciones y consultar la auditoría.
- Subdominios por negocio y carga de logos.
- Pruebas de interfaz automatizadas en el repositorio. Es la prioridad, porque ya detectaron un error grave.
- Traslados entre bodegas y actualización de productos por importación.
- Fotos de productos.
- Doble factor y restablecimiento de contraseña para administradores de plataforma.
- Pantalla para consultar la auditoría de plataforma.
- Los puntos de "Pendiente antes de producción" en [SEGURIDAD.md](SEGURIDAD.md).

## Problemas conocidos

- `npm audit` reporta avisos de severidad moderada solo en dependencias de desarrollo; las de producción tienen 0.

## Próximo paso

Etapa 3: venta en mostrador y caja, con venta sin internet. Antes conviene confirmar con un contador los requisitos de facturación electrónica, porque afectan el recibo y los consecutivos.
