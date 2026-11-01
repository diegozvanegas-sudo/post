import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cerrarPool, conAdmin, conTenant, obtenerPool } from "@/server/db/pool";
import { negocioDePrueba } from "./ayudas";

const TABLAS = [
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
];

let a: Awaited<ReturnType<typeof negocioDePrueba>>;
let b: Awaited<ReturnType<typeof negocioDePrueba>>;

beforeAll(async () => {
  a = await negocioDePrueba();
  b = await negocioDePrueba();
});
afterAll(cerrarPool);

describe("aislamiento entre negocios en la base de datos", () => {
  it("la aplicación usa un rol sin privilegios para saltarse las políticas", async () => {
    const { rows } = await obtenerPool().query(
      "select rolsuper, rolbypassrls from pg_roles where rolname = current_user",
    );
    expect(rows[0]).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it("toda tabla con tenant_id, incluidas las futuras, tiene políticas activas y forzadas", async () => {
    const { rows } = await conAdmin((tx) =>
      tx.query(`
        select c.relname
        from pg_class c
        join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relkind = 'r'
          and (c.relname = 'tenants' or exists (
            select 1 from pg_attribute at where at.attrelid = c.oid and at.attname = 'tenant_id' and not at.attisdropped
          ))
          and not (c.relrowsecurity and c.relforcerowsecurity
            and exists (select 1 from pg_policy p where p.polrelid = c.oid))`),
    );
    expect(rows).toEqual([]);
  });

  it.each(["tenants", ...TABLAS])("sin negocio definido no se ve ninguna fila de %s", async (tabla) => {
    const { rowCount } = await obtenerPool().query(`select 1 from ${tabla}`);
    expect(rowCount).toBe(0);
  });

  it.each(TABLAS)("cada negocio solo ve sus propias filas de %s", async (tabla) => {
    const { rows } = await conTenant(a.tenantId, (tx) => tx.query(`select distinct tenant_id from ${tabla}`));
    expect(rows.every((fila) => fila.tenant_id === a.tenantId)).toBe(true);
  });

  it("un negocio solo ve su propio registro en tenants", async () => {
    const { rows } = await conTenant(a.tenantId, (tx) => tx.query("select id from tenants"));
    expect(rows).toEqual([{ id: a.tenantId }]);
  });

  it("no se pueden crear filas a nombre de otro negocio", async () => {
    await expect(
      conTenant(a.tenantId, (tx) =>
        tx.query("insert into sucursales (tenant_id, nombre) values ($1, 'Intrusa')", [b.tenantId]),
      ),
    ).rejects.toThrow(/row-level security/);
  });

  it("no se pueden modificar datos de otro negocio", async () => {
    const { rowCount } = await conTenant(a.tenantId, (tx) =>
      tx.query("update usuarios set nombre = 'Hackeado' where id = $1", [b.duenoId]),
    );
    expect(rowCount).toBe(0);
    const tenant = await conTenant(a.tenantId, (tx) =>
      tx.query("update tenants set nombre = 'Hackeado' where id = $1", [b.tenantId]),
    );
    expect(tenant.rowCount).toBe(0);
  });

  it("no se puede mover una fila a otro negocio", async () => {
    await expect(
      conTenant(a.tenantId, (tx) => tx.query("update sucursales set tenant_id = $1", [b.tenantId])),
    ).rejects.toThrow(/row-level security/);
  });

  it("una bodega no puede apuntar a la sucursal de otro negocio", async () => {
    const sucursalB = await conTenant(b.tenantId, (tx) => tx.query("select id from sucursales limit 1"));
    await expect(
      conTenant(a.tenantId, (tx) =>
        tx.query("insert into bodegas (tenant_id, sucursal_id, nombre) values ($1, $2, 'Cruzada')", [
          a.tenantId,
          sucursalB.rows[0].id,
        ]),
      ),
    ).rejects.toThrow(/foreign key/);
  });

  it("la auditoría no se puede modificar ni borrar", async () => {
    await expect(conTenant(a.tenantId, (tx) => tx.query("update auditoria set accion = 'x'"))).rejects.toThrow(
      /permission denied/,
    );
    await expect(conTenant(a.tenantId, (tx) => tx.query("delete from auditoria"))).rejects.toThrow(/permission denied/);
  });

  it("la aplicación no puede crear negocios ni cambiar el código de uno", async () => {
    await expect(
      conTenant(a.tenantId, (tx) => tx.query("insert into tenants (slug, nombre, perfil) values ('x', 'x', 'tienda')")),
    ).rejects.toThrow(/permission denied/);
    await expect(conTenant(a.tenantId, (tx) => tx.query("update tenants set slug = 'otro'"))).rejects.toThrow(
      /permission denied/,
    );
  });

  it("el negocio definido no se filtra a la siguiente consulta de la misma conexión", async () => {
    await conTenant(a.tenantId, (tx) => tx.query("select 1"));
    const { rows } = await obtenerPool().query("select tenant_actual() as tenant");
    expect(rows[0].tenant).toBeNull();
  });
});
