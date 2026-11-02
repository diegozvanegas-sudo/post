-- Si un dueño olvida su contraseña, nadie dentro del negocio puede restablecerla.
-- La plataforma no tiene acceso a la tabla de usuarios: esta función es la única puerta,
-- solo actúa sobre el dueño y solo devuelve su correo.
create function restablecer_contrasena_dueno(p_tenant uuid, p_contrasena_hash text)
returns text
language plpgsql security definer
set search_path = pg_catalog, public
as $$
declare
  v_dueno uuid;
  v_correo text;
begin
  select id, email into v_dueno, v_correo
  from usuarios
  where tenant_id = p_tenant and rol = 'dueno' and activo
  order by creado_en
  limit 1
  for update;
  if v_dueno is null then
    return null;
  end if;

  update usuarios
  set contrasena_hash = p_contrasena_hash, debe_cambiar_contrasena = true, intentos_fallidos = 0, bloqueado_hasta = null
  where id = v_dueno;
  delete from sesiones where usuario_id = v_dueno;

  insert into auditoria (tenant_id, usuario_id, accion, entidad, entidad_id)
  values (p_tenant, null, 'usuario.contrasena_restablecida_por_plataforma', 'usuario', v_dueno::text);

  return v_correo;
end;
$$;

revoke all on function restablecer_contrasena_dueno(uuid, text) from public;
grant execute on function restablecer_contrasena_dueno(uuid, text) to pos_plataforma;
