import { randomUUID } from "node:crypto";
import { limpiarSesionesVencidas } from "@/server/auth/limpieza";
import { afterAll, describe, expect, it } from "vitest";
import { hashContrasena } from "@/server/auth/contrasena";
import { buscarNegocioPublico, cambiarContrasena, iniciarSesion, MAX_INTENTOS, validarSesion } from "@/server/auth/sesiones";
import { cerrarPool, conAdmin, conPlataforma, conTenant, obtenerPool } from "@/server/db/pool";
import { cambiarActivoNegocio, crearNegocioDesdePlataforma, listarNegocios, restablecerContrasenaDueno } from "@/server/plataforma/negocios";
import {
  cerrarSesionPlataforma,
  iniciarSesionPlataforma,
  validarSesionPlataforma,
  type Administrador,
} from "@/server/plataforma/sesiones";
import { prepararDobleFactor, restablecerDobleFactor, sesionPendiente, verificarCodigoPlataforma } from "@/server/plataforma/doble-factor";
import { aBase32, codigoTotp, deBase32, descifrarSecreto, pasoActual, verificarTotp } from "@/server/plataforma/totp";
import { CONTRASENA, contextoDe, negocioDePrueba } from "./ayudas";

afterAll(cerrarPool);

/** Contraseña y código: devuelve una sesión completa de plataforma. Activa el doble factor si hace falta. */
async function entrarPlataforma(admin: Administrador) {
  const sesion = (await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA }))!;
  const activacion = await prepararDobleFactor(sesion.token);
  let secreto: Buffer;
  if (activacion) {
    secreto = deBase32(activacion.clave);
  } else {
    // Cada código sirve una vez: se olvida el último usado para poder entrar varias veces en el mismo medio minuto.
    const { rows } = await conAdmin((tx) =>
      tx.query("update administradores_plataforma set totp_ultimo_paso = null where id = $1 returning totp_secreto_cifrado", [admin.id]),
    );
    secreto = descifrarSecreto(rows[0].totp_secreto_cifrado);
  }
  const resultado = await verificarCodigoPlataforma(sesion.token, codigoTotp(secreto, pasoActual()));
  expect(resultado.ok).toBe(true);
  return { ...sesion, secreto, codigosRespaldo: resultado.ok ? resultado.codigosRespaldo : undefined };
}

async function administrador(): Promise<Administrador> {
  const email = `admin-${randomUUID().slice(0, 8)}@plataforma.prueba`;
  const hash = await hashContrasena(CONTRASENA);
  const { rows } = await conAdmin((tx) =>
    tx.query<{ id: string }>(
      "insert into administradores_plataforma (email, nombre, contrasena_hash) values ($1, 'Admin', $2) returning id",
      [email, hash],
    ),
  );
  return { id: rows[0].id, nombre: "Admin", email };
}

const entrada = (cambios: Record<string, string> = {}) => {
  const codigo = `prueba-${randomUUID().slice(0, 8)}`;
  return {
    nombre: `[PRUEBA] ${codigo}`,
    codigo,
    perfil: "tienda",
    duenoNombre: "Dueña",
    duenoEmail: `dueno@${codigo}.prueba`,
    ...cambios,
  };
};

const TABLAS_DE_NEGOCIOS = [
  "usuarios",
  "sesiones",
  "sucursales",
  "bodegas",
  "cajas",
  "auditoria",
  "categorias",
  "impuestos",
  "productos",
  "variantes",
  "movimientos_inventario",
  "existencias",
  "turnos_caja",
  "movimientos_caja",
  "rangos_consecutivos",
  "ventas",
  "venta_lineas",
  "pagos_venta",
  "revisiones_venta",
  "devoluciones",
  "devolucion_lineas",
];

