export const ROLES = ["dueno", "administrador", "cajero", "bodeguero", "vendedor"] as const;
export type Rol = (typeof ROLES)[number];

export const NOMBRE_ROL: Record<Rol, string> = {
  dueno: "Dueño",
  administrador: "Administrador",
  cajero: "Cajero",
  bodeguero: "Bodeguero",
  vendedor: "Vendedor",
};

export type Permiso =
  | "marca:editar"
  | "usuarios:gestionar"
  | "auditoria:ver"
  | "catalogo:ver"
  | "catalogo:editar"
  | "costos:ver"
  | "inventario:ver"
  | "inventario:ajustar";

const GESTION: readonly Permiso[] = [
  "marca:editar",
  "usuarios:gestionar",
  "auditoria:ver",
  "catalogo:ver",
  "catalogo:editar",
  "costos:ver",
  "inventario:ver",
  "inventario:ajustar",
];

const PERMISOS: Record<Rol, readonly Permiso[]> = {
  dueno: GESTION,
  administrador: GESTION,
  cajero: ["catalogo:ver"],
  bodeguero: ["catalogo:ver", "inventario:ver", "inventario:ajustar"],
  vendedor: ["catalogo:ver"],
};

export function puede(rol: Rol, permiso: Permiso) {
  return PERMISOS[rol].includes(permiso);
}

/** Solo un dueño puede otorgar o retirar acceso a dueños y administradores. */
export function puedeGestionarRol(actor: Rol, objetivo: Rol) {
  if (!puede(actor, "usuarios:gestionar")) return false;
  return actor === "dueno" || (objetivo !== "dueno" && objetivo !== "administrador");
}
