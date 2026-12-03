import { ipBloqueada, registrarFalloIp } from "@/server/auth/limite-ip";
import { MAX_INTENTOS } from "@/server/auth/sesiones";
import { conPlataforma, type Tx } from "@/server/db/pool";
import { auditarPlataforma, BLOQUEO, DURACION_SESION_PLATAFORMA_MS, hashToken, type Administrador } from "./sesiones";
import {
  aBase32,
  cifrarSecreto,
  descifrarSecreto,
  generarCodigosRespaldo,
  generarSecreto,
  hashCodigoRespaldo,
  normalizarCodigoRespaldo,
  uriOtpauth,
  verificarTotp,
} from "./totp";

type Pendiente = Administrador & {
  totp_activo: boolean;
  totp_secreto_cifrado: string | null;
  totp_ultimo_paso: string | null;
};

/** La sesión que pasó la contraseña y espera el código. Bloquea la fila del administrador hasta terminar. */
async function buscarPendiente(tx: Tx, token: string) {
  const { rows } = await tx.query<Pendiente>(
    `select a.id, a.nombre, a.email, a.totp_activo, a.totp_secreto_cifrado, a.totp_ultimo_paso
     from sesiones_plataforma s join administradores_plataforma a on a.id = s.administrador_id
     where s.token_hash = $1 and s.expira_en > now() and not s.verificada
       and a.activo and coalesce(a.bloqueado_hasta <= now(), true)
     for update of a`,
    [hashToken(token)],
  );
  return rows[0] ?? null;
}

/** Para la pantalla del código: quién es y si ya activó el doble factor. */
export async function sesionPendiente(token: string) {
  return conPlataforma(async (tx) => {
    const admin = await buscarPendiente(tx, token);
    return admin ? { admin: { id: admin.id, nombre: admin.nombre, email: admin.email }, totpActivo: admin.totp_activo } : null;
  });
}

/** Para quien aún no lo activó: crea su secreto una vez y lo devuelve para copiarlo en la app. */
export async function prepararDobleFactor(token: string) {
  return conPlataforma(async (tx) => {
    const admin = await buscarPendiente(tx, token);
    if (!admin || admin.totp_activo) return null;
    let secreto: Buffer;
    if (admin.totp_secreto_cifrado) {
      secreto = descifrarSecreto(admin.totp_secreto_cifrado);
    } else {
      secreto = generarSecreto();
      await tx.query("update administradores_plataforma set totp_secreto_cifrado = $1 where id = $2", [cifrarSecreto(secreto), admin.id]);
    }
    return { clave: aBase32(secreto), uri: uriOtpauth(admin.email, secreto) };
  });
}

export type ResultadoCodigo =
  | { ok: true; codigosRespaldo?: string[] }
  | { ok: false; bloqueado: boolean };

/**
 * Verifica el código de la app o un código de respaldo y, si es válido, convierte la sesión en una completa.
 * Si el administrador aún no lo tenía activo, solo acepta el código de la app, lo activa y entrega los códigos de respaldo.
 * Los fallos suman al bloqueo de la cuenta y al límite por IP.
 */
