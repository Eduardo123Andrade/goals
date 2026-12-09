import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        // API e regras de negócio rodando dentro do runtime dos Workers (workerd + D1 local isolado).
        plugins: [
          cloudflareTest(async () => {
            const migrations = await readD1Migrations(path.join(import.meta.dirname, "worker/db/migrations"));
            return {
              wrangler: { configPath: "./wrangler.jsonc" },
              miniflare: {
                bindings: {
                  ENVIRONMENT: "test",
                  TEST_MIGRATIONS: migrations,
                  BETTER_AUTH_SECRET: "segredo-de-teste-com-pelo-menos-32-caracteres",
                  BETTER_AUTH_URL: "http://localhost",
                  GOOGLE_CLIENT_ID: "google-client-id-teste",
                  GOOGLE_CLIENT_SECRET: "google-client-secret-teste",
                },
              },
            };
          }),
        ],
        test: {
          name: "worker",
          include: ["worker/**/*.test.ts"],
          setupFiles: ["./test/apply-migrations.ts"],
        },
      },
      {
        // Componentes React em jsdom.
        plugins: [react()],
        test: {
          name: "web",
          include: ["src/**/*.test.{ts,tsx}"],
          environment: "jsdom",
          setupFiles: ["./test/setup-web.ts"],
        },
      },
    ],
  },
});
