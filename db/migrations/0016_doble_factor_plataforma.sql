-- Doble factor para los administradores de plataforma: código de una app (TOTP) o código de respaldo.
-- El secreto se guarda cifrado por la aplicación. Los códigos de respaldo, solo como hash.
alter table administradores_plataforma
  add column totp_secreto_cifrado text,
  add column totp_activo boolean not null default false,
  add column totp_ultimo_paso bigint;
grant update (totp_secreto_cifrado, totp_activo, totp_ultimo_paso) on administradores_plataforma to pos_plataforma;

-- Una sesión nace sin verificar tras la contraseña y solo vale para el paso del código.
-- Las sesiones que ya existían se crearon sin doble factor: también deben verificarse.
alter table sesiones_plataforma add column verificada boolean not null default false;
grant update (verificada, expira_en) on sesiones_plataforma to pos_plataforma;

create table codigos_respaldo_plataforma (
  id uuid primary key default gen_random_uuid(),
  administrador_id uuid not null references administradores_plataforma (id) on delete cascade,
  codigo_hash text not null unique,
  usado_en timestamptz,
  creado_en timestamptz not null default now()
);
create index codigos_respaldo_administrador on codigos_respaldo_plataforma (administrador_id);
grant select, insert, delete on codigos_respaldo_plataforma to pos_plataforma;
grant update (usado_en) on codigos_respaldo_plataforma to pos_plataforma;
