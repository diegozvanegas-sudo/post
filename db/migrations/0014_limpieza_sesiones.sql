-- Borra las sesiones vencidas de todos los negocios. Hasta ahora solo se borraban cuando ese usuario volvía a entrar.
-- No recibe datos ni devuelve datos de ningún negocio: solo cuántas filas borró.
create function limpiar_sesiones_vencidas()
returns integer
language sql volatile security definer
set search_path = pg_catalog, public
as $$
  with borradas as (delete from sesiones where expira_en <= now() returning 1)
  select count(*)::integer from borradas
$$;

revoke all on function limpiar_sesiones_vencidas() from public;
grant execute on function limpiar_sesiones_vencidas() to pos_app;
