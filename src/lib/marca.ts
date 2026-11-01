import { z } from "zod";

export const TIPOGRAFIAS = {
  sistema: { etiqueta: "Moderna", pila: 'system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif' },
  humanista: { etiqueta: "Humanista", pila: 'Verdana, "DejaVu Sans", Tahoma, sans-serif' },
  clasica: { etiqueta: "Clásica", pila: 'Georgia, Cambria, "Times New Roman", serif' },
} as const;

export type Tipografia = keyof typeof TIPOGRAFIAS;

const FONDO = { claro: "#ffffff", oscuro: "#111827" } as const;

// WCAG 2.2 pide 3:1 para componentes de interfaz; el texto sobre el color principal se elige para superar 4.5:1.
const CONTRASTE_MINIMO_FONDO = 3;

function luminancia(hex: string) {
  const canales = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = canales.map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contraste(a: string, b: string) {
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x);
  return (claro + 0.05) / (oscuro + 0.05);
}

export function textoSobre(color: string) {
  return contraste(color, "#ffffff") >= contraste(color, "#000000") ? "#ffffff" : "#000000";
}

const colorHex = z.string().regex(/^#[0-9a-fA-F]{6}$/, "Usa un color en formato #RRGGBB").toLowerCase();

export const marcaSchema = z
  .object({
    colorPrimario: colorHex,
    colorSecundario: colorHex,
    tema: z.enum(["claro", "oscuro"]),
    tipografia: z.enum(["sistema", "humanista", "clasica"]),
    logoUrl: z
      .string()
      .trim()
      .max(500)
      .refine((v) => v === "" || (URL.canParse(v) && new URL(v).protocol === "https:"), "El logo debe ser una dirección https"),
    reciboEncabezado: z.string().trim().max(300, "Máximo 300 caracteres"),
    reciboPie: z.string().trim().max(300, "Máximo 300 caracteres"),
  })
  .superRefine((marca, ctx) => {
    const fondo = FONDO[marca.tema];
    for (const campo of ["colorPrimario", "colorSecundario"] as const) {
      if (contraste(marca[campo], fondo) < CONTRASTE_MINIMO_FONDO) {
        ctx.addIssue({
          code: "custom",
          path: [campo],
          message: `Este color casi no se distingue sobre el tema ${marca.tema}. Elige uno más ${marca.tema === "claro" ? "oscuro" : "claro"}.`,
        });
      }
    }
  });

export type Marca = z.infer<typeof marcaSchema>;

export const MARCA_POR_DEFECTO: Marca = {
  colorPrimario: "#1d4ed8",
  colorSecundario: "#0f766e",
  tema: "claro",
  tipografia: "sistema",
  logoUrl: "",
  reciboEncabezado: "",
  reciboPie: "",
};

/** Un negocio sin marca configurada, o con datos dañados, usa el tema por defecto y funciona igual. */
export function normalizarMarca(guardada: unknown): Marca {
  const resultado = marcaSchema.safeParse({ ...MARCA_POR_DEFECTO, ...(guardada as object) });
  return resultado.success ? resultado.data : MARCA_POR_DEFECTO;
}

/** Variables de diseño que consumen los componentes. Los componentes son iguales para todos los negocios. */
export function tokensDeMarca(marca: Marca) {
  return {
    "--marca-primario": marca.colorPrimario,
    "--marca-sobre-primario": textoSobre(marca.colorPrimario),
    "--marca-secundario": marca.colorSecundario,
    "--fuente": TIPOGRAFIAS[marca.tipografia].pila,
  } as React.CSSProperties;
}
