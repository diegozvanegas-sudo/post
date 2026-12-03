-- Redondeo de las líneas vendidas por peso u otra cantidad fraccionada, en pesos colombianos.
-- En efectivo no hay monedas para centavos ni menores de 50: el valor de la línea baja al múltiplo, a favor del cliente.
-- 0 es sin redondeo. Provisional hasta confirmarlo con un contador.
alter table tenants add column redondeo_fraccion integer not null default 50 check (redondeo_fraccion in (0, 1, 50, 100));
grant update (redondeo_fraccion) on tenants to pos_app;

-- Cada venta guarda con qué múltiplo se calculó, para devolver y cambiar con la misma cuenta.
-- Las ventas anteriores no se redondearon.
alter table ventas add column redondeo_fraccion integer not null default 0 check (redondeo_fraccion in (0, 1, 50, 100));
