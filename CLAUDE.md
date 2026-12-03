# POS multi-tenant para pymes

Lee `SUPERPROMPT.md` y `docs/ESTADO_PROYECTO.md` antes de cada tarea. Lee el resto de `docs/` solo si la tarea lo requiere.

## Reglas esenciales

- Pide aprobación antes de modificar código existente, esquema de datos, permisos o flujos de venta, caja e inventario.
- Pide aprobación antes de hacer commits, pushes, despliegues u operaciones destructivas.
- `/plataforma` usa `pos_plataforma` y no puede leer datos internos de los negocios. La web nunca usa `pos_admin`.
- Ningún tenant puede acceder a datos de otro. El `tenant_id` sale de la sesión, nunca del cliente.
- El dinero usa valores exactos, nunca punto flotante.
- Las ventas confirmadas no se editan: se anulan o se devuelven.
- Un reintento nunca duplica una venta o un cobro.
- No digas que algo funciona sin haberlo probado.
- Actualiza `docs/ESTADO_PROYECTO.md` tras cada tarea importante.
- Responde en español claro.
- En modo producción, `/plataforma` exige `POS_CLAVE_DOBLE_FACTOR` en `.env`. Los recorridos de Chrome se corren con `npm run test:navegador`, `test:casos`, `test:etapas` y `test:minimercado`, después de `npm run build`.
