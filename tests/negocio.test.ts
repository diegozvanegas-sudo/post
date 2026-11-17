import { afterAll, describe, expect, it } from "vitest";
import { funcionActiva, funcionesDePerfil } from "@/lib/funciones";
import { contraste, marcaSchema, MARCA_POR_DEFECTO, normalizarMarca, textoSobre, tokensDeMarca } from "@/lib/marca";
import { puede, puedeGestionarRol } from "@/lib/permisos";
import { buscarNegocioPublico } from "@/server/auth/sesiones";
import { cerrarPool, conTenant } from "@/server/db/pool";
import { obtenerEstructura } from "@/server/negocio/estructura";
import { guardarMarca } from "@/server/negocio/marca";
import { cambiarActivoUsuario, crearUsuario, guardarAjustesUsuarios, listarUsuarios, obtenerAjustesUsuarios } from "@/server/negocio/usuarios";
import { crearNegocio } from "@/server/plataforma/crear-negocio";
import { actorDe, contextoDe, CONTRASENA, negocioDePrueba } from "./ayudas";

afterAll(cerrarPool);

const usuario = (rol: string, email = `${rol}@x.prueba`) => ({ nombre: rol, email, contrasena: CONTRASENA, rol });

describe("creación de negocios", () => {
  it("crea sucursal, bodega y caja automáticamente", async () => {
    const n = await negocioDePrueba();
    const estructura = await obtenerEstructura({ tenantId: n.tenantId });
    expect(estructura.sucursales).toHaveLength(1);
    expect(estructura.bodegas).toHaveLength(1);
    expect(estructura.cajas).toHaveLength(1);
  });

  it("el perfil define las funciones iniciales", async () => {
    const tienda = await negocioDePrueba("tienda");
    const distribuidora = await negocioDePrueba("distribuidora");
    const leer = (id: string) =>
      conTenant(id, async (tx) => (await tx.query("select funciones from tenants")).rows[0].funciones);
    expect(funcionActiva(await leer(tienda.tenantId), "venta_mostrador")).toBe(true);
    expect(funcionActiva(await leer(tienda.tenantId), "credito_clientes")).toBe(false);
    expect(funcionActiva(await leer(distribuidora.tenantId), "credito_clientes")).toBe(true);
    expect(funcionesDePerfil("personalizado")).toEqual({});
  });

  it("rechaza códigos repetidos o inválidos sin dejar datos a medias", async () => {
    const n = await negocioDePrueba();
    const dueno = { nombre: "D", email: "d@x.prueba", contrasena: CONTRASENA };
    await expect(crearNegocio({ nombre: "Otro", slug: n.slug, perfil: "tienda", dueno })).rejects.toThrow(/Ya existe/);
    await expect(crearNegocio({ nombre: "Otro", slug: "Con Espacios", perfil: "tienda", dueno })).rejects.toThrow(/código/);
    await expect(crearNegocio({ nombre: "", slug: "valido", perfil: "tienda", dueno })).rejects.toThrow(/nombre/);
    expect(await buscarNegocioPublico("valido")).toBeNull();
  });
});

