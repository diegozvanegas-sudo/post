import { Client, Pool, type PoolClient } from "pg";

export type Tx = PoolClient | Client;

const global_ = globalThis as unknown as { poolPos?: Pool };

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
  global_.poolPos = undefined;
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

/** Solo para tareas de plataforma, como crear negocios. Nunca se usa en una petición de un usuario. */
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
