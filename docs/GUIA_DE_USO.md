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

Abre `/plataforma`. Además de la contraseña, la plataforma pide un código de 6 dígitos de una app en tu celular (doble factor). La sesión dura 8 horas. Tras 5 contraseñas o 5 códigos incorrectos seguidos, la cuenta se bloquea 15 minutos.

**La primera vez** activas el doble factor:

1. Instala en tu celular una app de códigos, como Google Authenticator o Microsoft Authenticator.
2. Entra con tu correo y contraseña. La pantalla muestra una clave de letras y números.
3. En la app, agrega una cuenta con "clave de configuración", escribe esa clave y elige "por tiempo". Si abriste la página en el mismo celular, usa el enlace.
4. Escribe el código de 6 dígitos que muestra la app y usa **Activar y entrar**.
5. Guarda los 10 **códigos de respaldo** en un lugar seguro fuera del celular (papel o gestor de contraseñas). No se vuelven a mostrar. Cada uno sirve una vez, si no tienes el celular a mano.

**Las demás veces**, tras la contraseña escribe el código actual de la app. Tienes 10 minutos.

**Si pierdes el celular y los códigos de respaldo**, alguien con acceso a la terminal del servidor ejecuta:

```powershell
npm run plataforma:restablecer-doble-factor -- tu@correo.com
```

Eso cierra tus sesiones, y al entrar activas el doble factor de nuevo.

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

**Contraseña inicial:** quien recibe una cuenta nueva debe cambiar la contraseña al entrar por primera vez, porque la escogió otra persona. Solo el dueño puede desactivarlo, en **Usuarios → Ajustes de usuarios**. Aplica a las cuentas que se creen desde ese momento.

### Restablecer una contraseña olvidada

En **Usuarios**, pulsa **Restablecer contraseña** y confirma. Aparece una contraseña temporal que no se vuelve a mostrar. La sesión de esa persona se cierra, y deberá cambiarla al entrar.

El dueño puede hacerlo con todos, menos su propia cuenta. El administrador solo con cajeros, bodegueros y vendedores. Si el dueño olvida la suya, la restablece el administrador de plataforma desde `/plataforma`.

### Qué puede hacer cada rol

| Rol | Marca y usuarios | Ver productos y precios | Editar catálogo | Ver costos | Ver y ajustar inventario | Vender y operar la caja | Descontar, anular y devolver | Resumen del día |
|---|---|---|---|---|---|---|---|---|
| Dueño | Sí | Sí | Sí | Sí | Sí | Sí | Sí | Sí |
| Administrador | Sí | Sí | Sí | Sí | Sí | Sí | Sí | Sí |
| Cajero | No | Sí | No | No | No | Sí | Descontar y devolver, si el negocio lo activa | No |
| Bodeguero | No | Sí | No | No | Sí | No | No | No |
| Vendedor | No | Sí | No | No | No | No | No | No |

El dueño puede gestionar a todos los usuarios, menos su propia cuenta. El administrador solo a cajeros, bodegueros y vendedores.

## Escribir precios y cantidades

**Dinero en pantalla:** escribe solo los números. El sistema agrega los puntos de miles mientras escribes: `500000` se ve `500.000`. Los centavos van con coma, como `1.500,50`. Aplica a precio, costo, dinero de caja, pagos y descuentos.

**Archivos CSV y cantidades:** van **sin separador de miles**, como `1500` o `1500,50`. Ahí un valor como `1.500` se rechaza, porque podría significar mil quinientos o uno y medio. Las cantidades admiten hasta 3 decimales con coma, como `0,250` o `1,250`: en la caja, las devoluciones, los ajustes de inventario, el stock mínimo y la importación. Con punto, `1.250` se sigue rechazando.

## Crear y editar productos

**Quién puede:** dueño y administrador. Ve a **Productos** y usa **Nuevo producto**.

| Campo | Notas |
|---|---|
| Nombre | No se puede repetir en el mismo negocio |
| Categoría | Opcional. Se crean en **Productos → Categorías** |
| Impuesto | Cada negocio empieza con IVA 19%, IVA 5% y Sin IVA. Confirma con tu contador cuál corresponde a cada producto |
| Unidad | Unidad, kilogramo, gramo, litro, mililitro, metro, caja o paca |
| Controlar inventario | Desmárcalo en lo que no lleva existencias, como un servicio |
| Precio libre en la caja | El cajero escribe el precio y qué vendió. Lo usa el producto **Varios** |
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

