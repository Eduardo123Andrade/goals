import { makeSignature } from "better-auth/crypto";
import { Hono } from "hono";
import type { AppEnv } from "../app";

/**
 * Login sem Google, para testes automatizados (E2E).
 * Só é montada quando ENVIRONMENT === "test" — ver app.ts.
 */
export const testLogin = new Hono<AppEnv>().post("/", async (c) => {
  const body = await c.req
    .json<{ email?: string; name?: string }>()
    .catch(() => ({}) as { email?: string; name?: string });
  const email = body.email ?? "teste@example.com";
  const { cookie, user } = await createTestSession(c.var.auth, c.env.BETTER_AUTH_SECRET, {
    email,
    name: body.name ?? email.split("@")[0] ?? "Teste",
  });
  c.header("Set-Cookie", `${cookie}; Path=/; HttpOnly; SameSite=Lax`);
  return c.json({ id: user.id, email: user.email });
});

export async function createTestSession(
  auth: AppEnv["Variables"]["auth"],
  secret: string,
  data: { email: string; name: string },
) {
  const ctx = await auth.$context;
  const existing = await ctx.internalAdapter.findUserByEmail(data.email);
  const user =
    existing?.user ?? (await ctx.internalAdapter.createUser({ ...data, emailVerified: true }, { method: "test" }));
  const session = await ctx.internalAdapter.createSession(user.id);
  const signature = await makeSignature(session.token, secret);
  const cookieName = ctx.authCookies.sessionToken.name;
  return { user, cookie: `${cookieName}=${encodeURIComponent(`${session.token}.${signature}`)}` };
}
