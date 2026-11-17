-- Devoluciones con el dueño ausente: cada negocio decide si el cajero puede devolver, y con qué límites.
-- El dueño y el administrador siguen devolviendo y anulando sin límites. Anular sigue siendo solo de ellos.
alter table tenants add column cajero_devuelve boolean not null default false;
alter table tenants add column plazo_devolucion_cajero_dias integer not null default 30
  check (plazo_devolucion_cajero_dias between 0 and 3650);
alter table tenants add column tope_devolucion_cajero numeric(14, 2) check (tope_devolucion_cajero > 0);
alter table tenants add column revisar_devoluciones_cajero boolean not null default true;

grant update (cajero_devuelve, plazo_devolucion_cajero_dias, tope_devolucion_cajero, revisar_devoluciones_cajero) on tenants to pos_app;
