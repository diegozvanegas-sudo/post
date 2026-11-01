-- Etapa 1: negocios, usuarios, sesiones, estructura y auditoría.
-- La aplicación se conecta como pos_app, sin privilegios y sujeta a estas políticas.

create table tenants (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  nombre text not null check (length(trim(nombre)) > 0),
  perfil text not null check (perfil in ('tienda', 'distribuidora', 'personalizado')),
  funciones jsonb not null default '{}',
  marca jsonb not null default '{}',
  activo boolean not null default true,
  creado_en timestamptz not null default now()
);

create table usuarios (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id),
  email text not null check (email = lower(email)),
  nombre text not null check (length(trim(nombre)) > 0),
  contrasena_hash text not null,
  rol text not null check (rol in ('dueno', 'administrador', 'cajero', 'bodeguero', 'vendedor')),
  activo boolean not null default true,
  intentos_fallidos integer not null default 0,
  bloqueado_hasta timestamptz,
  creado_en timestamptz not null default now(),
  unique (tenant_id, email),
  unique (tenant_id, id)
);

create table sesiones (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  usuario_id uuid not null,
  token_hash text not null unique,
  expira_en timestamptz not null,
  creado_en timestamptz not null default now(),
  foreign key (tenant_id, usuario_id) references usuarios (tenant_id, id) on delete cascade
);

create table sucursales (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants (id),
  nombre text not null check (length(trim(nombre)) > 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (tenant_id, id)
);

-- Las llaves compuestas impiden que un registro apunte a otro de un negocio distinto.
create table bodegas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  sucursal_id uuid not null,
  nombre text not null check (length(trim(nombre)) > 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, sucursal_id) references sucursales (tenant_id, id)
);

create table cajas (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null,
  sucursal_id uuid not null,
  nombre text not null check (length(trim(nombre)) > 0),
  activo boolean not null default true,
  creado_en timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, sucursal_id) references sucursales (tenant_id, id)
);

create table auditoria (
  id bigint generated always as identity primary key,
  tenant_id uuid not null references tenants (id),
  usuario_id uuid,
  accion text not null,
  entidad text not null,
  entidad_id text,
  detalle jsonb not null default '{}',
  creado_en timestamptz not null default now(),
  foreign key (tenant_id, usuario_id) references usuarios (tenant_id, id)
);

create index auditoria_tenant_fecha on auditoria (tenant_id, creado_en desc);
create index sesiones_expiracion on sesiones (expira_en);

-- Sin negocio definido, la función devuelve null y las políticas no dejan ver ninguna fila.
create function tenant_actual() returns uuid
language sql stable
set search_path = pg_catalog
as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;

do $$
declare tabla text;
begin
  foreach tabla in array array['usuarios', 'sesiones', 'sucursales', 'bodegas', 'cajas', 'auditoria'] loop
    execute format('alter table %I enable row level security', tabla);
    execute format('alter table %I force row level security', tabla);
    execute format(
      'create policy aislamiento_tenant on %I using (tenant_id = tenant_actual()) with check (tenant_id = tenant_actual())',
      tabla
    );
  end loop;
end $$;

alter table tenants enable row level security;
alter table tenants force row level security;
create policy aislamiento_tenant on tenants
  using (id = tenant_actual())
  with check (id = tenant_actual());

grant select on tenants to pos_app;
grant update (nombre, marca) on tenants to pos_app;
grant select, insert, update on usuarios to pos_app;
grant select, insert, delete on sesiones to pos_app;
grant select, insert, update on sucursales, bodegas, cajas to pos_app;
-- La auditoría solo admite agregar y consultar.
grant select, insert on auditoria to pos_app;

-- Antes de iniciar sesión aún no hay negocio definido. Estas dos funciones son las
-- únicas puertas previas, y solo exponen lo mínimo.
create function marca_publica(p_slug text)
returns table (id uuid, slug text, nombre text, marca jsonb)
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select t.id, t.slug, t.nombre, t.marca from tenants t where t.slug = p_slug and t.activo
$$;

create function sesion_por_token(p_token_hash text)
returns table (tenant_id uuid, usuario_id uuid)
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select s.tenant_id, s.usuario_id
  from sesiones s
  join usuarios u on u.tenant_id = s.tenant_id and u.id = s.usuario_id
  join tenants t on t.id = s.tenant_id
  where s.token_hash = p_token_hash and s.expira_en > now() and u.activo and t.activo
$$;

revoke all on function marca_publica(text), sesion_por_token(text) from public;
grant execute on function marca_publica(text), sesion_por_token(text) to pos_app;
