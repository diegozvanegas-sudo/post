"use client";

import Link from "next/link";
import { useActionState } from "react";
import { verificarCodigoAccion } from "@/app/acciones/plataforma";

export function FormularioCodigo({ activacion }: { activacion: boolean }) {
  const [estado, accion, enviando] = useActionState(verificarCodigoAccion, {});

  if (estado.codigosRespaldo) {
    return (
      <section aria-labelledby="titulo-respaldo" className="space-y-3 rounded-lg bg-superficie p-4">
        <h2 id="titulo-respaldo" className="text-lg font-semibold">Doble factor activado</h2>
        <p>
          Guarda estos códigos de respaldo en un lugar seguro, fuera del celular. Cada uno sirve una sola vez si pierdes el
          celular. <strong>No se volverán a mostrar.</strong>
        </p>
        <ul aria-label="Códigos de respaldo" className="grid grid-cols-2 gap-2 font-mono text-lg">
          {estado.codigosRespaldo.map((c) => <li key={c}>{c}</li>)}
        </ul>
        <Link href="/plataforma" className="boton block w-full text-center">Ya los guardé, continuar</Link>
      </section>
    );
  }

  return (
    <form action={accion} className="space-y-4">
      <label className="block font-medium">
        {activacion ? "Código de 6 dígitos" : "Código"}
        <input
          name="codigo"
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode={activacion ? "numeric" : "text"}
          maxLength={20}
          className="campo font-mono tracking-widest"
        />
      </label>
      {estado.error && <p role="alert" className="text-error">{estado.error}</p>}
      <button className="boton w-full" disabled={enviando}>
        {enviando ? "Verificando…" : activacion ? "Activar y entrar" : "Verificar"}
      </button>
    </form>
  );
}
