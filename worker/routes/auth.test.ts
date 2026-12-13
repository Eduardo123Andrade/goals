import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { api, BASE, loginAs } from "../../test/worker-helpers";
import { createApp } from "../app";

describe("autenticação", () => {
  it("GET /api/me sem sessão responde 401", async () => {
    const res = await api("/api/me");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: "unauthorized", message: "Faça login para continuar" } });
  });

  it("GET /api/me com sessão devolve o próprio usuário", async () => {
    const { cookie } = await loginAs("ana@example.com", "Ana");
    const res = await api("/api/me", { cookie });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ email: "ana@example.com", name: "Ana" });
  });

  it("cada sessão enxerga apenas o seu usuário", async () => {
    const ana = await loginAs("ana@example.com");
    const bruno = await loginAs("bruno@example.com");
    const [a, b] = await Promise.all([
      api("/api/me", { cookie: ana.cookie }),
      api("/api/me", { cookie: bruno.cookie }),
    ]);
    expect((await a.json<{ id: string }>()).id).toBe(ana.user.id);
    expect((await b.json<{ id: string }>()).id).toBe(bruno.user.id);
    expect(ana.user.id).not.toBe(bruno.user.id);
  });

  it("cookie adulterado é rejeitado", async () => {
    const { cookie } = await loginAs("ana@example.com");
    const res = await api("/api/me", { cookie: cookie.replace(/.$/, (c) => (c === "A" ? "B" : "A")) });
    expect(res.status).toBe(401);
  });

  it("login com Google redireciona para o Google", async () => {
    const res = await api("/api/auth/sign-in/social", {
      method: "POST",
      headers: { Origin: BASE },
      body: JSON.stringify({ provider: "google", callbackURL: "/" }),
    });
    expect(res.status).toBe(200);
    const body = await res.json<{ url: string; redirect: boolean }>();
    expect(new URL(body.url).host).toBe("accounts.google.com");
    expect(body.url).toContain("client_id=google-client-id-teste");
  });

  it("sem credenciais do Google, explica o que configurar", async () => {
    const res = await createApp().request(
      "/api/auth/sign-in/social",
      { method: "POST", headers: { "Content-Type": "application/json", Origin: BASE }, body: "{}" },
      { ...env, GOOGLE_CLIENT_ID: "" },
    );
    expect(res.status).toBe(500);
    const body = await res.json<{ error: { code: string; message: string } }>();
    expect(body.error.code).toBe("config_missing");
    expect(body.error.message).toContain("GOOGLE_CLIENT_ID");
  });

  it("logout invalida a sessão", async () => {
    const { cookie } = await loginAs("ana@example.com");
    const out = await api("/api/auth/sign-out", { method: "POST", cookie, headers: { Origin: BASE }, body: "{}" });
    expect(out.status).toBe(200);
    expect((await api("/api/me", { cookie })).status).toBe(401);
  });
});

describe("POST /api/test/login", () => {
  it("cria sessão em ambiente de teste", async () => {
    const res = await api("/api/test/login", { method: "POST", body: JSON.stringify({ email: "e2e@example.com" }) });
    expect(res.status).toBe(200);
    const cookie = res.headers.get("Set-Cookie")?.split(";")[0] ?? "";
    expect((await api("/api/me", { cookie })).status).toBe(200);
  });

  it("não existe fora do ambiente de teste", async () => {
    const app = createApp();
    const res = await app.request(
      "/api/test/login",
      { method: "POST", body: "{}", headers: { "Content-Type": "application/json" } },
      { ...env, ENVIRONMENT: "development" },
    );
    expect(res.status).toBe(404);
  });
});
