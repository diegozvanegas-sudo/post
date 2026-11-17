import type { NextConfig } from "next";

const produccion = process.env.NODE_ENV === "production";

// Next.js inserta scripts en línea para arrancar la página, y la marca de cada negocio va en atributos style:
// por eso 'unsafe-inline' en scripts y estilos. El logo del negocio puede venir de cualquier dirección https.
// En desarrollo, Next.js además necesita 'unsafe-eval'.
const politica = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${produccion ? "" : " 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const encabezados = [
  { key: "Content-Security-Policy", value: politica },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // La cámara queda permitida para un lector de códigos por cámara en el futuro.
  { key: "Permissions-Policy", value: "microphone=(), geolocation=(), payment=(), usb=()" },
  // Solo tiene efecto sobre https; en el equipo local se ignora.
  ...(produccion ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }] : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: encabezados }];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
