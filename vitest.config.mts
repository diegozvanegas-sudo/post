import { existsSync } from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";

if (existsSync(".env")) process.loadEnvFile(".env");

// Las pruebas usan su propia base, pos_test, y nunca tocan los datos de pos.
function haciaBaseDePrueba(url: string | undefined) {
  if (!url) throw new Error("Faltan las variables de la base. Crea tu archivo .env a partir de .env.example.");
  const destino = new URL(url);
  destino.pathname = "/pos_test";
  return destino.toString();
}

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/preparar-base.ts"],
    env: {
      DATABASE_URL: haciaBaseDePrueba(process.env.DATABASE_URL),
      DATABASE_ADMIN_URL: haciaBaseDePrueba(process.env.DATABASE_ADMIN_URL),
      DATABASE_PLATAFORMA_URL: haciaBaseDePrueba(process.env.DATABASE_PLATAFORMA_URL),
    },
  },
});
