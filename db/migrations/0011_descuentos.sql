-- Descuentos por negocio. El dueño y el administrador siempre pueden descontar, sin tope.
alter table tenants add column cajero_descuenta boolean not null default false;
-- Porcentaje máximo sobre el valor de la venta antes de descuentos. Vacío, sin tope.
alter table tenants add column descuento_maximo_cajero numeric(5, 2)
  check (descuento_maximo_cajero > 0 and descuento_maximo_cajero <= 100);
alter table tenants add column motivo_descuento_obligatorio boolean not null default true;
grant update (cajero_descuenta, descuento_maximo_cajero, motivo_descuento_obligatorio) on tenants to pos_app;