describe("restablecer la contraseña del dueño", () => {
  it("cambia la contraseña, cierra sus sesiones, obliga a cambiarla y no deja la clave en la auditoría", async () => {
    const admin = await administrador();
    const n = await negocioDePrueba();
    const { token } = await contextoDe(n.slug, n.email);

    const { correo, contrasena } = await restablecerContrasenaDueno(admin, n.tenantId);
    expect(correo).toBe(n.email);
    expect(await validarSesion(token)).toBeNull();
    expect(await iniciarSesion({ slug: n.slug, email: n.email, contrasena: CONTRASENA })).toBeNull();

    const sesion = await iniciarSesion({ slug: n.slug, email: n.email, contrasena });
    expect((await validarSesion(sesion!.token))!.usuario.debeCambiarContrasena).toBe(true);

    const { rows } = await conAdmin((tx) => tx.query("select detalle::text from auditoria_plataforma where entidad_id = $1", [n.tenantId]));
    expect(JSON.stringify(rows)).not.toContain(contrasena);
  });

  it("desbloquea al dueño y rechaza un negocio inexistente o un identificador inválido", async () => {
    const admin = await administrador();
    const n = await negocioDePrueba();
    for (let i = 0; i < MAX_INTENTOS; i++) await iniciarSesion({ slug: n.slug, email: n.email, contrasena: "clave-incorrecta-1" });
    const { contrasena } = await restablecerContrasenaDueno(admin, n.tenantId);
    expect(await iniciarSesion({ slug: n.slug, email: n.email, contrasena })).not.toBeNull();

    await expect(restablecerContrasenaDueno(admin, randomUUID())).rejects.toThrow(/no existe/);
    await expect(restablecerContrasenaDueno(admin, "x")).rejects.toThrow(/no encontrado/);
  });

  it("la función no está disponible para la aplicación de los negocios", async () => {
    const n = await negocioDePrueba();
    await expect(
      conTenant(n.tenantId, (tx) => tx.query("select restablecer_contrasena_dueno($1, 'x')", [n.tenantId])),
    ).rejects.toThrow(/permission denied/);
  });
});

describe("el rol de la plataforma no accede a datos de los negocios", () => {
  it("no tiene privilegios para saltarse las políticas", async () => {
    const { rows } = await conPlataforma((tx) =>
      tx.query("select current_user as rol, rolsuper, rolbypassrls from pg_roles where rolname = current_user"),
    );
    expect(rows[0]).toEqual({ rol: "pos_plataforma", rolsuper: false, rolbypassrls: false });
  });

  it.each(TABLAS_DE_NEGOCIOS)("no puede leer %s", async (tabla) => {
    await expect(conPlataforma((tx) => tx.query(`select * from ${tabla}`))).rejects.toThrow(/permission denied/);
  });

  it("no puede leer la marca ni las funciones de un negocio, ni cambiar su nombre o código", async () => {
    await expect(conPlataforma((tx) => tx.query("select marca from tenants"))).rejects.toThrow(/permission denied/);
    await expect(conPlataforma((tx) => tx.query("select funciones from tenants"))).rejects.toThrow(/permission denied/);
    await expect(conPlataforma((tx) => tx.query("update tenants set nombre = 'x'"))).rejects.toThrow(/permission denied/);
    await expect(conPlataforma((tx) => tx.query("update tenants set slug = 'x'"))).rejects.toThrow(/permission denied/);
    await expect(conPlataforma((tx) => tx.query("delete from tenants"))).rejects.toThrow(/permission denied/);
  });

  it("no puede crear administradores ni alterar su auditoría", async () => {
    await expect(
      conPlataforma((tx) => tx.query("insert into administradores_plataforma (email, nombre, contrasena_hash) values ('x@x.co', 'x', 'x')")),
    ).rejects.toThrow(/permission denied/);
    await expect(conPlataforma((tx) => tx.query("update administradores_plataforma set contrasena_hash = 'x'"))).rejects.toThrow(/permission denied/);
    await expect(conPlataforma((tx) => tx.query("update auditoria_plataforma set accion = 'x'"))).rejects.toThrow(/permission denied/);
    await expect(conPlataforma((tx) => tx.query("delete from auditoria_plataforma"))).rejects.toThrow(/permission denied/);
  });
});

