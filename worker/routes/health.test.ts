import { exports } from "cloudflare:workers";
import { describe, expect, it } from "vitest";

describe("GET /api/health", () => {
  it("responde ok e consulta o D1", async () => {
    const res = await exports.default.fetch("http://example.com/api/health");
    expect(res.status).toBe(200);
    const body = await res.json<{ ok: boolean; environment: string; db: { now: string } }>();
    expect(body.ok).toBe(true);
    expect(body.environment).toBe("test");
    expect(body.db.now).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  });

  it("rota desconhecida em /api devolve 404 padronizado", async () => {
    const res = await exports.default.fetch("http://example.com/api/nao-existe");
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: { code: "not_found", message: "Rota não encontrada" } });
  });
});