## Vender en la caja

Disponible en los negocios con la función de venta en mostrador, como el perfil Tienda. Pueden vender el dueño, el administrador y el cajero.

### Abrir la caja

1. Entra a **Caja** y luego a **Abrir o cerrar caja**.
2. Escribe el dinero inicial y pulsa **Abrir**.

Abrir la caja requiere conexión. Ábrela antes de empezar, aunque el internet sea inestable.

### Agregar o desactivar cajas

El dueño y el administrador lo hacen en **Panel → Administrar cajas** (también desde **Configurar ventas**).

- **Agregar caja:** escribe el nombre y pulsa **Agregar caja**. Recibe la siguiente serie (C2, C3…), que numera sus recibos y no cambia nunca. No puede haber dos cajas con el mismo nombre.
- **Cambiar el nombre:** escribe el nuevo y pulsa **Guardar**. La serie sigue igual.
- **Desactivar:** la caja deja de aparecer para vender y abrir turno, pero sus ventas y cierres se conservan. Solo se puede con el turno cerrado, y siempre queda al menos una caja activa. Si un equipo vendió sin internet en esa caja, esas ventas se aceptan al volver la conexión y quedan por revisar.
- Las cajas no se borran. **Activar** la devuelve a la caja.

### Registrar una venta

1. Escanea el código de barras, o escribe el nombre o el SKU. Escanear otra vez el mismo producto suma uno a la cantidad. La búsqueda muestra las existencias; sin conexión, son las de la última actualización.
2. Ajusta la cantidad si hace falta. Un peso se escribe con coma, como `1,250`.
3. Elige el medio de pago. Si dejas el valor vacío, se entiende que paga exacto. En efectivo, escribe lo recibido y verás el cambio.
4. Si paga con dos medios, usa **Agregar otro medio**. Solo el efectivo puede dar cambio.
5. Pulsa **Cobrar**. Aparece el recibo, que puedes imprimir.

Los descuentos se escriben por producto, como valor en pesos. El dueño y el administrador siempre pueden darlos. El cajero, solo si el negocio lo permite y hasta su porcentaje máximo. Por defecto piden un motivo.

### Vender algo que no está creado: Varios

Cada negocio empieza con el producto **Varios**, sin inventario y con IVA 19%.

1. Busca `varios` y elígelo.
2. Escribe **Qué se vendió**, como `Pila AA`, y el **Precio**.
3. Cobra como siempre. El recibo dice `Varios: Pila AA`.

Cada Varios es una línea aparte. Funciona sin internet. El dueño puede cambiar su impuesto, desactivarlo o marcar otros productos con **Precio libre en la caja**. Como no tiene costo, no cuenta en la ganancia, y el resumen del día muestra cuánto se vendió así.

### Vender sin internet

La franja superior siempre muestra si hay conexión y cuántas ventas faltan por subir.

- **Prepara cada equipo con internet:** debe haber abierto `/caja` al menos una vez, con la caja ya abierta.
- **Sin conexión:** se puede vender, recibir el dinero y entregar el recibo. Las ventas se guardan en el equipo y sobreviven a cerrar el navegador o apagarlo.
- **Al volver la conexión:** suben solas, en orden y sin duplicarse.
- **Con otro cajero:** las ventas pendientes solo suben cuando vuelve a entrar quien las hizo, en ese mismo equipo. **No borres los datos del navegador** con ventas pendientes: se perderían.
- **Sin conexión no se puede:** abrir ni cerrar la caja, ver ventas, anular, devolver ni cambiar precios.

Una venta hecha sin conexión siempre se acepta, porque ya se cobró. Si algo no cuadra, como un precio que cambió o falta de existencias, queda **Por revisar**.

### Si el servidor rechaza una venta

Aparece en **Ventas que el servidor no aceptó**, con el motivo. No cuenta en la caja ni en el inventario, y sigue guardada en el equipo.