describe("marca", () => {
  it("cada negocio guarda y ve su propia marca", async () => {
    const a = await negocioDePrueba();
    const b = await negocioDePrueba();
    await guardarMarca(actorDe(a.tenantId, a.duenoId, "dueno"), { ...MARCA_POR_DEFECTO, colorPrimario: "#B91C1C" });
    expect((await buscarNegocioPublico(a.slug))?.marca.colorPrimario).toBe("#b91c1c");
    expect((await buscarNegocioPublico(b.slug))?.marca.colorPrimario).toBe(MARCA_POR_DEFECTO.colorPrimario);
  });

  it("rechaza colores ilegibles sobre el tema", () => {
    expect(marcaSchema.safeParse({ ...MARCA_POR_DEFECTO, colorPrimario: "#ffff00" }).success).toBe(false);
    expect(marcaSchema.safeParse({ ...MARCA_POR_DEFECTO, tema: "oscuro", colorPrimario: "#111111" }).success).toBe(false);
  });

  it("rechaza intentos de inyectar CSS y logos que no sean https", () => {
    expect(marcaSchema.safeParse({ ...MARCA_POR_DEFECTO, colorPrimario: "red;background:url(x)" }).success).toBe(false);
    expect(marcaSchema.safeParse({ ...MARCA_POR_DEFECTO, logoUrl: "javascript:alert(1)" }).success).toBe(false);
    expect(marcaSchema.safeParse({ ...MARCA_POR_DEFECTO, logoUrl: "http://x.co/a.png" }).success).toBe(false);
    expect(marcaSchema.safeParse({ ...MARCA_POR_DEFECTO, tipografia: "Comic; x" }).success).toBe(false);
  });

  it("el texto sobre el color principal siempre es legible", () => {
    for (const color of ["#000000", "#ffffff", "#777777", "#b91c1c", "#34d399", "#1d4ed8"]) {
      expect(contraste(color, textoSobre(color))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("una marca vacía o dañada usa el tema por defecto", () => {
    expect(normalizarMarca({})).toEqual(MARCA_POR_DEFECTO);
    expect(normalizarMarca({ colorPrimario: "dañado" })).toEqual(MARCA_POR_DEFECTO);
    expect(tokensDeMarca(MARCA_POR_DEFECTO)).toHaveProperty("--marca-primario", MARCA_POR_DEFECTO.colorPrimario);
  });

  it("un cajero no puede cambiar la marca", async () => {
    const n = await negocioDePrueba();
    await expect(guardarMarca(actorDe(n.tenantId, n.duenoId, "cajero"), MARCA_POR_DEFECTO)).rejects.toThrow(/permiso/);
  });
});

describe("permisos y usuarios", () => {
  it("define qué puede hacer cada rol", () => {
    expect(puede("dueno", "usuarios:gestionar")).toBe(true);
    expect(puede("cajero", "usuarios:gestionar")).toBe(false);
    expect(puedeGestionarRol("administrador", "cajero")).toBe(true);
    expect(puedeGestionarRol("administrador", "dueno")).toBe(false);
    expect(puedeGestionarRol("cajero", "cajero")).toBe(false);
  });

  it("un administrador no puede crear dueños ni administradores", async () => {
    const n = await negocioDePrueba();
    const admin = actorDe(n.tenantId, n.duenoId, "administrador");
    await expect(crearUsuario(admin, usuario("dueno"))).rejects.toThrow(/permiso/);
    await expect(crearUsuario(admin, usuario("administrador"))).rejects.toThrow(/permiso/);
    await expect(crearUsuario(admin, usuario("cajero"))).resolves.toBeTruthy();
  });

  it("un cajero no puede crear ni listar usuarios", async () => {
    const n = await negocioDePrueba();
    const cajero = actorDe(n.tenantId, n.duenoId, "cajero");
    await expect(crearUsuario(cajero, usuario("cajero"))).rejects.toThrow(/permiso/);
    await expect(listarUsuarios(cajero)).rejects.toThrow(/permiso/);
  });

  it("valida los datos y rechaza correos repetidos", async () => {
    const n = await negocioDePrueba();
    const dueno = actorDe(n.tenantId, n.duenoId, "dueno");
    await expect(crearUsuario(dueno, usuario("cajero", "no-es-correo"))).rejects.toThrow(/correo/);
    await expect(crearUsuario(dueno, { ...usuario("cajero"), contrasena: "corta" })).rejects.toThrow(/contraseña/);
    await expect(crearUsuario(dueno, { ...usuario("cajero"), rol: "rey" })).rejects.toThrow(/rol/);
    await crearUsuario(dueno, usuario("cajero"));
    await expect(crearUsuario(dueno, usuario("cajero", "CAJERO@x.prueba"))).rejects.toThrow(/Ya existe/);
  });

  it("el mismo correo puede existir en dos negocios distintos", async () => {
    const a = await negocioDePrueba();
    const b = await negocioDePrueba();
    await crearUsuario(actorDe(a.tenantId, a.duenoId, "dueno"), usuario("cajero"));
    await expect(crearUsuario(actorDe(b.tenantId, b.duenoId, "dueno"), usuario("cajero"))).resolves.toBeTruthy();
  });

  it("nadie puede desactivarse a sí mismo y un administrador no puede desactivar al dueño", async () => {
    const n = await negocioDePrueba();
    const dueno = actorDe(n.tenantId, n.duenoId, "dueno");
    await expect(cambiarActivoUsuario(dueno, n.duenoId, false)).rejects.toThrow(/propia/);
    const adminId = await crearUsuario(dueno, usuario("administrador"));
    await expect(
      cambiarActivoUsuario(actorDe(n.tenantId, adminId, "administrador"), n.duenoId, false),
    ).rejects.toThrow(/permiso/);
  });

  it("no se pueden desactivar usuarios de otro negocio", async () => {
    const a = await negocioDePrueba();
    const b = await negocioDePrueba();
    await expect(cambiarActivoUsuario(actorDe(a.tenantId, a.duenoId, "dueno"), b.duenoId, false)).rejects.toThrow(
      /no encontrado/,
    );
  });

  it("los cambios sensibles quedan en la auditoría con su autor", async () => {
    const n = await negocioDePrueba();
    const dueno = actorDe(n.tenantId, n.duenoId, "dueno");
    const id = await crearUsuario(dueno, usuario("cajero"));
    await cambiarActivoUsuario(dueno, id, false);
    await guardarMarca(dueno, MARCA_POR_DEFECTO);
    const { rows } = await conTenant(n.tenantId, (tx) =>
      tx.query("select accion from auditoria where usuario_id = $1 order by id", [n.duenoId]),
    );
    expect(rows.map((f) => f.accion)).toEqual(["usuario.creado", "usuario.desactivado", "marca.actualizada"]);
  });
});

describe("contraseña inicial de usuarios nuevos", () => {
  it("por defecto, quien recibe una cuenta nueva debe cambiar la contraseña al entrar", async () => {
    const n = await negocioDePrueba();
    const dueno = actorDe(n.tenantId, n.duenoId, "dueno");
    expect(await obtenerAjustesUsuarios(dueno)).toEqual({ cambiarContrasenaInicial: true });
    const email = `nuevo@${n.slug}.prueba`;
    await crearUsuario(dueno, usuario("cajero", email));
    expect((await contextoDe(n.slug, email)).usuario.debeCambiarContrasena).toBe(true);
  });

  it("solo el dueño lo desactiva, y aplica a los usuarios que se creen después", async () => {
    const n = await negocioDePrueba();
    const dueno = actorDe(n.tenantId, n.duenoId, "dueno");
    const antes = `antes@${n.slug}.prueba`;
    await crearUsuario(dueno, usuario("cajero", antes));
    await expect(guardarAjustesUsuarios(actorDe(n.tenantId, n.duenoId, "administrador"), { cambiarContrasenaInicial: false })).rejects.toThrow(/permiso/);
    await expect(obtenerAjustesUsuarios(actorDe(n.tenantId, n.duenoId, "cajero"))).rejects.toThrow(/permiso/);
    await guardarAjustesUsuarios(dueno, { cambiarContrasenaInicial: false });
    const despues = `despues@${n.slug}.prueba`;
    await crearUsuario(dueno, usuario("cajero", despues));
    expect((await contextoDe(n.slug, despues)).usuario.debeCambiarContrasena).toBe(false);
    expect((await contextoDe(n.slug, antes)).usuario.debeCambiarContrasena).toBe(true);
  });
});
