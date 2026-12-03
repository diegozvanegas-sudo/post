# Piloto de un día en una tienda

El objetivo es cumplir el criterio de cierre de la etapa 3: una tienda opera un día completo y su caja cuadra.

## Decidir antes de empezar

**¿Cuántos equipos van a vender?**

| Caso | Cómo correrlo |
|---|---|
| Un solo computador en la tienda | Se puede hacer sin publicar nada: `npm run build` y `npm start` en ese equipo, entrando por `http://localhost:3000`. Solo ese equipo tiene acceso. |
| Más de un equipo, o un celular | Hay que publicarlo con HTTPS. Ver [DESPLIEGUE.md](DESPLIEGUE.md). Por `http://` y la dirección de la red local no funcionan ni el inicio de sesión ni la venta sin conexión. |

**¿Qué dice el contador?** El recibo no es factura electrónica. Si el negocio está obligado a facturar electrónicamente, usa este sistema en paralelo con su facturación actual durante el piloto.

## Preparar (unos días antes)

1. Agrega `POS_CLAVE_DOBLE_FACTOR` al `.env` (ver [DESPLIEGUE.md](DESPLIEGUE.md)), crea tu administrador y entra a `/plataforma`. La primera vez activas el doble factor con una app en tu celular; guarda los códigos de respaldo.
2. Crea el negocio y entrégale al dueño su contraseña temporal por un medio seguro.
3. Con el dueño: crea un usuario cajero y configura el encabezado y el pie del recibo en **Marca**.
4. Carga los productos con **Productos → Importar**, usando la plantilla.
5. Cuenta el inventario y regístralo con ajustes de entrada. Si no alcanzas, empieza por los productos que más se venden. Lo que no se cargue saldrá como **Sin existencias**, y sus ventas quedarán por revisar.
6. Decide en **Ventas → Configurar ventas** si se permite vender sin existencias. Para el piloto, déjalo permitido.
7. Si la tienda vende por peso, confirma con el dueño el redondeo en **Configurar ventas**. Por defecto, cada línea por peso baja al múltiplo de $ 50 ($ 6.293,70 se cobran $ 6.250). Los precios que no terminan en 00 o 50 ($ 2.990) pueden dejar cambios de $ 10; eso se corrige con los precios.

## Ensayar (el día anterior, en el equipo de la tienda)

Marca cada punto. Si uno falla, resuélvelo antes del piloto.

- [ ] El lector de códigos agrega el producto al escanear.
- [ ] La impresora saca el recibo legible y del ancho correcto.
- [ ] Una venta en efectivo muestra el cambio correcto.
- [ ] Con la caja abierta, abre `/caja` con internet, espera unos segundos y **quita el internet**.
- [ ] Recarga la página: la caja abre y dice "Sin conexión".
- [ ] Haz una venta sin conexión y cierra el navegador.
- [ ] Vuelve a abrir, reconecta y comprueba que diga "Todo sincronizado".
- [ ] Anula las ventas de ensayo y cierra la caja, para empezar limpio.
- [ ] Haz un respaldo y guárdalo fuera de ese equipo.

## El día del piloto

**Al abrir**

1. Abre la caja **con internet**, contando el dinero inicial. Sin internet no se puede abrir.
2. Ten a mano talonario o cuaderno, como plan B y para comparar al final.

**Durante el día**

- Registra cada retiro o gasto de efectivo en **Abrir o cerrar caja**, con su motivo.
- No borres los datos del navegador ni cierres la sesión con ventas por sincronizar.
- Si cambia el cajero, cada uno entra con su usuario. Las ventas pendientes de uno solo suben cuando vuelve a entrar en ese equipo.
- En un momento tranquilo, corta el internet unos minutos y haz una venta real.
- Anota todo lo que frene al cajero o lo que tenga que preguntar.

**Al cerrar**

1. Espera a que diga **Todo sincronizado**.
2. Haz el cierre del datáfono y suma lo recibido en Nequi, Daviplata y bancos.
3. Cuenta el efectivo y cierra la caja con los tres valores.
4. Si hay diferencia, búscala en los retiros, las devoluciones y las ventas de ese medio.
5. Abre **Ventas** y luego **Resumen del día**, y compáralo con el talonario o cuaderno.
6. Revisa en **Ventas** las que estén **Por revisar**.
7. Cuenta de 5 a 10 productos y compáralos con **Inventario**.
8. Haz un respaldo.

## Qué hacer si algo falla

| Problema | Qué hacer |
|---|---|
| Se fue el internet | Sigue vendiendo. Las ventas suben solas al volver. |
| Amaneció sin internet y la caja está cerrada | No se puede abrir. Vende en el talonario y regístralo después. Este es el límite conocido más serio. |
| Un cajero olvidó su contraseña | El dueño la restablece en **Usuarios**. Cierra su sesión: si tiene ventas pendientes, suben cuando entre otra vez. |
| El dueño olvidó su contraseña | El administrador la restablece en `/plataforma`. |
| Aparece "Ventas que el servidor no aceptó" | No cuentan en la caja. Usa **Reintentar** si ya se resolvió el problema, o **Reabrir** para registrarla de nuevo. No le cobres otra vez al cliente. |
| No deja cerrar por ventas pendientes | Conecta el equipo y espera. Si no suben, revisa si la sesión venció y vuelve a entrar. |
| Se dañó el equipo con ventas sin subir | Esas ventas se pierden. Regístralas desde los recibos impresos. |

## Cómo saber si pasó

- [ ] No se perdió ni se duplicó ninguna venta, comparando con el talonario.
- [ ] La diferencia de caja es cero, o tiene explicación.
- [ ] Las existencias contadas coinciden, o la diferencia tiene explicación.
- [ ] El cajero trabajó sin ayuda después de la primera hora.

Anota el resultado y lo que frenó al cajero en [ESTADO_PROYECTO.md](ESTADO_PROYECTO.md). Eso define qué se construye después.
