import { env, exports } from "cloudflare:workers";
import { createAuth } from "../worker/auth";
import { createTestSession } from "../worker/routes/test-login";

export const BASE = "http://localhost";

/** Cria (ou reaproveita) um usuário e devolve o header Cookie de uma sessão válida. */
export async function loginAs(email: string, name = email.split("@")[0] ?? "Teste") {
  const { cookie, user } = await createTestSession(createAuth(env), env.BETTER_AUTH_SECRET, { email, name });
  return { cookie, user };
}

/** Faz uma requisição à API do Worker, opcionalmente autenticada. */
export function api(path: string, init: RequestInit & { cookie?: string } = {}) {
  const headers = new Headers(init.headers);
  if (init.cookie) headers.set("Cookie", init.cookie);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  return exports.default.fetch(`${BASE}${path}`, { ...init, headers });
}
