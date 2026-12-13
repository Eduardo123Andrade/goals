import type { D1Migration } from "@cloudflare/vitest-plugin";

declare global {
  namespace Cloudflare {
    interface Env {
      TEST_MIGRATIONS: D1Migration[];
    }
    // Tipa `exports` de "cloudflare:workers" com o módulo principal do Worker.
    interface GlobalProps {
      mainModule: typeof import("../worker/index");
    }
  }
}
