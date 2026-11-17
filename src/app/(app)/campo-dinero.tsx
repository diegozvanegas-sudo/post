"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { dineroDeTexto, formatearEntradaDinero, textoDeDinero } from "@/lib/decimal";

type Props = {
  /** Con `name`, el formulario envía el valor exacto sin puntos en un campo oculto. */
  name?: string;
  defaultValue?: string;
  /** Con `valor`, el componente padre guarda el valor exacto. */
  valor?: string;
  alCambiar?: (valor: string) => void;
  required?: boolean;
  placeholder?: string;
  "aria-label"?: string;
  "aria-describedby"?: string;
};

export function CampoDinero({ name, defaultValue, valor, alCambiar, ...resto }: Props) {
  const [texto, setTexto] = useState(() => textoDeDinero(valor ?? defaultValue ?? ""));
  const campo = useRef<HTMLInputElement>(null);
  const caracteresAntes = useRef<number | null>(null);

  // El padre puede vaciarlo o cambiarlo, por ejemplo al empezar una venta nueva.
  if (valor !== undefined && valor !== dineroDeTexto(texto)) setTexto(textoDeDinero(valor));

  // Al agregar puntos, el cursor no debe saltar al final si se corrige en medio del número.
  useLayoutEffect(() => {
    if (caracteresAntes.current === null || !campo.current) return;
    let posicion = 0;
    for (let vistos = 0; posicion < texto.length && vistos < caracteresAntes.current; posicion++) {
      if (texto[posicion] !== ".") vistos++;
    }
    campo.current.setSelectionRange(posicion, posicion);
    caracteresAntes.current = null;
  }, [texto]);

  return (
    <>
      <input
        {...resto}
        ref={campo}
        value={texto}
        inputMode="decimal"
        autoComplete="off"
        className="campo"
        onChange={(e) => {
          const siguiente = formatearEntradaDinero(e.target.value, texto);
          caracteresAntes.current = e.target.value.slice(0, e.target.selectionStart ?? 0).replace(/[^\d,]/g, "").length;
          setTexto(siguiente);
          alCambiar?.(dineroDeTexto(siguiente));
        }}
      />
      {name && <input type="hidden" name={name} value={dineroDeTexto(texto)} />}
    </>
  );
}