export async function verificarCodigoPlataforma(token: string, codigo: string, ip?: string | null): Promise<ResultadoCodigo> {
  if (await conPlataforma((tx) => ipBloqueada(tx, ip))) return { ok: false, bloqueado: true };

  const resultado = await conPlataforma(async (tx): Promise<ResultadoCodigo | null> => {
    const admin = await buscarPendiente(tx, token);
    if (!admin) return null;

    let metodo: "app" | "respaldo" | null = null;
    let paso: number | null = null;
    if (admin.totp_secreto_cifrado) {
      const ultimo = admin.totp_ultimo_paso === null ? null : Number(admin.totp_ultimo_paso);
      paso = verificarTotp(descifrarSecreto(admin.totp_secreto_cifrado), codigo, ultimo);
      if (paso !== null) metodo = "app";
    }
    if (!metodo && admin.totp_activo && normalizarCodigoRespaldo(codigo).length === 10) {
      const { rowCount } = await tx.query(
        `update codigos_respaldo_plataforma set usado_en = now()
         where administrador_id = $1 and codigo_hash = $2 and usado_en is null`,
        [admin.id, hashCodigoRespaldo(codigo)],
      );
      if (rowCount === 1) metodo = "respaldo";
    }

    if (!metodo) {
      const { rows } = await tx.query<{ intentos_fallidos: number }>(
        `update administradores_plataforma
         set intentos_fallidos = case when intentos_fallidos + 1 >= $2 then 0 else intentos_fallidos + 1 end,
             bloqueado_hasta = case when intentos_fallidos + 1 >= $2 then now() + $3::interval else null end
         where id = $1
         returning intentos_fallidos`,
        [admin.id, MAX_INTENTOS, BLOQUEO],
      );
      const bloqueado = rows[0].intentos_fallidos === 0;
      if (bloqueado) {
        await tx.query("delete from sesiones_plataforma where administrador_id = $1 and not verificada", [admin.id]);
        await auditarPlataforma(tx, { administradorId: admin.id, accion: "sesion.bloqueada", entidad: "administrador", entidadId: admin.id, detalle: { paso: "codigo" } });
      }
      return { ok: false, bloqueado };
    }

    let codigosRespaldo: string[] | undefined;
    if (!admin.totp_activo) {
      codigosRespaldo = generarCodigosRespaldo();
      await tx.query("delete from codigos_respaldo_plataforma where administrador_id = $1", [admin.id]);
      for (const c of codigosRespaldo) {
        await tx.query("insert into codigos_respaldo_plataforma (administrador_id, codigo_hash) values ($1, $2)", [admin.id, hashCodigoRespaldo(c)]);
      }
      await auditarPlataforma(tx, { administradorId: admin.id, accion: "doble_factor.activado", entidad: "administrador", entidadId: admin.id });
    }
    await tx.query(
      `update administradores_plataforma
       set totp_activo = true, intentos_fallidos = 0, bloqueado_hasta = null, totp_ultimo_paso = coalesce($2, totp_ultimo_paso)
       where id = $1`,
      [admin.id, paso],
    );
    await tx.query("update sesiones_plataforma set verificada = true, expira_en = $2 where token_hash = $1", [
      hashToken(token),
      new Date(Date.now() + DURACION_SESION_PLATAFORMA_MS),
    ]);
    await auditarPlataforma(tx, { administradorId: admin.id, accion: "sesion.iniciada", entidad: "administrador", entidadId: admin.id, detalle: { metodo } });
    return { ok: true, codigosRespaldo };
  });

  if (!resultado) return { ok: false, bloqueado: true };
  if (!resultado.ok) await conPlataforma((tx) => registrarFalloIp(tx, ip));
  return resultado;
}

/** Solo por terminal: para quien perdió el celular y sus códigos de respaldo. Debe activarlo de nuevo al entrar. */
export async function restablecerDobleFactor(tx: Tx, email: string) {
  const { rows } = await tx.query<{ id: string }>(
    `update administradores_plataforma
     set totp_activo = false, totp_secreto_cifrado = null, totp_ultimo_paso = null, intentos_fallidos = 0, bloqueado_hasta = null
     where email = $1 returning id`,
    [email.trim().toLowerCase()],
  );
  const admin = rows[0];
  if (!admin) return false;
  await tx.query("delete from codigos_respaldo_plataforma where administrador_id = $1", [admin.id]);
  await tx.query("delete from sesiones_plataforma where administrador_id = $1", [admin.id]);
  await auditarPlataforma(tx, { administradorId: admin.id, accion: "doble_factor.restablecido", entidad: "administrador", entidadId: admin.id });
  return true;
}