describe("el rol de los negocios no accede a la plataforma", () => {
  it.each(["administradores_plataforma", "sesiones_plataforma", "auditoria_plataforma"])("no puede leer %s", async (tabla) => {
    await expect(obtenerPool().query(`select * from ${tabla}`)).rejects.toThrow(/permission denied/);
  });

  it("no puede crear negocios ni activarlos", async () => {
    const n = await negocioDePrueba();
    await expect(
      obtenerPool().query("select crear_negocio('x', 'x', 'tienda', '{}', '{}', 'x', 'x@x.co', 'x', true)"),
    ).rejects.toThrow(/permission denied/);
    await expect(conTenant(n.tenantId, (tx) => tx.query("update tenants set activo = false"))).rejects.toThrow(/permission denied/);
  });

  it("la sesión de un negocio, incluso la de su dueño, no vale en la plataforma, ni al revés", async () => {
    const n = await negocioDePrueba();
    const { token } = await contextoDe(n.slug, n.email);
    expect(await validarSesionPlataforma(token)).toBeNull();

    const admin = await administrador();
    const sesion = await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA });
    expect(await validarSesion(sesion!.token)).toBeNull();
  });

  it("un dueño no puede entrar con sus datos a la plataforma, ni un administrador a un negocio", async () => {
    const n = await negocioDePrueba();
    expect(await iniciarSesionPlataforma({ email: n.email, contrasena: CONTRASENA })).toBeNull();
    const admin = await administrador();
    expect(await iniciarSesion({ slug: n.slug, email: admin.email, contrasena: CONTRASENA })).toBeNull();
  });
});

describe("sesiones de plataforma", () => {
  it("entra, valida y cierra", async () => {
    const admin = await administrador();
    const pendiente = await iniciarSesionPlataforma({ email: admin.email.toUpperCase(), contrasena: CONTRASENA });
    expect(pendiente).not.toBeNull();
    const sesion = await entrarPlataforma(admin);
    expect((await validarSesionPlataforma(sesion!.token))?.id).toBe(admin.id);
    expect(sesion!.expiraEn.getTime() - Date.now()).toBeLessThanOrEqual(8 * 60 * 60 * 1000);
    await cerrarSesionPlataforma(sesion!.token);
    expect(await validarSesionPlataforma(sesion!.token)).toBeNull();
  });

  it("rechaza datos incorrectos y bloquea tras varios intentos", async () => {
    const admin = await administrador();
    expect(await iniciarSesionPlataforma({ email: "nadie@x.prueba", contrasena: CONTRASENA })).toBeNull();
    for (let i = 0; i < MAX_INTENTOS; i++) {
      expect(await iniciarSesionPlataforma({ email: admin.email, contrasena: "incorrecta-123" })).toBeNull();
    }
    expect(await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA })).toBeNull();
  });

  it("una sesión vencida o de un administrador inactivo no vale", async () => {
    const admin = await administrador();
    const sesion = await entrarPlataforma(admin);
    await conAdmin((tx) => tx.query("update sesiones_plataforma set expira_en = now() - interval '1 minute' where administrador_id = $1", [admin.id]));
    expect(await validarSesionPlataforma(sesion!.token)).toBeNull();

    const otra = await entrarPlataforma(admin);
    await conAdmin((tx) => tx.query("update administradores_plataforma set activo = false where id = $1", [admin.id]));
    expect(await validarSesionPlataforma(otra!.token)).toBeNull();
  });

  it("bloquea por IP también en la plataforma, sin afectar otras IP", async () => {
    const admin = await administrador();
    const ip = `prueba-${randomUUID()}`;
    for (let i = 0; i < 20; i++) await iniciarSesionPlataforma({ email: `nadie${i}@x.prueba`, contrasena: "x", ip });
    expect(await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA, ip })).toBeNull();
    expect(await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA, ip: `prueba-${randomUUID()}` })).not.toBeNull();
  });

  it("la limpieza borra las sesiones de plataforma vencidas y conserva las vigentes", async () => {
    const admin = await administrador();
    await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA });
    await conAdmin((tx) => tx.query("update sesiones_plataforma set expira_en = now() - interval '1 minute' where administrador_id = $1", [admin.id]));
    const vigente = await entrarPlataforma(admin);
    await limpiarSesionesVencidas();
    const { rowCount } = await conAdmin((tx) => tx.query("select 1 from sesiones_plataforma where administrador_id = $1", [admin.id]));
    expect(rowCount).toBe(1);
    expect(await validarSesionPlataforma(vigente!.token)).not.toBeNull();
  });
});

