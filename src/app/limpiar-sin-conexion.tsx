"use client";

import { useEffect } from "react";

/** Al llegar a la entrada, la copia guardada de la caja se borra: nadie la abre sin conexión tras salir. */
export function LimpiarSinConexion() {
  useEffect(() => {
    if ("caches" in window) void caches.delete("pos-paginas-v1");
  }, []);
  return null;
}
