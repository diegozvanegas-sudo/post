"use client";

import { useState, useTransition } from "react";

type Resultado = { error?: string; contrasena?: string };

/** Pide confirmar porque cierra las sesiones de esa persona. Lo usan los negocios y la plataforma. */
export function BotonRestablecer({ nombre, restablecer }: { nombre: string; restablecer: () => Promise<Resultado> }) {
  const [confirmando, setConfirmando] = useState(false);
  const [resultado, setResultado] = useState<Resultado>({});
  const [enviando, iniciar] = useTransition();

  if (resultado.contrasena) {
    return (
      <div role="status" className="max-w-xs space-y-1">
        <p className="font-semibold">Guarda esta contraseña: no se vuelve a mostrar. Deberá cambiarla al entrar.</p>
        <p className="break-all font-mono">{resultado.contrasena}</p>
      </div>
    );
  }
  return (
    <div className="space-y-2">
      {confirmando ? (
        <div className="flex flex-wrap gap-2">
          <button
            className="boton-secundario"
            disabled={enviando}
            aria-label={`Confirmar restablecer contraseña de ${nombre}`}
            onClick={() => iniciar(async () => setResultado(await restablecer()))}
          >
            {enviando ? "Restableciendo…" : "Confirmar"}
          </button>
          <button className="boton-secundario" disabled={enviando} onClick={() => setConfirmando(false)}>Cancelar</button>
        </div>
      ) : (
        <button className="boton-secundario" aria-label={`Restablecer contraseña de ${nombre}`} onClick={() => setConfirmando(true)}>
          Restablecer contraseña
        </button>
      )}
      {resultado.error && <p role="alert" className="text-error">{resultado.error}</p>}
    </div>
  );
}
