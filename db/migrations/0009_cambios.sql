-- Cambio de producto en un solo paso: una devolución y una venta nueva en la misma transacción.
-- El saldo a favor viaja con el medio interno "cambio": entra en la devolución y sale en la venta nueva,
-- así que se compensa solo y el cierre no lo cuenta. Solo la diferencia mueve dinero real.
alter table pagos_venta drop constraint pagos_venta_medio_check;
alter table pagos_venta add constraint pagos_venta_medio_check
  check (medio in ('efectivo', 'tarjeta', 'transferencia', 'otro', 'cambio'));

alter table devoluciones drop constraint devoluciones_medio_reembolso_check;
alter table devoluciones add constraint devoluciones_medio_reembolso_check
  check (medio_reembolso in ('efectivo', 'tarjeta', 'transferencia', 'otro', 'cambio'));

-- La venta nueva apunta a la devolución que la originó. Una devolución origina como máximo una venta.
alter table ventas add column cambio_de uuid;
alter table ventas add constraint ventas_cambio_de_fk foreign key (tenant_id, cambio_de) references devoluciones (tenant_id, id);
create unique index ventas_un_cambio on ventas (tenant_id, cambio_de) where cambio_de is not null;

alter table tenants add column permitir_cambios boolean not null default true;
alter table tenants add column cambio_devuelve_dinero boolean not null default true;
grant update (permitir_cambios, cambio_devuelve_dinero) on tenants to pos_app;
