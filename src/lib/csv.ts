export type RegistroCsv = { linea: number; campos: string[] };

/** Excel en español suele separar con punto y coma, así que el separador se detecta en el encabezado. */
function detectarSeparador(texto: string) {
  const primera = texto.split(/\r?\n/, 1)[0];
  return primera.split(";").length > primera.split(",").length ? ";" : ",";
}

export function leerCsv(textoOriginal: string) {
  const texto = textoOriginal.replace(/^﻿/, "");
  const separador = detectarSeparador(texto);
  const registros: RegistroCsv[] = [];
  let campos: string[] = [];
  let campo = "";
  let entreComillas = false;
  let linea = 1;
  let lineaInicio = 1;

  const cerrarRegistro = () => {
    campos.push(campo);
    if (campos.some((c) => c.trim() !== "")) registros.push({ linea: lineaInicio, campos });
    campos = [];
    campo = "";
  };

  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (entreComillas) {
      if (c === '"' && texto[i + 1] === '"') {
        campo += '"';
        i++;
      } else if (c === '"') {
        entreComillas = false;
      } else {
        if (c === "\n") linea++;
        campo += c;
      }
    } else if (c === '"' && campo === "") {
      entreComillas = true;
    } else if (c === separador) {
      campos.push(campo);
      campo = "";
    } else if (c === "\n") {
      cerrarRegistro();
      linea++;
      lineaInicio = linea;
    } else if (c !== "\r") {
      campo += c;
    }
  }
  if (entreComillas) return { registros, error: `Hay comillas sin cerrar desde la línea ${lineaInicio}.` };
  cerrarRegistro();
  return { registros, error: null };
}

/** Los archivos de Excel pueden venir en UTF-8 o en Windows-1252. */
export function decodificarTexto(bytes: Uint8Array) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}
