# Plan comercial

**Estado:** propuesta del 2026-11-02, sin aprobar. El modelo comercial sigue siendo una decisión pendiente del dueño. Los precios y metas son hipótesis para validar con tiendas reales.

## La idea en una frase

Un punto de venta sencillo para tiendas de accesorios de la zona: sigue vendiendo cuando se va el internet, y le dice al dueño cuánta plata y mercancía debería haber.

## Qué falta antes de cobrar

No conviene cobrar hasta cerrar estos puntos, en este orden:

| # | Qué falta | Por qué bloquea |
|---|---|---|
| 1 | **Saber qué exige la DIAN a estas tiendas** | Si la tienda debe emitir POS electrónico o factura electrónica, este recibo no le sirve como documento oficial. **Es el mayor riesgo del negocio.** |
| 2 | Un piloto gratis que salga bien | Sin él no hay caso real que mostrar. Ver [PILOTO.md](PILOTO.md). |
| 3 | Publicar con HTTPS y respaldos automáticos | Ya hay datos de otros en tus manos. Ver [DESPLIEGUE.md](DESPLIEGUE.md). |
| 4 | Doble factor para administradores de plataforma | Un administrador puede entrar a cualquier negocio restableciendo la contraseña del dueño. |
| 5 | Contrato de servicio y política de datos | Hay datos de negocios y de sus empleados. Revísalo con un abogado, incluida la ley de datos personales. |
| 6 | Cuadre de Nequi y tarjeta, y resumen de ventas | Son las dos cosas que más va a pedir un dueño. Ver [CASOS_REALES.md](CASOS_REALES.md). |

### Las dos salidas al tema DIAN

Según lo que diga el contador:

- **Si tus tiendas objetivo no están obligadas:** se vende como control de caja e inventario, dejando claro que no es factura.
- **Si sí están obligadas:** integra un proveedor tecnológico autorizado, como indica el [SUPERPROMPT](../SUPERPROMPT.md), o véndelo como complemento a la facturación que ya usan. Construirlo por tu cuenta no es recomendable.

## A quién venderle

**Primero:** tiendas de accesorios de la zona con 1 a 3 empleados, que hoy llevan todo en cuaderno o Excel, y cuyo dueño no siempre está en el local.

**Después:** otras tiendas pequeñas de la misma zona. La distribuidora va cuando exista la etapa 5, y mientras tanto no se le vende.

**A quién no:** quien ya use un sistema con facturación y esté contento, ni quien necesite IMEI o garantías por pieza. Hoy el sistema no lo hace.

## Qué dolor vende

No se vende "un software". Se vende esto:

| Dolor del dueño | Lo que ofrece hoy |
|---|---|
| "No sé si me están robando" | Cierre a ciegas, faltante señalado, auditoría de descuentos y anulaciones |
| "No sé cuánta mercancía tengo" | Cada unidad se explica con un movimiento |
| "Se va el internet y paro" | Sigue vendiendo y sube solo después |
| "Me toca estar en el local" | **Todavía a medias:** falta el resumen de ventas para verlo desde el celular |

Es honesto decir qué no hace: no es factura electrónica, no maneja IMEI y no tiene contabilidad.

## Precio propuesto

Precios de la competencia encontrados, que **no son confiables** porque las fuentes no coinciden entre sí y varias son de los propios proveedores. Verifícalos en sus páginas oficiales antes de decidir:

| Producto | Rango mensual reportado (COP) |
|---|---|
| Alegra | Entre unos 17.900 y 179.900 |
| Loggro | Entre unos 30.000 y 253.990 |
| Siigo | Desde unos 80.000 hasta unos 191.327 |

Estos productos suelen incluir facturación electrónica, y este no. Por eso debe costar menos o servir de complemento.

**Hipótesis a validar:**

| Concepto | Valor | Nota |
|---|---|---|
| Piloto | Gratis, de 30 a 60 días | A cambio de opiniones y permiso para contar el caso |
| Plan por tienda | $ 49.000 al mes | Incluye una caja y soporte por WhatsApp |
| Puesta en marcha | $ 150.000, una vez | Cargar productos, conteo inicial y capacitación presencial |
| Precio de fundador | $ 39.000 al mes durante 12 meses | Para las primeras 5 tiendas |

No lo fijes sin antes hacer esta pregunta en 10 tiendas: "¿pagarías $ 49.000 al mes por esto?". Si todas dicen que sí de inmediato, está barato.

**Cómo calcular si da plata**, con tus costos reales, que aún no están definidos:

