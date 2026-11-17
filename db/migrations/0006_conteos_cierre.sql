-- Cierre por medio de pago: además del efectivo, se cuadran el datáfono y las transferencias (Nequi, Daviplata, bancos).
-- Los cierres anteriores siguen leyéndose de turnos_caja, que conserva el conteo de efectivo.
create table conteos_cierre (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  turno_id uuid not null,
  medio text not null check (medio in ('efectivo', 'tarjeta', 'transferencia')),
  esperado numeric(14, 2) not null,
  contado numeric(14, 2) not null check (contado >= 0),
  diferencia numeric(14, 2) not null,
  check (diferencia = contado - esperado),
  unique (tenant_id, turno_id, medio),
  foreign key (tenant_id, turno_id) references turnos_caja (tenant_id, id)
);

alter table conteos_cierre enable row level security;
alter table conteos_cierre force row level security;
create policy aislamiento_tenant on conteos_cierre
  using (tenant_id = tenant_actual()) with check (tenant_id = tenant_actual());

-- Un conteo, como una venta, no se edita ni se borra.
grant select, insert on conteos_cierre to pos_app;
