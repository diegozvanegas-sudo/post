-- Medios de pago por negocio y cierre configurable.
-- El efectivo siempre está: de él sale el cambio y la base de la caja.
alter table tenants add column medios_pago text[] not null default array['efectivo', 'tarjeta', 'transferencia', 'otro']
  check (medios_pago <@ array['efectivo', 'tarjeta', 'transferencia', 'otro'] and 'efectivo' = any (medios_pago));
-- Con el cierre a ciegas, quien cierra no ve lo esperado antes de contar.
alter table tenants add column cierre_a_ciegas boolean not null default true;
grant update (medios_pago, cierre_a_ciegas) on tenants to pos_app;

-- El cierre cuenta cada medio activo, también "otro".
alter table conteos_cierre drop constraint conteos_cierre_medio_check;
alter table conteos_cierre add constraint conteos_cierre_medio_check check (medio in ('efectivo', 'tarjeta', 'transferencia', 'otro'));
