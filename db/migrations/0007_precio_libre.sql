-- Precio libre: el cajero escribe el precio y qué vendió, para lo que no está en el catálogo.
-- Cada negocio recibe un producto "Varios" con precio libre, que puede editar o desactivar.
alter table productos add column precio_libre boolean not null default false;

-- Copia en la venta, como el resto de la línea: un cambio posterior del producto no altera lo vendido.
alter table venta_lineas add column precio_libre boolean not null default false;

-- Ajustes del negocio.
alter table tenants add column precio_libre_nota_obligatoria boolean not null default true;
alter table tenants add column precio_libre_tope numeric(14, 2) check (precio_libre_tope > 0);
grant update (precio_libre_nota_obligatoria, precio_libre_tope) on tenants to pos_app;

create function crear_producto_varios(p_tenant uuid) returns void
language sql
set search_path = pg_catalog, public
as $$
  with impuesto as (
    select id from impuestos where tenant_id = p_tenant and activo
    order by (nombre = 'IVA 19%') desc, creado_en limit 1
  ), producto as (
    insert into productos (tenant_id, nombre, impuesto_id, unidad, controla_inventario, precio_libre)
    select p_tenant, 'Varios', id, 'unidad', false, true from impuesto
    returning id
  )
  insert into variantes (tenant_id, producto_id, nombre, precio)
  select p_tenant, id, 'Única', 0 from producto
$$;
revoke all on function crear_producto_varios(uuid) from public;

select crear_producto_varios(id) from tenants;

create or replace function crear_negocio(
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
  perform crear_producto_varios(v_tenant);

  insert into auditoria (tenant_id, usuario_id, accion, entidad, entidad_id, detalle)
  values (v_tenant, null, 'negocio.creado', 'tenant', v_tenant::text, jsonb_build_object('perfil', p_perfil));

  return query select v_tenant, v_dueno;
end;
$$;