```text
Tiendas para no perder = costos fijos al mes / (precio al mes − costo variable por tienda)
```

Ejemplo solo ilustrativo: con $ 300.000 de costos fijos y $ 5.000 de costo por tienda, a $ 49.000 son 7 tiendas. Cuenta también tus horas de soporte, que al principio serán el mayor costo.

## Cómo funcionaría

**Para ti (un solo sistema, muchas tiendas):**

1. Visitas la tienda y haces una demostración en tu celular o portátil.
2. Si acepta, creas el negocio en `/plataforma`.
3. Conviertes su Excel o lista y lo importas.
4. Haces con el dueño el conteo inicial y capacitas al cajero en 30 minutos.
5. Acompañas el primer día, siguiendo [PILOTO.md](PILOTO.md).
6. Cobras cada mes por transferencia o Nequi. Es manual al principio.
7. Si no paga, avisas y después desactivas el negocio en `/plataforma`. Sus datos se conservan.

Agregar una tienda no requiere instalar nada: es otro negocio en el mismo sistema, con su marca y sus datos separados.

**Para la tienda:**

- Solo necesita un computador o tableta con Chrome. El lector de códigos y la impresora son opcionales y corren por su cuenta.
- El cajero abre la caja, vende y cierra.
- El dueño revisa cierres, diferencias e inventario desde cualquier parte.

## Etapas de venta

| Fase | Qué hacer | Meta para seguir |
|---|---|---|
| 0. Validar | Hablar con el contador y con 10 tiendas | Respuesta DIAN clara y 3 tiendas interesadas |
| 1. Piloto | 1 tienda gratis, luego hasta 3 | La caja cuadra y siguen usándolo tras 30 días |
| 2. Primeros clientes | Publicar y cobrar a las primeras 5 tiendas | Al menos 3 de los pilotos aceptan pagar |
| 3. Repetir | Referidos y visitas en la zona, hasta unas 20 tiendas | Puesta en marcha en un día, y pocas consultas de soporte |
| 4. Ampliar | Otros tipos de tienda y, si hay demanda, distribuidoras | Se decide con lo aprendido |

**Lo que hay que medir:** cuántas tiendas siguen usándolo cada semana, ventas registradas por día, consultas de soporte por tienda y tiendas que cancelan.

## Qué decirle a una tienda

Para visitarla o escribirle por WhatsApp:

> Hola, [nombre]. Estoy probando un sistema de caja para tiendas de accesorios de la zona. Sirve para saber cuánta plata y mercancía debería haber cada día, y sigue vendiendo aunque se vaya el internet. Busco una tienda para probarlo gratis durante un mes. Yo le cargo los productos y lo acompaño el primer día. Todavía no reemplaza la factura electrónica. ¿Le puedo mostrar cómo funciona en 10 minutos?

**Demostración de 10 minutos:** vende con cambio, corta el internet y sigue vendiendo, reconecta, cierra la caja con un faltante y muéstrale cómo se ve. Ese momento del faltante es el que más vende.

**Objeciones comunes:**

| Dicen | Respuesta |
|---|---|
| "Ya llevo todo en el cuaderno" | Sigue con él durante la prueba y comparamos al final del día. |
| "¿Y si se va el internet?" | Te lo muestro ahora mismo: lo desconecto y sigo vendiendo. |
| "¿Me sirve como factura?" | No. Sirve para controlar tu negocio; lo de la DIAN sigue como lo tienes. |
| "No tengo tiempo de cargar productos" | Me pasas la lista y lo hago yo. |
| "¿Y si dejo de pagar?" | Te lo desactivo, pero tus datos se conservan. |

## Riesgos del negocio

| Riesgo | Qué hacer |
|---|---|
| La DIAN obliga a estas tiendas a emitir documento electrónico | Resolverlo primero; define si se integra un proveedor |
| Se pierden datos o se cae el sistema | Respaldos probados y aviso de caídas antes de cobrar |
| Una sola persona da todo el soporte | Limitar el número de tiendas a lo que puedas atender |
| Una tienda deja ventas sin subir y pierde el equipo | Explicarlo en la capacitación; revisar que sincronice cada día |
| Las grandes marcas bajan precios | Competir por acompañamiento local y sencillez, no por precio |

## Próximas acciones

1. Esta semana: enviar las preguntas al contador.
2. Esta semana: visitar 5 tiendas con el mensaje de arriba, sin vender todavía, solo preguntando.
3. Con la respuesta del contador: decidir la salida DIAN y elegir la tienda piloto.
4. Después del piloto: decidir el precio y construir lo que más hayan pedido.
