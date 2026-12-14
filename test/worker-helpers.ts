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

type Json = Record<string, unknown>;

/** Atalhos para montar cenários via API (factories). */
export function client(cookie: string) {
  const call = async <T = Json>(method: string, path: string, body?: unknown) => {
    const res = await api(path, { method, cookie, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, body: (text ? JSON.parse(text) : null) as T };
  };
  return {
    get: <T = Json>(path: string) => call<T>("GET", path),
    post: <T = Json>(path: string, body?: unknown) => call<T>("POST", path, body ?? {}),
    patch: <T = Json>(path: string, body: unknown) => call<T>("PATCH", path, body),
    put: <T = Json>(path: string, body: unknown) => call<T>("PUT", path, body),
    del: (path: string) => call("DELETE", path),

    async makeCycle(over: Json = {}) {
      const r = await call<{ id: string }>("POST", "/api/cycles", {
        name: "Ciclo",
        startDate: "2026-01-01",
        endDate: "2026-03-31",
        ...over,
      });
      if (r.status !== 201) throw new Error(`makeCycle: ${r.status} ${JSON.stringify(r.body)}`);
      return r.body;
    },
    async makeGroup(cycleId: string, over: Json = {}) {
      const r = await call<{ id: string }>("POST", "/api/groups", { cycleId, name: "Grupo", weight: 10, ...over });
      if (r.status !== 201) throw new Error(`makeGroup: ${r.status} ${JSON.stringify(r.body)}`);
      return r.body;
    },
    async makeGoal(groupId: string, over: Json = {}) {
      const r = await call<{ id: string }>("POST", "/api/goals", {
        groupId,
        name: "Meta",
        target: 10,
        unit: "aulas",
        mode: "count",
        pointsPerUnit: 15,
        ...over,
      });
      if (r.status !== 201) throw new Error(`makeGoal: ${r.status} ${JSON.stringify(r.body)}`);
      return r.body;
    },
    async makeReward(over: Json = {}) {
      const r = await call<{ id: string }>("POST", "/api/rewards", { name: "Recompensa", cost: 100, ...over });
      if (r.status !== 201) throw new Error(`makeReward: ${r.status} ${JSON.stringify(r.body)}`);
      return r.body;
    },
  };
}

export async function loginClient(email: string) {
  const { cookie, user } = await loginAs(email);
  return { ...client(cookie), user };
}
