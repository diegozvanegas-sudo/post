-- Administración de la plataforma: crear y gestionar negocios desde la web.
-- La web usa pos_plataforma, que no puede leer usuarios, productos, costos ni ventas.

alter table usuarios add column debe_cambiar_contrasena boolean not null default false;

create table administradores_plataforma (
  id uuid primary key default gen_random_uuid(),
  email text not null unique check (email = lower(email)),
  nombre text not null check (length(trim(nombre)) > 0),
  contrasena_hash text not null,
  activo boolean not null default true,
  intentos_fallidos integer not null default 0,
  bloqueado_hasta timestamptz,
  creado_en timestamptz not null default now()
);

create table sesiones_plataforma (
  id uuid primary key default gen_random_uuid(),
  administrador_id uuid not null references administradores_plataforma (id) on delete cascade,
  token_hash text not null unique,
  expira_en timestamptz not null,
  creado_en timestamptz not null default now()
);

create table auditoria_plataforma (
  id bigint generated always as identity primary key,
  administrador_id uuid references administradores_plataforma (id),
  accion text not null,
  entidad text not null,
  entidad_id text,
  detalle jsonb not null default '{}',
  creado_en timestamptz not null default now()
);

grant select on administradores_plataforma to pos_plataforma;
grant update (intentos_fallidos, bloqueado_hasta) on administradores_plataforma to pos_plataforma;
grant select, insert, delete on sesiones_plataforma to pos_plataforma;
-- La auditoría solo admite agregar y consultar.
grant select, insert on auditoria_plataforma to pos_plataforma;

-- Solo los datos generales del negocio, y solo se puede cambiar su estado.
grant select (id, slug, nombre, perfil, activo, creado_en) on tenants to pos_plataforma;
grant update (activo) on tenants to pos_plataforma;
create policy plataforma_gestiona_tenants on tenants to pos_plataforma using (true) with check (true);

-- Crear un negocio toca tablas a las que pos_plataforma no tiene acceso.
-- Esta función es la única puerta, y hace todo o nada.
create function crear_negocio(
  p_slug text,
  p_nombre text,
  p_perfil text,
  p_funciones jsonb,
  p_marca jsonb,
  p_dueno_nombre text,
  p_dueno_email text,
  p_contrasena_hash text,
  p_debe_cambiar boolean
)
returns table (nuevo_tenant_id uuid, nuevo_dueno_id uuid)
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  v_tenant uuid;
  v_dueno uuid;
  v_sucursal uuid;
begin
  insert into tenants (slug, nombre, perfil, funciones, marca)
  values (p_slug, p_nombre, p_perfil, p_funciones, p_marca)
  returning id into v_tenant;

  insert into usuarios (tenant_id, email, nombre, contrasena_hash, rol, debe_cambiar_contrasena)
  values (v_tenant, p_dueno_email, p_dueno_nombre, p_contrasena_hash, 'dueno', p_debe_cambiar)
  returning id into v_dueno;

  insert into sucursales (tenant_id, nombre) values (v_tenant, 'Principal') returning id into v_sucursal;
  insert into bodegas (tenant_id, sucursal_id, nombre) values (v_tenant, v_sucursal, 'Bodega principal');
  insert into cajas (tenant_id, sucursal_id, nombre) values (v_tenant, v_sucursal, 'Caja 1');
  perform crear_impuestos_base(v_tenant);

  insert into auditoria (tenant_id, usuario_id, accion, entidad, entidad_id, detalle)
  values (v_tenant, null, 'negocio.creado', 'tenant', v_tenant::text, jsonb_build_object('perfil', p_perfil));

  return query select v_tenant, v_dueno;
end;
$$;

revoke all on function crear_negocio(text, text, text, jsonb, jsonb, text, text, text, boolean) from public;
grant execute on function crear_negocio(text, text, text, jsonb, jsonb, text, text, text, boolean) to pos_plataforma;
