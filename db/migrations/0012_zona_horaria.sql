-- Zona horaria de cada negocio: define qué es "hoy" en el resumen y en el plazo de devoluciones,
-- y cómo se muestran las fechas. Por defecto, Colombia.
alter table tenants add column zona_horaria text not null default 'America/Bogota';

create function validar_zona_horaria() returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if not exists (select 1 from pg_timezone_names where name = new.zona_horaria) then
    raise exception 'Zona horaria no válida: %', new.zona_horaria using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger tenants_zona_horaria before insert or update of zona_horaria on tenants
  for each row execute function validar_zona_horaria();

grant update (zona_horaria) on tenants to pos_app;