describe("doble factor de plataforma", () => {
  // Vectores del RFC 6238 con SHA-1, recortados a 6 dígitos.
  it("calcula los códigos del estándar y convierte la clave en base32", () => {
    const secreto = Buffer.from("12345678901234567890");
    for (const [segundos, codigo] of [[59, "287082"], [1111111109, "081804"], [1234567890, "005924"], [2000000000, "279037"]] as const) {
      expect(codigoTotp(secreto, Math.floor(segundos / 30))).toBe(codigo);
    }
    expect(aBase32(Buffer.from("Hello!\xDE\xAD\xBE\xEF", "latin1"))).toBe("JBSWY3DPEHPK3PXP");
    expect(deBase32("jbsw y3dp ehpk 3pxp").equals(Buffer.from("Hello!\xDE\xAD\xBE\xEF", "latin1"))).toBe(true);
  });

  it("acepta un paso de tolerancia y rechaza códigos viejos o ya usados", () => {
    const secreto = Buffer.from("12345678901234567890");
    const ahora = 1234567890 * 1000, paso = pasoActual(ahora);
    expect(verificarTotp(secreto, codigoTotp(secreto, paso - 1), null, ahora)).toBe(paso - 1);
    expect(verificarTotp(secreto, codigoTotp(secreto, paso + 1), null, ahora)).toBe(paso + 1);
    expect(verificarTotp(secreto, codigoTotp(secreto, paso - 2), null, ahora)).toBeNull();
    expect(verificarTotp(secreto, codigoTotp(secreto, paso), paso, ahora)).toBeNull();
    expect(verificarTotp(secreto, "12345", null, ahora)).toBeNull();
  });

  it("la contraseña sola no abre la plataforma, y la espera del código dura 10 minutos", async () => {
    const admin = await administrador();
    const sesion = (await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA }))!;
    expect(await validarSesionPlataforma(sesion.token)).toBeNull();
    expect((await sesionPendiente(sesion.token))?.totpActivo).toBe(false);
    const { rows } = await conAdmin((tx) => tx.query("select expira_en from sesiones_plataforma where administrador_id = $1", [admin.id]));
    expect(new Date(rows[0].expira_en).getTime() - Date.now()).toBeLessThanOrEqual(10 * 60 * 1000);
  });

  it("al activarlo guarda el secreto cifrado y entrega 10 códigos de respaldo guardados solo como hash", async () => {
    const admin = await administrador();
    const { secreto, codigosRespaldo } = await entrarPlataforma(admin);
    expect(codigosRespaldo).toHaveLength(10);
    const { rows } = await conAdmin((tx) => tx.query("select totp_activo, totp_secreto_cifrado from administradores_plataforma where id = $1", [admin.id]));
    expect(rows[0].totp_activo).toBe(true);
    expect(rows[0].totp_secreto_cifrado).not.toContain(aBase32(secreto));
    const codigos = await conAdmin((tx) => tx.query("select codigo_hash from codigos_respaldo_plataforma where administrador_id = $1", [admin.id]));
    expect(codigos.rowCount).toBe(10);
    expect(codigos.rows.map((f) => f.codigo_hash)).not.toContain(codigosRespaldo![0]);
    const auditoria = await conAdmin((tx) => tx.query("select accion from auditoria_plataforma where administrador_id = $1", [admin.id]));
    expect(auditoria.rows.map((f) => f.accion)).toEqual(expect.arrayContaining(["doble_factor.activado", "sesion.iniciada"]));
  });

  it("un código ya usado no sirve otra vez, y un código de respaldo sirve una sola vez", async () => {
    const admin = await administrador();
    const { secreto, codigosRespaldo } = await entrarPlataforma(admin);
    const { rows } = await conAdmin((tx) => tx.query("select totp_ultimo_paso from administradores_plataforma where id = $1", [admin.id]));
    const usado = codigoTotp(secreto, Number(rows[0].totp_ultimo_paso));
    const otra = (await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA }))!;
    expect((await verificarCodigoPlataforma(otra.token, usado)).ok).toBe(false);

    expect((await verificarCodigoPlataforma(otra.token, codigosRespaldo![0].toLowerCase())).ok).toBe(true);
    expect(await validarSesionPlataforma(otra.token)).not.toBeNull();
    const tercera = (await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA }))!;
    expect((await verificarCodigoPlataforma(tercera.token, codigosRespaldo![0])).ok).toBe(false);
  });

  it("al activarlo no acepta códigos de respaldo, solo el de la app", async () => {
    const admin = await administrador();
    const sesion = (await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA }))!;
    await prepararDobleFactor(sesion.token);
    expect((await verificarCodigoPlataforma(sesion.token, "AAAAA-AAAAA")).ok).toBe(false);
    expect(await validarSesionPlataforma(sesion.token)).toBeNull();
  });

  it("tras 5 códigos incorrectos bloquea la cuenta y anula la espera, aunque luego llegue el correcto", async () => {
    const admin = await administrador();
    const { secreto } = await entrarPlataforma(admin);
    await conAdmin((tx) => tx.query("update administradores_plataforma set totp_ultimo_paso = null where id = $1", [admin.id]));
    const sesion = (await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA }))!;
    const resultados = [];
    for (let i = 0; i < MAX_INTENTOS; i++) resultados.push(await verificarCodigoPlataforma(sesion.token, "000000"));
    expect(resultados.at(-1)).toEqual({ ok: false, bloqueado: true });
    expect((await verificarCodigoPlataforma(sesion.token, codigoTotp(secreto, pasoActual()))).ok).toBe(false);
    expect(await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA })).toBeNull();
  });

  it("una IP bloqueada no puede verificar códigos", async () => {
    const admin = await administrador();
    const { secreto } = await entrarPlataforma(admin);
    await conAdmin((tx) => tx.query("update administradores_plataforma set totp_ultimo_paso = null where id = $1", [admin.id]));
    const sesion = (await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA }))!;
    const ip = `prueba-${randomUUID()}`;
    for (let i = 0; i < 20; i++) await iniciarSesionPlataforma({ email: `nadie${i}@x.prueba`, contrasena: "x", ip });
    expect((await verificarCodigoPlataforma(sesion.token, codigoTotp(secreto, pasoActual()), ip)).ok).toBe(false);
  });

  it("restablecerlo por terminal cierra sus sesiones y obliga a activarlo de nuevo", async () => {
    const admin = await administrador();
    const { token } = await entrarPlataforma(admin);
    expect(await conAdmin((tx) => restablecerDobleFactor(tx, admin.email.toUpperCase()))).toBe(true);
    expect(await validarSesionPlataforma(token)).toBeNull();
    const codigos = await conAdmin((tx) => tx.query("select 1 from codigos_respaldo_plataforma where administrador_id = $1", [admin.id]));
    expect(codigos.rowCount).toBe(0);
    const sesion = (await iniciarSesionPlataforma({ email: admin.email, contrasena: CONTRASENA }))!;
    expect((await sesionPendiente(sesion.token))?.totpActivo).toBe(false);
    expect(await conAdmin((tx) => restablecerDobleFactor(tx, "nadie@x.prueba"))).toBe(false);
  });

  it("pos_app no puede leer los códigos de respaldo", async () => {
    await expect(obtenerPool().query("select * from codigos_respaldo_plataforma")).rejects.toThrow(/permission denied/);
  });
});

