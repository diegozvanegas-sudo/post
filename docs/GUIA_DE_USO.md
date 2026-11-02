# Guía de uso

Cubre lo que existe hoy (etapas 1 y 2). Se actualiza con cada módulo nuevo. Para instalar el sistema, consulta el [README](../README.md).

## Administrar la plataforma

El administrador de plataforma crea y gestiona negocios. Es distinto del rol Administrador de cada negocio, que solo ve el suyo.

### Crear tu cuenta de administrador

Se hace por terminal, para que nadie pueda registrarse como administrador desde internet:

```powershell
npm run plataforma:crear-admin -- --nombre "Tu Nombre" --email tu@correo.com
```

El comando muestra la contraseña **una sola vez**. Guárdala en un gestor de contraseñas. Si la pierdes, todavía no hay forma de restablecerla desde el sistema.

### Entrar

Abre `/plataforma`. La sesión dura 8 horas, y tras 5 contraseñas incorrectas seguidas la cuenta se bloquea 15 minutos.

### Crear un negocio

1. En **Crear negocio**, escribe el nombre, el código de entrada, el perfil y los datos del dueño.
2. Usa **Crear negocio**. Queda con una sucursal, una bodega, una caja, los impuestos iniciales y la marca por defecto.
3. Copia los datos de acceso. La contraseña temporal **solo se muestra esa vez**.
4. Entrégaselos al dueño por un medio seguro.

El código no se puede cambiar desde la aplicación. El perfil define las funciones iniciales del negocio.

### Primer ingreso del dueño

Al entrar con la contraseña temporal, el sistema le pide cambiarla. No puede usar ninguna otra pantalla hasta hacerlo.

### Activar o desactivar un negocio

Usa **Desactivar** en la lista. Sus usuarios quedan fuera de inmediato y su página de entrada deja de mostrarse, pero sus datos se conservan. **Activar** les devuelve el acceso.

### Qué no ve el administrador de plataforma

Ve nombre, código, perfil, fecha y estado de cada negocio. No puede ver sus usuarios, productos, costos ni ventas.

### Crear un negocio por terminal

Queda como respaldo, y requiere la conexión de administrador de la base:

```powershell
npm run negocio:crear -- --nombre "Tienda Don Pepe" --codigo tienda-don-pepe --perfil tienda --dueno-nombre "José Pérez" --dueno-email jose@ejemplo.com
```

## Entrar y salir

1. Abre la aplicación y escribe el código del negocio. También puedes ir directo a `/ingresar/<código>`; conviene guardar esa dirección en los favoritos de cada caja.
2. Escribe el correo y la contraseña.
3. Para salir, usa **Salir**, arriba a la derecha.

La sesión dura 7 días. Tras 5 contraseñas incorrectas seguidas, la cuenta se bloquea 15 minutos.

Para cambiar tu contraseña, abre `/cambiar-contrasena`. Tus sesiones en otros dispositivos se cierran.

## Cambiar la marca del negocio

**Quién puede:** dueño y administrador. Ve a **Marca**.

| Campo | Notas |
|---|---|
| Color principal y secundario | Se rechazan si casi no se distinguen sobre el tema elegido |
| Tema | Claro u oscuro |
| Tipografía | Moderna, Humanista o Clásica |
| Dirección del logo | Enlace `https` a una imagen ya publicada. Aún no se pueden subir archivos |
| Encabezado y pie del recibo | Máximo 300 caracteres. Se guardan ahora y se usarán cuando existan los recibos (etapa 3) |

El cambio se aplica al guardar, tanto en la pantalla de entrada como dentro de la aplicación, y solo a ese negocio.

## Gestionar usuarios

**Quién puede:** dueño y administrador. Ve a **Usuarios**.

- **Agregar:** escribe nombre, correo, contraseña inicial de al menos 10 caracteres y rol.
- **Desactivar:** la persona queda fuera de inmediato. Sus datos y su historial se conservan.
- **Activar:** devuelve el acceso a una cuenta desactivada.

Un mismo correo puede usarse en negocios distintos, pero no dos veces en el mismo.

### Qué puede hacer cada rol

| Rol | Marca y usuarios | Ver productos y precios | Editar catálogo | Ver costos | Ver y ajustar inventario |
|---|---|---|---|---|---|
| Dueño | Sí | Sí | Sí | Sí | Sí |
| Administrador | Sí | Sí | Sí | Sí | Sí |
| Bodeguero | No | Sí | No | No | Sí |
| Cajero, Vendedor | No | Sí | No | No | No |

El dueño puede gestionar a todos los usuarios, menos su propia cuenta. El administrador solo a cajeros, bodegueros y vendedores.

## Escribir precios y cantidades

Escribe los valores **sin separador de miles**: `1500`, `1500,50` o `1500.50`.

