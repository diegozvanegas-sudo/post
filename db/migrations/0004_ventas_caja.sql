-- Etapa 3: venta en mostrador, caja por turnos, devoluciones y venta sin internet.
-- Ventas, pagos y devoluciones solo admiten agregar y consultar: una venta confirmada no se edita.
-- El identificador de la venta nace en el dispositivo, y es lo que hace seguro reintentarla.

alter table tenants add column vender_sin_existencias boolean not null default true;
grant update (vender_sin_existencias) on tenants to pos_app;

alter table cajas
  add column serie text check (serie ~ '^[A-Z0-9]+$'),
  add column siguiente_numero bigint not null default 1 check (siguiente_numero > 0),
  add column siguiente_devolucion bigint not null default 1 check (siguiente_devolucion > 0);

update cajas c set serie = 'C' || o.posicion
from (select id, row_number() over (partition by tenant_id order by creado_en, id) as posicion from cajas) o
where o.id = c.id;

create function asignar_serie_caja() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.serie is null then
    select 'C' || (count(*) + 1) into new.serie from cajas where tenant_id = new.tenant_id;
  end if;
  return new;
end;
$$;
create trigger cajas_serie before insert on cajas for each row execute function asignar_serie_caja();

alter table cajas alter column serie set not null;
alter table cajas add constraint cajas_serie_unica unique (tenant_id, serie);

alter table movimientos_inventario drop constraint movimientos_inventario_tipo_check;
alter table movimientos_inventario add constraint movimientos_inventario_tipo_check
  check (tipo in ('inicial', 'ajuste', 'venta', 'devolucion'));

create table turnos_caja (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  caja_id uuid not null,
  base numeric(14, 2) not null check (base >= 0),
  abierto_por uuid not null,
  abierto_en timestamptz not null default now(),
  cerrado_por uuid,
  cerrado_en timestamptz,
  esperado numeric(14, 2),
  contado numeric(14, 2) check (contado >= 0),
  diferencia numeric(14, 2),
  notas_cierre text,
  unique (tenant_id, id),
  foreign key (tenant_id, caja_id) references cajas (tenant_id, id),
  foreign key (tenant_id, abierto_por) references usuarios (tenant_id, id),
  foreign key (tenant_id, cerrado_por) references usuarios (tenant_id, id)
);
create unique index turnos_uno_abierto on turnos_caja (tenant_id, caja_id) where cerrado_en is null;

-- Ingresos y retiros de efectivo durante el turno.
create table movimientos_caja (
  id uuid not null,
  tenant_id uuid not null,
  turno_id uuid not null,
  tipo text not null check (tipo in ('ingreso', 'retiro')),
  valor numeric(14, 2) not null check (valor > 0),
  motivo text not null check (length(trim(motivo)) > 0),
  usuario_id uuid not null,
  creado_en timestamptz not null default now(),
  primary key (tenant_id, id),
  foreign key (tenant_id, turno_id) references turnos_caja (tenant_id, id),
  foreign key (tenant_id, usuario_id) references usuarios (tenant_id, id)
);

-- Cada dispositivo numera con su propio rango, para que dos cajas nunca repitan número sin conexión.
create table rangos_consecutivos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  caja_id uuid not null,
  dispositivo_id uuid not null,
  desde bigint not null check (desde > 0),
  hasta bigint not null,
  creado_en timestamptz not null default now(),
  check (hasta >= desde),
  foreign key (tenant_id, caja_id) references cajas (tenant_id, id)
);
create index rangos_por_dispositivo on rangos_consecutivos (tenant_id, caja_id, dispositivo_id);

create table ventas (
  id uuid not null,
  tenant_id uuid not null,
  caja_id uuid not null,
  turno_id uuid not null,
  bodega_id uuid not null,
  usuario_id uuid not null,
  serie text not null,
  numero bigint not null,
  origen text not null check (origen in ('en_linea', 'sin_conexion')),
  base numeric(14, 2) not null check (base >= 0),
  impuesto numeric(14, 2) not null check (impuesto >= 0),
  descuento numeric(14, 2) not null check (descuento >= 0),
  total numeric(14, 2) not null check (total >= 0),
  cambio numeric(14, 2) not null check (cambio >= 0),
  motivo_descuento text,
  vendida_en timestamptz not null,
  creado_en timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, serie, numero),
  foreign key (tenant_id, caja_id) references cajas (tenant_id, id),
  foreign key (tenant_id, turno_id) references turnos_caja (tenant_id, id),
  foreign key (tenant_id, bodega_id) references bodegas (tenant_id, id),
  foreign key (tenant_id, usuario_id) references usuarios (tenant_id, id)
);
create index ventas_fecha on ventas (tenant_id, vendida_en desc);
create index ventas_turno on ventas (tenant_id, turno_id);

