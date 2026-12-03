import { randomUUID } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { ipDeCabeceras } from "@/server/auth/limite-ip";
import { limpiarSesionesVencidas } from "@/server/auth/limpieza";
import { cerrarSesion, iniciarSesion, MAX_INTENTOS, validarSesion } from "@/server/auth/sesiones";
import { cerrarPool, conAdmin, conTenant } from "@/server/db/pool";
import { cambiarActivoUsuario, crearUsuario } from "@/server/negocio/usuarios";
import { actorDe, CONTRASENA, negocioDePrueba } from "./ayudas";

afterAll(cerrarPool);

describe("sesiones", () => {
  it("entra con datos correctos y el contexto sale de la sesión", async () => {
    const n = await negocioDePrueba();
    const sesion = await iniciarSesion({ slug: n.slug, email: n.email.toUpperCase(), contrasena: CONTRASENA });
    const contexto = await validarSesion(sesion!.token);
    expect(contexto?.tenantId).toBe(n.tenantId);
    expect(contexto?.usuario.rol).toBe("dueno");
  });

  it("guarda el token solo como hash", async () => {
    const n = await negocioDePrueba();
    const sesion = await iniciarSesion({ slug: n.slug, email: n.email, contrasena: CONTRASENA });
    const { rows } = await conTenant(n.tenantId, (tx) => tx.query("select token_hash from sesiones"));
    expect(rows.map((f) => f.token_hash)).not.toContain(sesion!.token);
  });

  it("rechaza contraseña incorrecta, correo desconocido y negocio inexistente", async () => {
    const n = await negocioDePrueba();
    expect(await iniciarSesion({ slug: n.slug, email: n.email, contrasena: "incorrecta-123" })).toBeNull();
    expect(await iniciarSesion({ slug: n.slug, email: "nadie@x.prueba", contrasena: CONTRASENA })).toBeNull();
    expect(await iniciarSesion({ slug: "no-existe", email: n.email, contrasena: CONTRASENA })).toBeNull();
  });

  it("una cuenta de un negocio no entra por la entrada de otro", async () => {
    const a = await negocioDePrueba();
    const b = await negocioDePrueba();
    expect(await iniciarSesion({ slug: b.slug, email: a.email, contrasena: CONTRASENA })).toBeNull();
  });

  it("bloquea la cuenta tras varios intentos fallidos, incluso con la contraseña correcta", async () => {
    const n = await negocioDePrueba();
    for (let i = 0; i < MAX_INTENTOS; i++) {
      await iniciarSesion({ slug: n.slug, email: n.email, contrasena: "incorrecta-123" });
    }
    expect(await iniciarSesion({ slug: n.slug, email: n.email, contrasena: CONTRASENA })).toBeNull();
    const { rows } = await conTenant(n.tenantId, (tx) =>
      tx.query("select 1 from auditoria where accion = 'sesion.bloqueada'"),
    );
    expect(rows).toHaveLength(1);
  });

  it("un token inválido o cerrado deja de funcionar", async () => {
    const n = await negocioDePrueba();
    const sesion = await iniciarSesion({ slug: n.slug, email: n.email, contrasena: CONTRASENA });
    expect(await validarSesion("token-falso")).toBeNull();
    await cerrarSesion(sesion!.token);
    expect(await validarSesion(sesion!.token)).toBeNull();
  });

  it("una sesión vencida deja de funcionar", async () => {
    const n = await negocioDePrueba();
    const sesion = await iniciarSesion({ slug: n.slug, email: n.email, contrasena: CONTRASENA });
    await conAdmin((tx) =>
      tx.query("update sesiones set expira_en = now() - interval '1 minute' where tenant_id = $1", [n.tenantId]),
    );
    expect(await validarSesion(sesion!.token)).toBeNull();
  });

  it("la limpieza borra las sesiones vencidas de todos los negocios y conserva las vigentes", async () => {
    const a = await negocioDePrueba();
    const b = await negocioDePrueba();
    const vencida = await iniciarSesion({ slug: a.slug, email: a.email, contrasena: CONTRASENA });
    const vigente = await iniciarSesion({ slug: b.slug, email: b.email, contrasena: CONTRASENA });
    await conAdmin((tx) => tx.query("update sesiones set expira_en = now() - interval '1 minute' where tenant_id = $1", [a.tenantId]));
    const { negocios } = await limpiarSesionesVencidas();
    expect(negocios).toBeGreaterThanOrEqual(1);
    const cuantas = async (tenantId: string) =>
      (await conAdmin((tx) => tx.query("select 1 from sesiones where tenant_id = $1", [tenantId]))).rowCount;
    expect(await cuantas(a.tenantId)).toBe(0);
    expect(await cuantas(b.tenantId)).toBe(1);
    expect(await validarSesion(vigente!.token)).not.toBeNull();
    expect(vencida).not.toBeNull();
  });

  it("desactivar un usuario cierra sus sesiones y le impide entrar", async () => {
    const n = await negocioDePrueba();
    const dueno = actorDe(n.tenantId, n.duenoId, "dueno");
    const email = "cajero@x.prueba";
    const id = await crearUsuario(dueno, { nombre: "Cajero", email, contrasena: CONTRASENA, rol: "cajero" });
    const sesion = await iniciarSesion({ slug: n.slug, email, contrasena: CONTRASENA });

    await cambiarActivoUsuario(dueno, id, false);

    expect(await validarSesion(sesion!.token)).toBeNull();
    expect(await iniciarSesion({ slug: n.slug, email, contrasena: CONTRASENA })).toBeNull();
  });

  it("un negocio desactivado no puede usar sus sesiones", async () => {
    const n = await negocioDePrueba();
    const sesion = await iniciarSesion({ slug: n.slug, email: n.email, contrasena: CONTRASENA });
    await conAdmin((tx) => tx.query("update tenants set activo = false where id = $1", [n.tenantId]));
    expect(await validarSesion(sesion!.token)).toBeNull();
  });
});

