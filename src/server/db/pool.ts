import { Client, Pool, type PoolClient } from "pg";

export type Tx = PoolClient | Client;

const global_ = globalThis as unknown as { poolPos?: Pool; poolPlataforma?: Pool };

export function obtenerPool() {
  if (!global_.poolPos) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error("Falta la variable de entorno DATABASE_URL");
    global_.poolPos = new Pool({ connectionString, max: 10 });
  }
  return global_.poolPos;
}

export async function cerrarPool() {
  await global_.poolPos?.end();
  await global_.poolPlataforma?.end();
  global_.poolPos = undefined;
  global_.poolPlataforma = undefined;
}

async function enTransaccion<T>(cliente: Tx, fn: (tx: Tx) => Promise<T>) {
  await cliente.query("begin");
  try {
    const resultado = await fn(cliente);
    await cliente.query("commit");
    return resultado;
  } catch (error) {
    await cliente.query("rollback").catch(() => undefined);
    throw error;
  }
}

/** Toda consulta de datos de un negocio pasa por aquí: las políticas de la base solo dejan ver ese negocio. */
export async function conTenant<T>(tenantId: string, fn: (tx: Tx) => Promise<T>) {
  const cliente = await obtenerPool().connect();
  try {
    return await enTransaccion(cliente, async (tx) => {
      await tx.query("select set_config('app.tenant_id', $1, true)", [tenantId]);
      return fn(tx);
    });
  } finally {
    cliente.release();
  }
}

/** Para las pantallas de /plataforma. Este rol gestiona negocios, pero no puede leer sus datos. */
export async function conPlataforma<T>(fn: (tx: Tx) => Promise<T>) {
  if (!global_.poolPlataforma) {
    const connectionString = process.env.DATABASE_PLATAFORMA_URL;
    if (!connectionString) throw new Error("Falta la variable de entorno DATABASE_PLATAFORMA_URL");
    global_.poolPlataforma = new Pool({ connectionString, max: 3 });
  }
  const cliente = await global_.poolPlataforma.connect();
  try {
    return await enTransaccion(cliente, fn);
  } finally {
    cliente.release();
  }
}

/** Solo para la terminal y las pruebas. Nunca se usa en una petición de un usuario. */
export async function conAdmin<T>(fn: (tx: Tx) => Promise<T>) {
  const connectionString = process.env.DATABASE_ADMIN_URL;
  if (!connectionString) throw new Error("Falta la variable de entorno DATABASE_ADMIN_URL");
  const cliente = new Client({ connectionString });
  await cliente.connect();
  try {
    return await enTransaccion(cliente, fn);
  } finally {
    await cliente.end();
  }
}
