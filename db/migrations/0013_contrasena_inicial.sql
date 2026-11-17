-- Quien recibe una cuenta nueva cambia la contraseña inicial en su primer ingreso, porque la escogió otra persona.
-- Solo el dueño puede desactivarlo.
alter table tenants add column cambiar_contrasena_inicial boolean not null default true;
grant update (cambiar_contrasena_inicial) on tenants to pos_app;