describe("gestión de negocios", () => {
  it("crea el negocio completo, y el dueño entra con la contraseña temporal", async () => {
    const admin = await administrador();
    const datos = entrada();
    const { tenantId, contrasenaTemporal } = await crearNegocioDesdePlataforma(admin, datos);

    const { rows } = await conTenant(tenantId, (tx) =>
      tx.query(`select (select count(*)::int from sucursales) as s, (select count(*)::int from bodegas) as b,
                       (select count(*)::int from cajas) as c, (select count(*)::int from impuestos) as i`),
    );
    expect(rows[0]).toEqual({ s: 1, b: 1, c: 1, i: 3 });

    const sesion = await iniciarSesion({ slug: datos.codigo, email: datos.duenoEmail, contrasena: contrasenaTemporal });
    const contexto = await validarSesion(sesion!.token);
    expect(contexto?.usuario.rol).toBe("dueno");
    expect(contexto?.usuario.debeCambiarContrasena).toBe(true);
  });

  it("no guarda la contraseña temporal en texto plano ni en la auditoría", async () => {
    const admin = await administrador();
    const { tenantId, contrasenaTemporal } = await crearNegocioDesdePlataforma(admin, entrada());
    const { rows } = await conAdmin((tx) =>
      tx.query(
        `select (select contrasena_hash from usuarios where tenant_id = $1) as hash,
                (select string_agg(detalle::text, ' ') from auditoria_plataforma where entidad_id = $1::text) as plataforma,
                (select string_agg(detalle::text, ' ') from auditoria where tenant_id = $1) as negocio`,
        [tenantId],
      ),
    );
    expect(JSON.stringify(rows[0])).not.toContain(contrasenaTemporal);
  });

  it("si algo falla no deja datos a medias", async () => {
    const admin = await administrador();
    const datos = entrada();
    await crearNegocioDesdePlataforma(admin, datos);
    await expect(crearNegocioDesdePlataforma(admin, entrada({ codigo: datos.codigo }))).rejects.toThrow(/Ya existe/);
    await expect(crearNegocioDesdePlataforma(admin, entrada({ codigo: "Con Espacios" }))).rejects.toThrow(/código/);
    await expect(crearNegocioDesdePlataforma(admin, entrada({ duenoEmail: "no-es-correo" }))).rejects.toThrow(/correo/);
    await expect(crearNegocioDesdePlataforma(admin, entrada({ perfil: "rey" }))).rejects.toThrow(/perfil/);
    const { rowCount } = await conAdmin((tx) => tx.query("select 1 from auditoria_plataforma where administrador_id = $1 and accion = 'negocio.creado'", [admin.id]));
    expect(rowCount).toBe(1);
  });

  it("un negocio desactivado queda fuera de inmediato, y puede volver", async () => {
    const admin = await administrador();
    const n = await negocioDePrueba();
    const { token } = await contextoDe(n.slug, n.email);

    await cambiarActivoNegocio(admin, n.tenantId, false);
    expect(await validarSesion(token)).toBeNull();
    expect(await buscarNegocioPublico(n.slug)).toBeNull();
    expect(await iniciarSesion({ slug: n.slug, email: n.email, contrasena: CONTRASENA })).toBeNull();

    await cambiarActivoNegocio(admin, n.tenantId, true);
    expect(await validarSesion(token)).not.toBeNull();

    const { rows } = await conAdmin((tx) => tx.query("select accion from auditoria_plataforma where entidad_id = $1 order by id", [n.tenantId]));
    expect(rows.map((f) => f.accion)).toEqual(["negocio.desactivado", "negocio.activado"]);
  });

  it("rechaza identificadores inválidos o inexistentes", async () => {
    const admin = await administrador();
    await expect(cambiarActivoNegocio(admin, "x", false)).rejects.toThrow(/no encontrado/);
    await expect(cambiarActivoNegocio(admin, randomUUID(), false)).rejects.toThrow(/no encontrado/);
  });

  it("lista y busca negocios, sin exponer su marca ni sus funciones", async () => {
    const admin = await administrador();
    const n = await negocioDePrueba();
    const { filas } = await listarNegocios(admin, { busqueda: n.slug });
    expect(filas).toHaveLength(1);
    expect(Object.keys(filas[0]).sort()).toEqual(["activo", "creado_en", "id", "nombre", "perfil", "slug"]);
  });
});