describe("límite por dirección IP", () => {
  const ipNueva = () => `prueba-${randomUUID()}`;

  it("toma la última entrada de la cabecera, la que agrega el proxy", () => {
    const cabeceras = (valor: string | null) => ({ get: () => valor });
    expect(ipDeCabeceras(cabeceras("1.1.1.1, 10.0.0.5"))).toBe("10.0.0.5");
    expect(ipDeCabeceras(cabeceras("203.0.113.7"))).toBe("203.0.113.7");
    expect(ipDeCabeceras(cabeceras(null))).toBeNull();
    expect(ipDeCabeceras(cabeceras(" , "))).toBeNull();
  });

  it("tras 20 fallos con correos distintos bloquea esa IP, aun con datos correctos, y no las demás", async () => {
    const n = await negocioDePrueba();
    const ip = ipNueva();
    for (let i = 0; i < 20; i++) {
      expect(await iniciarSesion({ slug: n.slug, email: `nadie${i}@x.prueba`, contrasena: "incorrecta-123", ip })).toBeNull();
    }
    expect(await iniciarSesion({ slug: n.slug, email: n.email, contrasena: CONTRASENA, ip })).toBeNull();
    expect(await iniciarSesion({ slug: n.slug, email: n.email, contrasena: CONTRASENA, ip: ipNueva() })).not.toBeNull();
    expect(await iniciarSesion({ slug: n.slug, email: n.email, contrasena: CONTRASENA })).not.toBeNull();
  });

  it("cuenta también los intentos contra negocios inexistentes y contra otros negocios", async () => {
    const a = await negocioDePrueba();
    const b = await negocioDePrueba();
    const ip = ipNueva();
    for (let i = 0; i < 10; i++) await iniciarSesion({ slug: "no-existe", email: "x@x.prueba", contrasena: "x", ip });
    for (let i = 0; i < 10; i++) await iniciarSesion({ slug: a.slug, email: `nadie${i}@x.prueba`, contrasena: "x", ip });
    expect(await iniciarSesion({ slug: b.slug, email: b.email, contrasena: CONTRASENA, ip })).toBeNull();
  });

  it("menos fallos que el límite no bloquean", async () => {
    const n = await negocioDePrueba();
    const ip = ipNueva();
    for (let i = 0; i < 19; i++) await iniciarSesion({ slug: n.slug, email: `nadie${i}@x.prueba`, contrasena: "x", ip });
    expect(await iniciarSesion({ slug: n.slug, email: n.email, contrasena: CONTRASENA, ip })).not.toBeNull();
  });

  it("la web no puede leer ni escribir la tabla de intentos", async () => {
    await expect(conTenant((await negocioDePrueba()).tenantId, (tx) => tx.query("select * from intentos_ip"))).rejects.toThrow(/permission denied/);
  });
});
