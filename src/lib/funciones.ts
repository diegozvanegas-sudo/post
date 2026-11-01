export const FUNCIONES = [
  "venta_mostrador",
  "caja_turnos",
  "clientes",
  "compras",
  "listas_precios",
  "credito_clientes",
  "pedidos",
  "despacho",
  "vendedores_rutas",
  "varias_bodegas",
  "unidades_empaque",
  "lotes_vencimientos",
] as const;

export type Funcion = (typeof FUNCIONES)[number];
export type FuncionesActivas = Partial<Record<Funcion, boolean>>;
export type Perfil = "tienda" | "distribuidora" | "personalizado";

/** El perfil es solo el punto de partida; después cada negocio ajusta sus funciones. */
export const FUNCIONES_POR_PERFIL: Record<Perfil, readonly Funcion[]> = {
  tienda: ["venta_mostrador", "caja_turnos"],
  distribuidora: ["clientes", "compras", "listas_precios", "credito_clientes", "pedidos", "despacho", "unidades_empaque"],
  personalizado: [],
};

export function funcionesDePerfil(perfil: Perfil): FuncionesActivas {
  return Object.fromEntries(FUNCIONES_POR_PERFIL[perfil].map((f) => [f, true]));
}

export function funcionActiva(funciones: FuncionesActivas, funcion: Funcion) {
  return funciones[funcion] === true;
}