- **Reintentar:** la envía de nuevo, si ya se resolvió el problema.
- **Reabrir:** lleva sus productos a la venta actual para registrarla otra vez, con los precios de hoy. Sale de la lista cuando la nueva queda registrada. No le cobres otra vez al cliente.

### Retiros e ingresos de efectivo

En **Abrir o cerrar caja** registra el dinero que sacas o metes durante el turno, con su motivo. Entra en la cuenta del cierre.

### Cerrar la caja

1. Espera a que la franja diga **Todo sincronizado**. Con ventas por subir, este equipo no deja cerrar.
2. Haz el cierre del datáfono.
3. Llena un campo por cada medio que recibe el negocio. Son obligatorios: escribe 0 si no hubo.
   - **Dinero contado:** el efectivo de la caja. Siempre está.
   - **Total del datáfono:** el que imprime el cierre del datáfono.
   - **Total recibido por transferencia:** Nequi, Daviplata y bancos, sumados según la app de cada uno.
   - **Total recibido por otros medios:** bonos, vales u otros pagos registrados como Otro.

   Con el cierre a ciegas, que viene activado, lo esperado no se muestra antes, para que el conteo sea honesto. Si el dueño lo desactiva, la pantalla muestra **Lo esperado ahora**.
4. Pulsa **Cerrar**. Verás, por cada medio, lo esperado, lo contado y la diferencia. Lo que no cuadra dice **(no cuadra)**.

- **Efectivo esperado** = dinero inicial + efectivo recibido − cambio + ingresos − retiros − efectivo devuelto.
- **Tarjeta y transferencia esperadas** = lo cobrado por ese medio − lo devuelto por ese medio.

El dueño y el administrador ven los últimos cierres en esa misma pantalla, con la diferencia de cada medio. Los cierres hechos antes de contar por medio dicen **No se contaron**.

### Resumen del día

En **Ventas**, pulsa **Resumen del día**. Solo lo ven el dueño y el administrador. Elige el día y verás, en la zona horaria del negocio:

- **Ventas:** cuántas, lo vendido, los descuentos, las anulaciones y devoluciones, y el neto. Con varias cajas, también por caja.
- **Dinero que entró por medio de pago:** lo cobrado, menos el cambio y lo reembolsado.
- **Ganancia:** ventas sin IVA menos el costo que tenía cada producto al venderlo, ya descontado lo devuelto. Los productos vendidos sin costo se avisan aparte y no cuentan en la ganancia. Solo la ven quienes ven costos.
- **Cierres de caja** del día, con sus diferencias.

Una venta cuenta el día en que se hizo, aunque haya subido después por falta de internet. Una devolución cuenta el día en que se registró.

### Consultar, anular y devolver

En **Ventas** puedes buscar por número de recibo, filtrar las que están por revisar y abrir el detalle para reimprimir. Quien vende ve todas las ventas, sin costos. Solo dueño y administrador pueden:

- **Anular:** devuelve todo lo que falte y regresa los productos al inventario.
- **Devolver:** por cantidades, y eliges si los productos vuelven al inventario.
- **Marcar como revisada** una venta señalada.

La venta original nunca cambia. Se crea un documento nuevo con motivo, usuario y fecha. El dinero sale del turno abierto de la caja de esa venta, así que debe estar abierta.

### Cambiar un producto

Cuando el cliente trae algo y se lleva otra cosa, se hace en un solo paso:

1. Abre la venta en **Ventas** y pulsa **Cambiar productos**.
2. En **Lo que devuelve**, escribe cuánto devuelve de cada producto, el **Motivo del cambio** y si vuelve al inventario.
3. Escanea o busca lo que se lleva.
4. La caja muestra el **Saldo a favor** y lo que queda **Por pagar**. Si lo nuevo vale más, cobra la diferencia con cualquier medio. Si vale menos, muestra cuánto **Entregar al cliente en efectivo**.
5. Pulsa **Registrar cambio**. El recibo nuevo dice **Cambio de** y la venta original.

La devolución y la venta nueva quedan juntas o no queda ninguna. Pulsar otra vez después de un fallo de conexión no repite el cambio. Necesita internet. Puede hacerlo quien puede devolver, con sus mismos límites; para el cajero, el valor máximo se mide sobre el dinero que se le entrega al cliente. El saldo a favor aparece como medio **Saldo a favor de un cambio**: se compensa solo y el cierre no lo pide contar.

