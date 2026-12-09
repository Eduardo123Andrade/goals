// Segredos definidos em .dev.vars (dev) ou `wrangler secret put` (prod).
// Não aparecem no wrangler.jsonc, então são declarados aqui.
interface AppSecrets {
  BETTER_AUTH_SECRET: string;
  BETTER_AUTH_URL: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
}

interface Env extends AppSecrets {}

declare namespace Cloudflare {
  interface Env extends AppSecrets {}
}
