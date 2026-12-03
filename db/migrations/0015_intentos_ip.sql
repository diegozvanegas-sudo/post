-- Límite de intentos de ingreso por dirección IP, además del límite por cuenta.
-- Es global porque una misma IP puede probar contra todos los negocios. No guarda la IP sino su hash,
-- ni dato alguno de un negocio. Los roles de la web no tienen acceso a la tabla: solo a estas dos funciones.
create table intentos_ip (
  ip_hash text primary key,
  ventana_inicio timestamptz not null,
  fallos integer not null
);

create function ip_bloqueada(p_ip_hash text, p_max integer, p_ventana interval)
returns boolean
language sql stable security definer
set search_path = pg_catalog, public
as $$
  select coalesce(
    (select fallos >= p_max from intentos_ip where ip_hash = p_ip_hash and ventana_inicio > now() - p_ventana),
    false
  )
$$;

-- Suma un fallo y devuelve true si con este la IP quedó bloqueada. Una ventana vencida empieza de nuevo.
create function registrar_fallo_ip(p_ip_hash text, p_max integer, p_ventana interval)
returns boolean
language plpgsql volatile security definer
set search_path = pg_catalog, public
as $$
declare v_fallos integer;
begin
  delete from intentos_ip where ventana_inicio <= now() - greatest(p_ventana, interval '1 day');
  insert into intentos_ip (ip_hash, ventana_inicio, fallos) values (p_ip_hash, now(), 1)
  on conflict (ip_hash) do update
    set fallos = case when intentos_ip.ventana_inicio > now() - p_ventana then intentos_ip.fallos + 1 else 1 end,
        ventana_inicio = case when intentos_ip.ventana_inicio > now() - p_ventana then intentos_ip.ventana_inicio else now() end
  returning fallos into v_fallos;
  return v_fallos = p_max;
end
$$;

revoke all on table intentos_ip from public;
revoke all on function ip_bloqueada(text, integer, interval), registrar_fallo_ip(text, integer, interval) from public;
grant execute on function ip_bloqueada(text, integer, interval), registrar_fallo_ip(text, integer, interval) to pos_app, pos_plataforma;