describe("cambio de contraseña", () => {
  const cambio = (actual: string, nueva: string, confirmacion = nueva) => ({ actual, nueva, confirmacion });

  it("quita la obligación, cierra otras sesiones y conserva la actual", async () => {
    const admin = await administrador();
    const datos = entrada();
    const { contrasenaTemporal: temporal } = await crearNegocioDesdePlataforma(admin, datos);
    const login = (contrasena: string) => iniciarSesion({ slug: datos.codigo, email: datos.duenoEmail, contrasena });
    const otra = await login(temporal);
    const actual = await login(temporal);
    const contexto = (await validarSesion(actual!.token))!;

    await cambiarContrasena(contexto, actual!.token, cambio(temporal, "clave-nueva-456"));

    expect((await validarSesion(actual!.token))?.usuario.debeCambiarContrasena).toBe(false);
    expect(await validarSesion(otra!.token)).toBeNull();
    expect(await login(temporal)).toBeNull();
    expect(await login("clave-nueva-456")).not.toBeNull();
  });

  it("valida la contraseña actual, el largo, la confirmación y que sea distinta", async () => {
    const n = await negocioDePrueba();
    const contexto = await contextoDe(n.slug, n.email);
    const intentar = (c: ReturnType<typeof cambio>) => cambiarContrasena(contexto, contexto.token, c);
    await expect(intentar(cambio("incorrecta-123", "clave-nueva-456"))).rejects.toThrow(/actual/);
    await expect(intentar(cambio(CONTRASENA, "corta"))).rejects.toThrow(/al menos/);
    await expect(intentar(cambio(CONTRASENA, "clave-nueva-456", "otra-clave-789"))).rejects.toThrow(/no coinciden/);
    await expect(intentar(cambio(CONTRASENA, CONTRASENA))).rejects.toThrow(/distinta/);
  });
});
