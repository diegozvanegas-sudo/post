# Pruebas

## Cómo ejecutarlas

Con Docker abierto y la base encendida (`npm run db:subir`):

```powershell
npm test
npm run typecheck
npm run lint
npm run build
```

`npm test` borra y vuelve a crear la base `pos_test`, y se niega a correr sobre otra base. No toca los datos de `pos`.

## Últimos resultados (2026-11-01)

| Verificación | Resultado |
|---|---|
| `npm test` | 121 de 121 superadas |
| `npm run typecheck` | Sin errores |
| `npm run lint` | Sin errores ni advertencias |
| `npm run build` | Compila |
| Recorrido en Chrome real, sin ventana: etapa 1 | 26 de 26 comprobaciones superadas |
| Recorrido en Chrome real, sin ventana: etapa 2 | 37 de 37 comprobaciones superadas |
| Recorrido en Chrome real, sin ventana: plataforma | 28 de 28 comprobaciones superadas |

## Pruebas automatizadas

| Archivo | Qué cubre |
|---|---|
| [tests/aislamiento.test.ts](../tests/aislamiento.test.ts) | Rol sin privilegios, políticas en toda tabla con `tenant_id`, lectura, escritura y referencias entre negocios, auditoría inmutable |
| [tests/sesiones.test.ts](../tests/sesiones.test.ts) | Entrada, rechazo, entrada por otro negocio, bloqueo, vencimiento, cierre, usuarios y negocios desactivados |
| [tests/negocio.test.ts](../tests/negocio.test.ts) | Creación de negocios, marca, contraste, intentos de inyección, permisos, usuarios y auditoría |
| [tests/catalogo.test.ts](../tests/catalogo.test.ts) | Decimales exactos, CSV, productos, variantes, permisos y costos, movimientos, salidas simultáneas, reintentos e importación todo o nada |
| [tests/plataforma.test.ts](../tests/plataforma.test.ts) | Separación entre roles y sesiones, creación todo o nada, desactivación inmediata, contraseña temporal y cambio de contraseña |

## Recorrido en navegador

Se ejecutó contra la versión compilada, con scripts temporales que **no están en el repositorio**, de modo que no se repiten con `npm test`. Comprobó, en la etapa 1:

- Redirección sin sesión y negocio inexistente.
- Dos negocios con color, tipografía y tema distintos, sin ver datos del otro.
- Cookie `httpOnly` y `SameSite=Lax`.
- Rechazo de colores ilegibles, y que un error conserva lo escrito salvo la contraseña.
- Creación de un cajero, que no puede entrar a configuración ni por enlace directo.
- Expulsión inmediata al desactivar un usuario, y cierre de sesión.
- Sin desbordes a 375 px de ancho.

En la etapa 2:

- Plantilla, importación con errores, revisión e importación real.
- Crear y editar productos, cambiar precios y agregar variantes.
- Búsqueda por código de barras, y error 404 con direcciones inválidas.
- Ajustes, rechazo de salidas sin existencias, historial y filtro de existencias bajas.
- La distribuidora no ve ni abre productos de la tienda.
- El cajero ve precios, pero los costos no llegan a su navegador, y no entra a edición ni a inventario.
- Sin desbordes a 375 px y sin errores en la consola.

En la administración de plataforma:

- Un dueño con sesión no entra a `/plataforma`, y una sesión de plataforma no abre un negocio.
- Cookie `httpOnly`, `Strict`, limitada a `/plataforma` y de 8 horas.
- Crear un negocio, con código repetido rechazado, y contraseña temporal que no reaparece al recargar.
- El dueño no puede abrir ninguna pantalla hasta cambiarla, y luego usa su panel.
- Desactivar y reactivar un negocio con efecto inmediato.

Los recorridos de las etapas 1 y 2 no se repitieron después de este cambio. Su cobertura de servicios sí, con `npm test`.

Estos recorridos encontraron errores que las pruebas de servicio no veían, todos corregidos:

- Etapa 1: desborde de la tabla de usuarios en celular, y pérdida de lo escrito en un formulario tras un error.
- Etapa 2: **no se podían crear productos desde la pantalla**, porque el formulario no enviaba un campo que el validador exigía.

Por eso, llevar estos recorridos al repositorio es la siguiente mejora de pruebas.

## Sin verificar

- Tabletas, navegadores distintos de Chrome y lectores de pantalla.
- Carga real de un logo.
- Lector de códigos de barras físico.
- Un CSV guardado directamente desde Excel. Se probaron el formato de la plantilla y la lectura de Windows-1252, pero no un archivo real de Excel.
- Archivos cercanos al límite de 1 MB o 5.000 filas.
- Rendimiento con muchos negocios o usuarios simultáneos.
- Despliegue en producción y cookie `secure` sobre HTTPS real.
- Pruebas automatizadas de interfaz: añadir Playwright al proyecto queda pendiente.