-- Copia de lo vendido: un cambio posterior de precio o de impuesto no altera ventas pasadas.
create table venta_lineas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  venta_id uuid not null,
  variante_id uuid not null,
  descripcion text not null,
  controla_inventario boolean not null,
  cantidad numeric(14, 3) not null check (cantidad > 0),
  precio numeric(14, 2) not null check (precio >= 0),
  descuento numeric(14, 2) not null check (descuento >= 0),
  tasa numeric(5, 2) not null check (tasa >= 0),
  base numeric(14, 2) not null,
  impuesto numeric(14, 2) not null,
  total numeric(14, 2) not null check (total >= 0),
  costo numeric(14, 2),
  unique (tenant_id, id),
  foreign key (tenant_id, venta_id) references ventas (tenant_id, id),
  foreign key (tenant_id, variante_id) references variantes (tenant_id, id)
);
create index venta_lineas_venta on venta_lineas (tenant_id, venta_id);

create table pagos_venta (
  id bigint generated always as identity primary key,
  tenant_id uuid not null,
  venta_id uuid not null,
  medio text not null check (medio in ('efectivo', 'tarjeta', 'transferencia', 'otro')),
  valor numeric(14, 2) not null check (valor > 0),
  foreign key (tenant_id, venta_id) references ventas (tenant_id, id)
);
create index pagos_venta_venta on pagos_venta (tenant_id, venta_id);

-- Una venta que se aceptó con algo por revisar, como existencias insuficientes o un precio distinto.
create table revisiones_venta (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  venta_id uuid not null,
  motivo text not null,
  creado_en timestamptz not null default now(),
  revisada_por uuid,
  revisada_en timestamptz,
  foreign key (tenant_id, venta_id) references ventas (tenant_id, id),
  foreign key (tenant_id, revisada_por) references usuarios (tenant_id, id)
);
create index revisiones_pendientes on revisiones_venta (tenant_id, venta_id) where revisada_en is null;

-- Anular o devolver crea un documento nuevo y conserva la venta original.
create table devoluciones (
  id uuid not null,
  tenant_id uuid not null,
  tipo text not null check (tipo in ('anulacion', 'devolucion')),
  venta_id uuid not null,
  turno_id uuid not null,
  usuario_id uuid not null,
  serie text not null,
  numero bigint not null,
  motivo text not null check (length(trim(motivo)) > 0),
  medio_reembolso text not null check (medio_reembolso in ('efectivo', 'tarjeta', 'transferencia', 'otro')),
  reingresa_inventario boolean not null,
  base numeric(14, 2) not null,
  impuesto numeric(14, 2) not null,
  total numeric(14, 2) not null check (total >= 0),
  creado_en timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, serie, numero),
  foreign key (tenant_id, venta_id) references ventas (tenant_id, id),
  foreign key (tenant_id, turno_id) references turnos_caja (tenant_id, id),
  foreign key (tenant_id, usuario_id) references usuarios (tenant_id, id)
);
create unique index devoluciones_una_anulacion on devoluciones (tenant_id, venta_id) where tipo = 'anulacion';
create index devoluciones_venta on devoluciones (tenant_id, venta_id);

create table devolucion_lineas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  devolucion_id uuid not null,
  venta_linea_id uuid not null,
  cantidad numeric(14, 3) not null check (cantidad > 0),
  base numeric(14, 2) not null,
  impuesto numeric(14, 2) not null,
  total numeric(14, 2) not null check (total >= 0),
  foreign key (tenant_id, devolucion_id) references devoluciones (tenant_id, id),
  foreign key (tenant_id, venta_linea_id) references venta_lineas (tenant_id, id)
);
create index devolucion_lineas_linea on devolucion_lineas (tenant_id, venta_linea_id);

do $$
declare tabla text;
begin
  foreach tabla in array array[
    'turnos_caja', 'movimientos_caja', 'rangos_consecutivos', 'ventas', 'venta_lineas',
    'pagos_venta', 'revisiones_venta', 'devoluciones', 'devolucion_lineas'
  ] loop
    execute format('alter table %I enable row level security', tabla);
    execute format('alter table %I force row level security', tabla);
    execute format(
      'create policy aislamiento_tenant on %I using (tenant_id = tenant_actual()) with check (tenant_id = tenant_actual())',
      tabla
    );
    execute format('grant select, insert on %I to pos_app', tabla);
  end loop;
end $$;

-- Lo único que cambia después de creado: el cierre del turno y la marca de revisión.
grant update (cerrado_por, cerrado_en, esperado, contado, diferencia, notas_cierre) on turnos_caja to pos_app;
grant update (revisada_por, revisada_en) on revisiones_venta to pos_app;
