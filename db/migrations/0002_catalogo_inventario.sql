-- Etapa 2: catálogo e inventario.
-- Lo que se vende es la variante. Todo producto tiene al menos una.
-- Las existencias no se guardan: siempre son la suma de los movimientos.

create table categorias (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id),
  nombre text not null check (length(trim(nombre)) > 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index categorias_nombre_unico on categorias (tenant_id, lower(nombre));

create table impuestos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id),
  nombre text not null check (length(trim(nombre)) > 0),
  tasa numeric(5, 2) not null check (tasa >= 0 and tasa <= 100),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (tenant_id, id)
);
create unique index impuestos_nombre_unico on impuestos (tenant_id, lower(nombre));

create table productos (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id),
  nombre text not null check (length(trim(nombre)) > 0),
  categoria_id uuid,
  impuesto_id uuid not null,
  unidad text not null check (unidad in ('unidad', 'kg', 'g', 'litro', 'ml', 'metro', 'caja', 'paca')),
  controla_inventario boolean not null default true,
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, categoria_id) references categorias (tenant_id, id),
  foreign key (tenant_id, impuesto_id) references impuestos (tenant_id, id)
);
create unique index productos_nombre_unico on productos (tenant_id, lower(nombre));

create table variantes (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  producto_id uuid not null,
  nombre text not null check (length(trim(nombre)) > 0),
  sku text check (sku <> ''),
  codigo_barras text check (codigo_barras <> ''),
  precio numeric(14, 2) not null check (precio >= 0), -- incluye impuesto
  costo numeric(14, 2) check (costo >= 0),
  stock_minimo numeric(14, 3) not null default 0 check (stock_minimo >= 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, producto_id) references productos (tenant_id, id)
);
create unique index variantes_nombre_unico on variantes (tenant_id, producto_id, lower(nombre));
create unique index variantes_sku_unico on variantes (tenant_id, sku) where sku is not null;
create unique index variantes_codigo_unico on variantes (tenant_id, codigo_barras) where codigo_barras is not null;

create table movimientos_inventario (
  id bigint generated always as identity primary key,
  tenant_id uuid not null,
  bodega_id uuid not null,
  variante_id uuid not null,
  tipo text not null check (tipo in ('inicial', 'ajuste')),
  cantidad numeric(14, 3) not null check (cantidad <> 0), -- positiva entra, negativa sale
  motivo text not null check (length(trim(motivo)) > 0),
  usuario_id uuid not null,
  operacion_id uuid not null default gen_random_uuid(),
  creado_en timestamptz not null default now(),
  unique (tenant_id, operacion_id), -- un reintento nunca aplica dos veces el mismo movimiento
  foreign key (tenant_id, bodega_id) references bodegas (tenant_id, id),
  foreign key (tenant_id, variante_id) references variantes (tenant_id, id),
  foreign key (tenant_id, usuario_id) references usuarios (tenant_id, id)
);
create index movimientos_existencias on movimientos_inventario (tenant_id, variante_id, bodega_id);

create view existencias with (security_invoker = true) as
  select tenant_id, bodega_id, variante_id, sum(cantidad) as cantidad
  from movimientos_inventario
  group by tenant_id, bodega_id, variante_id;

do $$
declare tabla text;
begin
  foreach tabla in array array['categorias', 'impuestos', 'productos', 'variantes', 'movimientos_inventario'] loop
    execute format('alter table %I enable row level security', tabla);
    execute format('alter table %I force row level security', tabla);
    execute format(
      'create policy aislamiento_tenant on %I using (tenant_id = tenant_actual()) with check (tenant_id = tenant_actual())',
      tabla
    );
  end loop;
end $$;

grant select, insert, update on categorias, impuestos, productos, variantes to pos_app;
-- Los movimientos solo admiten agregar y consultar: una corrección es otro movimiento.
grant select, insert on movimientos_inventario to pos_app;
grant select on existencias to pos_app;

-- Valores iniciales para Colombia. Cada negocio puede agregar otros.
create function crear_impuestos_base(p_tenant uuid) returns void
language sql
set search_path = pg_catalog, public
as $$
  insert into impuestos (tenant_id, nombre, tasa)
  values (p_tenant, 'IVA 19%', 19), (p_tenant, 'IVA 5%', 5), (p_tenant, 'Sin IVA', 0)
$$;
revoke all on function crear_impuestos_base(uuid) from public;

select crear_impuestos_base(id) from tenants;