Un valor como `1.500` se rechaza, porque podría significar mil quinientos o uno y medio. Las cantidades admiten hasta 3 decimales cuando la parte entera es cero, como `0,250`; para otros valores usa hasta 2, como `12,5`.

## Crear y editar productos

**Quién puede:** dueño y administrador. Ve a **Productos** y usa **Nuevo producto**.

| Campo | Notas |
|---|---|
| Nombre | No se puede repetir en el mismo negocio |
| Categoría | Opcional. Se crean en **Productos → Categorías** |
| Impuesto | Cada negocio empieza con IVA 19%, IVA 5% y Sin IVA. Confirma con tu contador cuál corresponde a cada producto |
| Unidad | Unidad, kilogramo, gramo, litro, mililitro, metro, caja o paca |
| Controlar inventario | Desmárcalo en lo que no lleva existencias, como un servicio |
| Precio con impuesto | El valor que paga el cliente |
| Costo | Opcional. Solo lo ven dueño y administrador |
| Código de barras y SKU | Opcionales. No se pueden repetir en el mismo negocio |
| Stock mínimo | Por debajo de este valor, o igual a él, el producto aparece como Bajo |

Para editar, abre el producto desde la lista. Los cambios de precio quedan en la auditoría con el valor anterior y el nuevo.

**Variantes.** Si un producto viene en tallas, colores o presentaciones, entra al producto y usa **Agregar variante**. Cada variante tiene su propio precio, código y existencias. Un producto sin variantes adicionales tiene una llamada Única.

**Desactivar.** Los productos y variantes no se borran, se desactivan, para conservar su historial.

**Buscar.** Escribe parte del nombre, o el SKU o código de barras completos. También puedes escanearlo si tu lector funciona como teclado.

## Importar productos desde Excel

**Quién puede:** dueño y administrador. Ve a **Productos → Importar**.

1. Descarga la plantilla y borra las filas de ejemplo.
2. Llena una fila por producto. Si tiene variantes, usa una fila por cada una, repitiendo el nombre del producto.
3. En Excel, usa **Guardar como → CSV**.
4. Sube el archivo y usa **Revisar archivo**, que solo informa y no guarda nada.
5. Si no hay errores, usa **Importar**.

| Columna | Obligatoria | Notas |
|---|---|---|
| `producto` | Sí | No puede existir ya en el negocio |
| `impuesto` | Sí | Nombre exacto de un impuesto activo, como `IVA 19%` |
| `precio` | Sí | Con impuesto incluido |
| `categoria` | No | Si no existe, se crea |
| `unidad` | No | Por defecto, `unidad` |
| `variante` | No | Por defecto, `Única` |
| `sku`, `codigo_barras` | No | No se pueden repetir |
| `costo`, `stock_minimo` | No | |
| `existencia_inicial` | No | Entra en la primera bodega del negocio |

Máximo 5.000 filas y 1 MB. **Se guarda todo o nada:** con una sola fila incorrecta no se guarda ninguna, y la pantalla indica cada línea por corregir. Por lo mismo, subir dos veces el mismo archivo no duplica productos: el segundo intento se rechaza. La importación solo crea productos nuevos; todavía no actualiza los existentes.

## Manejar el inventario

**Quién puede:** dueño, administrador y bodeguero. Ve a **Inventario**.

- **Consultar:** muestra existencia, mínimo y estado. Marca **Solo existencias bajas** para ver qué reponer.
- **Ajustar:** usa **Ajustar** en un producto, elige entrada o salida, cantidad, bodega y motivo. El motivo es obligatorio.
- **Corregir un error:** los movimientos no se editan ni se borran. Registra otro en sentido contrario, explicando el motivo.
- **Historial:** **Ver movimientos** muestra fecha, producto, bodega, cantidad, motivo y usuario.

Una salida mayor que la existencia de esa bodega se rechaza.

## Lo que aún no se puede hacer

- Registrar ventas o manejar la caja (etapa 3).
- Registrar compras a proveedores (etapa 4). Por ahora, una compra se registra como ajuste de entrada.
- Trasladar existencias entre bodegas.
- Actualizar productos existentes por importación, o subir fotos de productos.
- Cambiar la tasa de un impuesto. Desactívalo y crea otro.
- Cambiar el rol de un usuario o restablecer una contraseña olvidada, tanto de usuarios como de administradores de plataforma.
- Cambiar la contraseña de un administrador de plataforma, o consultar su auditoría, desde una pantalla.
- Crear más sucursales, bodegas o cajas, o cambiar sus nombres.
- Activar o desactivar funciones de un negocio desde una pantalla.
- Consultar la auditoría desde una pantalla. Ya se registra en la base de datos.
- Entrar por subdominio o dominio propio. Hoy se entra con el código del negocio.
- Instalar la aplicación como PWA o usarla sin internet (etapa 3).