**Cuando el dueño no está:** si en **Configurar ventas** se activa **El cajero puede devolver productos**, el cajero ve **Devolver productos** en la venta, con su plazo y su valor máximo. Anular sigue siendo solo del dueño y del administrador. Cada devolución del cajero queda **Por revisar**, con su nombre y el motivo, salvo que el dueño lo desactive.

### Configurar ventas

En **Ventas → Configurar ventas**, el dueño y el administrador ajustan:

| Ajuste | Por defecto | Qué hace |
|---|---|---|
| Medios de pago | Todos | Los que la caja ofrece para cobrar y devolver, y los que se cuentan al cerrar. El efectivo siempre está |
| Cierre a ciegas | Sí | Quien cierra no ve lo esperado antes de contar |
| El cajero puede dar descuentos | No | Le muestra el campo de descuento en la caja |
| Descuento máximo del cajero, en porcentaje | Vacío | Sobre el valor de la venta antes de descuentos. Vacío, sin tope. Sin conexión, un descuento mayor se acepta y queda por revisar |
| Exigir el motivo de cada descuento | Sí | Para todos, también el dueño |
| Zona horaria del negocio | America/Bogota | Qué es "hoy" en el resumen y en el plazo de devoluciones, y la hora de recibos y listados |
| Redondeo de productos por peso | Hacia abajo, a $ 50 | En cantidades con decimales (0,333 kg), el valor baja al múltiplo para no cobrar centavos: $ 6.293,70 se cobran $ 6.250. Las cantidades enteras no cambian. También puede ser a $ 100, al peso o sin redondeo. Si lo cambias, las cajas abiertas lo toman al siguiente cobro. Los precios que no terminan en 00 o 50 pueden dejar cambios de $ 10 |
| Permitir vender sin existencias | Sí | La venta se registra y queda por revisar. Si lo desactivas, la caja la rechaza cuando hay conexión |
| Exigir que el cajero escriba qué vendió | Sí | En productos con precio libre, como Varios |
| Revisar las ventas de precio libre por encima de | Vacío | La venta se registra y queda por revisar. Vacío no revisa ninguna |
| El cajero puede devolver productos | No | Le permite devolver sin el dueño. No le permite anular |
| Plazo en días | 30 | Hasta cuántos días después de la venta puede devolver el cajero. 0 es solo el mismo día, en la zona horaria del negocio |
| Valor máximo por devolución | Vacío | Lo máximo que el cajero puede devolver de una vez. Vacío, sin límite |
| Dejar por revisar cada devolución del cajero | Sí | El dueño la ve en **Ventas → Solo por revisar** |
| Permitir cambios de producto | Sí | Muestra **Cambiar productos** en cada venta |
| Si lo nuevo vale menos, entregar la diferencia en efectivo | Sí | Si lo desmarcas, lo nuevo debe valer al menos lo devuelto |

### Lo provisional

El recibo **no es una factura electrónica** y la numeración puede tener saltos. El IVA se separa y se redondea por línea. Estas reglas están por confirmar con un contador.

### Usar la caja sin internet en tu computador

El modo sin conexión solo funciona con la versión compilada (`npm run build` y `npm start`), no con `npm run dev`.

## Lo que aún no se puede hacer

- Registrar compras a proveedores (etapa 4). Por ahora, una compra se registra como ajuste de entrada.
- Trasladar existencias entre bodegas.
- Actualizar productos existentes por importación, o subir fotos de productos.
- Cambiar la tasa de un impuesto. Desactívalo y crea otro.
- Cambiar el rol de un usuario, o restablecer la contraseña de un administrador de plataforma.
- Cambiar la contraseña de un administrador de plataforma, o consultar su auditoría, desde una pantalla.
- Crear más sucursales o bodegas, o cambiar sus nombres. Las cajas sí: ver **Agregar o desactivar cajas**.
- Activar o desactivar funciones de un negocio desde una pantalla.
- Consultar la auditoría desde una pantalla. Ya se registra en la base de datos.
- Entrar por subdominio o dominio propio. Hoy se entra con el código del negocio.
- Abrir o cerrar la caja sin conexión.
- Emitir factura electrónica.
